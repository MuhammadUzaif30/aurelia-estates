// Where the e2e suite keeps its data: a database of its own on the same Postgres server,
// so test runs never write into the development database. Pure, so it's unit-tested.

export const E2E_DB_NAME = "aurelia_e2e";

/**
 * The e2e database URL: E2E_DATABASE_URL if set, otherwise DATABASE_URL with the database
 * name swapped for aurelia_e2e (same server, user and options).
 *
 * The suite wipes and reseeds this database on every run, so the name must say "e2e" and
 * must differ from DATABASE_URL's: a misconfiguration can never point it at real data.
 */
export function e2eDatabaseUrl(env: Record<string, string | undefined>): string {
  const base = env.DATABASE_URL;
  const explicit = env.E2E_DATABASE_URL?.trim();
  if (!explicit && !base) throw new Error("Set DATABASE_URL (or E2E_DATABASE_URL) before running the e2e suite.");

  let url: URL;
  if (explicit) {
    url = new URL(explicit);
  } else {
    url = new URL(base!);
    url.pathname = `/${E2E_DB_NAME}`;
  }

  const name = databaseName(url.toString());
  if (!/^[a-z0-9_]+$/.test(name) || !/e2e/.test(name)) {
    throw new Error(`Refusing e2e database "${name}": its name must contain "e2e" (lowercase letters, digits and _ only).`);
  }
  if (base && databaseName(base) === name && new URL(base).host === url.host) {
    throw new Error(`Refusing e2e database "${name}": it is the same database as DATABASE_URL.`);
  }
  return url.toString();
}

export function databaseName(connectionString: string): string {
  return decodeURIComponent(new URL(connectionString).pathname.replace(/^\//, ""));
}

/** The same server's maintenance database, used to create the e2e database. */
export function maintenanceUrl(connectionString: string): string {
  const url = new URL(connectionString);
  url.pathname = "/postgres";
  url.search = "";
  return url.toString();
}
