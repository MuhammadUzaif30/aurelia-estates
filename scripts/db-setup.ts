// Creates (or updates) the database users the app and migrations run as. Run as the RDS
// master user, as a one-off task before the first migration, and again after rotating
// the users' passwords. Safe to re-run: it only ever converges on the same state.
//
//   aurelia_migrator  owns every table: runs `prisma migrate deploy`
//   aurelia_app       the app: reads and writes rows, can't change the schema
//
// Settings (environment):
//   DATABASE_URL, or DB_HOST and the other DB_* settings: the master user's connection
//   APP_DB_USER, APP_DB_PASSWORD, MIGRATOR_DB_USER, MIGRATOR_DB_PASSWORD
//
// Passwords are sent as SCRAM-SHA-256 verifiers computed here, so the server (and its
// logs, should a statement ever be logged) never sees them in plain text.
import "dotenv/config";
import { createHash, createHmac, pbkdf2Sync, randomBytes } from "node:crypto";
import { Client, escapeIdentifier, escapeLiteral } from "pg";
import { resolveDatabaseUrl } from "../src/lib/database-url";

const ROLE_NAME = /^[a-z_][a-z0-9_]{0,62}$/;
// Printable ASCII only: PostgreSQL's SASLprep would change other characters, and the
// generated passwords are letters and digits anyway
const PASSWORD = /^[\x21-\x7e]{16,}$/;

/** PostgreSQL's stored form of a SCRAM-SHA-256 password (RFC 5802, RFC 7677). */
export function scramVerifier(password: string, salt = randomBytes(16), iterations = 4096) {
  const salted = pbkdf2Sync(password, salt, iterations, 32, "sha256");
  const clientKey = createHmac("sha256", salted).update("Client Key").digest();
  const storedKey = createHash("sha256").update(clientKey).digest();
  const serverKey = createHmac("sha256", salted).update("Server Key").digest();
  return `SCRAM-SHA-256$${iterations}:${salt.toString("base64")}$${storedKey.toString("base64")}:${serverKey.toString("base64")}`;
}

