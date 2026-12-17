import "dotenv/config";
import { defineConfig } from "prisma/config";
import { resolveDatabaseUrl } from "./src/lib/database-url";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    // DATABASE_URL, or the DB_* parts with the TLS settings Prisma's engine understands
    url: resolveDatabaseUrl(process.env, "prisma-engine"),
  },
});
