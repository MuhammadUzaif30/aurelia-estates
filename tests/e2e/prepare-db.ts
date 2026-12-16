// Prepares the e2e database before the Playwright web server starts (it runs first in the
// webServer command, so the app never sees a missing or half-migrated database):
// creates it if needed, applies migrations, then reseeds it so every run starts from the
// same data. Run with DATABASE_URL already pointing at the e2e database.
import { spawnSync } from "node:child_process";
import { rmSync } from "node:fs";
import path from "node:path";
import { Client } from "pg";
import { databaseName, e2eDatabaseUrl, maintenanceUrl } from "../support/e2e-database";

async function main() {
  // Validates again here: this script wipes the database it is given
  const url = e2eDatabaseUrl({ E2E_DATABASE_URL: process.env.DATABASE_URL });
  const name = databaseName(url);

  const admin = new Client({ connectionString: maintenanceUrl(url) });
  await admin.connect();
  try {
    const { rowCount } = await admin.query("SELECT 1 FROM pg_database WHERE datname = $1", [name]);
    if (!rowCount) {
      // The name is validated as [a-z0-9_]+ above, so quoting it is enough
      await admin.query(`CREATE DATABASE "${name}"`);
      console.log(`e2e: created database ${name}`);
    }
  } finally {
    await admin.end();
  }

  const env = { ...process.env, DATABASE_URL: url };
  for (const args of [
    ["prisma", "migrate", "deploy"],
    ["prisma", "db", "seed"],
  ]) {
    const run = spawnSync("npx", args, { env, stdio: "inherit" });
    if (run.status !== 0) throw new Error(`e2e: "npx ${args.join(" ")}" failed`);
  }
  // Pages rendered at runtime (ISR) persist across `next start` runs and embed row ids
  // (e.g. the enquiry form's listing id). The reseed gives every row a new id, so drop
  // them; the build output itself holds no database data (src/lib/build-guard.ts).
  rmSync(path.join(process.cwd(), ".next/server/route-cache"), { recursive: true, force: true });
  console.log(`e2e: database ${name} migrated and seeded; runtime page cache cleared`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