function setting(name: string, pattern: RegExp, what: string) {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is required`);
  if (!pattern.test(value)) throw new Error(`${name} must be ${what}`);
  return value;
}

async function main() {
  const app = {
    name: setting("APP_DB_USER", ROLE_NAME, "a lower-case role name"),
    password: setting("APP_DB_PASSWORD", PASSWORD, "at least 16 printable ASCII characters"),
  };
  const migrator = {
    name: setting("MIGRATOR_DB_USER", ROLE_NAME, "a lower-case role name"),
    password: setting("MIGRATOR_DB_PASSWORD", PASSWORD, "at least 16 printable ASCII characters"),
  };
  if (app.name === migrator.name) throw new Error("APP_DB_USER and MIGRATOR_DB_USER must differ");

  const connectionString = resolveDatabaseUrl(process.env, "node-pg");
  if (!connectionString) throw new Error("DATABASE_URL, or DB_HOST and the other DB_* settings, is required");

  const db = new Client({ connectionString });
  await db.connect();
  try {
    const { rows } = await db.query<{ me: string; database: string }>(
      "SELECT current_user AS me, current_database() AS database",
    );
    const { me, database } = rows[0];
    if (me === app.name || me === migrator.name) throw new Error("Run this as the master user, not as an app user");
    const [APP, MIGRATOR, DB] = [app.name, migrator.name, database].map(escapeIdentifier);

    await db.query("BEGIN");
    for (const role of [app, migrator]) {
      const exists = await db.query("SELECT 1 FROM pg_roles WHERE rolname = $1", [role.name]);
      const verb = exists.rowCount ? "ALTER" : "CREATE";
      // Not SUPERUSER, REPLICATION or BYPASSRLS: off by default, and only a superuser could
      // turn them on (PostgreSQL also refuses to let the RDS master even restate them)
      const options = "LOGIN NOCREATEDB NOCREATEROLE NOINHERIT CONNECTION LIMIT 40";
      await db.query(`${verb} ROLE ${escapeIdentifier(role.name)} ${options} PASSWORD ${escapeLiteral(scramVerifier(role.password))}`);
      console.log(`${verb === "CREATE" ? "Created" : "Updated"} ${role.name}`);
    }

    // Lets the master user hand objects to the migrator and set its default privileges.
    // (PostgreSQL 16: the master, which created the role, holds ADMIN on it already.)
    await db.query(`GRANT ${MIGRATOR} TO CURRENT_USER WITH INHERIT TRUE, SET TRUE`);

    // Only these two users (and the master) may connect
    await db.query(`REVOKE ALL ON DATABASE ${DB} FROM PUBLIC`);
    await db.query(`GRANT CONNECT, TEMPORARY ON DATABASE ${DB} TO ${APP}, ${MIGRATOR}`);

    // The migrator owns the schema's contents; the app only uses them
    await db.query("REVOKE CREATE ON SCHEMA public FROM PUBLIC");
    await db.query(`GRANT USAGE, CREATE ON SCHEMA public TO ${MIGRATOR}`);
    await db.query(`GRANT USAGE ON SCHEMA public TO ${APP}`);
    await db.query(`REVOKE CREATE ON SCHEMA public FROM ${APP}`);

    // Anything created before this ran (for example by the master) moves to the migrator
    const others = await db.query<{ kind: string; name: string }>(
      `SELECT CASE c.relkind WHEN 'S' THEN 'SEQUENCE' WHEN 'v' THEN 'VIEW' WHEN 'm' THEN 'MATERIALIZED VIEW' ELSE 'TABLE' END AS kind,
              c.relname AS name
         FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p', 'S', 'v', 'm')
          AND pg_get_userbyid(c.relowner) <> $1
          AND NOT (c.relkind = 'S' AND EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid = c.oid AND d.deptype IN ('a', 'i')))`,
      [migrator.name],
    );
    for (const o of others.rows) await db.query(`ALTER ${o.kind} public.${escapeIdentifier(o.name)} OWNER TO ${MIGRATOR}`);
    const types = await db.query<{ name: string }>(
      `SELECT t.typname AS name FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace
        WHERE n.nspname = 'public' AND t.typtype = 'e' AND pg_get_userbyid(t.typowner) <> $1`,
      [migrator.name],
    );
    for (const t of types.rows) await db.query(`ALTER TYPE public.${escapeIdentifier(t.name)} OWNER TO ${MIGRATOR}`);
    if (others.rowCount || types.rowCount) console.log(`Moved ${others.rowCount! + types.rowCount!} existing objects to ${migrator.name}`);

    // The app's rights, on what exists now and on everything the migrator creates later
    const tableRights = "SELECT, INSERT, UPDATE, DELETE";
    const sequenceRights = "USAGE, SELECT, UPDATE";
    await db.query(`GRANT ${tableRights} ON ALL TABLES IN SCHEMA public TO ${APP}`);
    await db.query(`GRANT ${sequenceRights} ON ALL SEQUENCES IN SCHEMA public TO ${APP}`);
    await db.query(`ALTER DEFAULT PRIVILEGES FOR ROLE ${MIGRATOR} IN SCHEMA public GRANT ${tableRights} ON TABLES TO ${APP}`);
    await db.query(`ALTER DEFAULT PRIVILEGES FOR ROLE ${MIGRATOR} IN SCHEMA public GRANT ${sequenceRights} ON SEQUENCES TO ${APP}`);
    await db.query("COMMIT");
    console.log(`Database ${database} is ready: ${migrator.name} owns the schema, ${app.name} reads and writes rows`);
  } catch (error) {
    await db.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    await db.end();
  }
}

// Run only as a script, so the unit test can import scramVerifier
if (process.argv[1]?.endsWith("db-setup.ts")) {
  main().catch((error) => {
    // pg errors carry no passwords: the statements hold verifiers, and the connection
    // string isn't part of any message
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
