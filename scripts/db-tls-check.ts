// Connects with node-pg using the DB_* settings (src/lib/database-url.ts) and reports whether
// TLS was used. Run inside the tools image by scripts/db-tls-smoke.sh:
//   tsx scripts/db-tls-check.ts            exit 0 if connected over TLS, 1 otherwise
import { Client } from "pg";
import { resolveDatabaseUrl } from "../src/lib/database-url";

async function main() {
  const client = new Client({ connectionString: resolveDatabaseUrl(process.env, "node-pg") });
  try {
    await client.connect();
    const { rows } = await client.query<{ ssl: boolean; version: string }>(
      "select ssl, version from pg_stat_ssl where pid = pg_backend_pid()",
    );
    if (!rows[0]?.ssl) throw new Error("connected without TLS");
    console.log(`connected over ${rows[0].version}`);
  } finally {
    await client.end().catch(() => {});
  }
}

main().catch((error: Error & { code?: string }) => {
  console.log(`refused: ${error.code ?? ""} ${error.message}`);
  process.exit(1);
});
