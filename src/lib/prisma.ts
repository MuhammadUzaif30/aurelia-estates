import "server-only";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { assertNotBuilding } from "@/lib/build-guard";
import { env } from "@/lib/env";

function createClient() {
  return new PrismaClient({ adapter: new PrismaPg({ connectionString: env.DATABASE_URL }) }).$extends({
    // Fail the build loudly if any query runs while prerendering (see build-guard.ts).
    query: {
      async $allOperations({ model, operation, args, query }) {
        assertNotBuilding(model ? `${model}.${operation}` : operation);
        return query(args);
      },
    },
  });
}

type Client = ReturnType<typeof createClient>;

// Reuse one client across hot reloads in dev so we don't exhaust connections.
const globalForPrisma = globalThis as unknown as { prisma?: Client };

export const prisma = globalForPrisma.prisma ?? createClient();

if (env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;
