// Creates the first admin, or resets a lost admin password. Touches only AdminUser and
// that admin's failed sign-in records: unlike `npm run db:seed`, it never deletes or
// inserts site content, so it is the one to run against production.
//
//   SEED_ADMIN_EMAIL=owner@example.com SEED_ADMIN_PASSWORD='…' npm run admin:bootstrap
//       Creates the admin if that email doesn't exist yet; otherwise changes nothing.
//   … npm run admin:bootstrap -- --reset
//       Sets a new password for an existing admin, signs out all their sessions and
//       clears their failed sign-ins (recovery when the password is lost).
//
// In production (NODE_ENV=production) the password must pass the same rules as
// /admin/account, and the local default is refused.
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { parseEnv } from "../src/lib/env-schema";
import { saltedHash } from "../src/lib/ip";
import { normaliseEmail } from "../src/lib/login-throttle";
import { hashPassword } from "../src/lib/password";
import { seedAdminPassword } from "../src/lib/seed-guard";

const reset = process.argv.includes("--reset");
const email = normaliseEmail(process.env.SEED_ADMIN_EMAIL ?? "admin@aurelia.local");
const env = parseEnv(process.env);
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: env.DATABASE_URL }) });

async function main() {
  // Checked first, so an unsafe production password changes nothing
  const password = seedAdminPassword(process.env.NODE_ENV, process.env.SEED_ADMIN_PASSWORD, email);
  const existing = await prisma.adminUser.findUnique({ where: { email }, select: { id: true } });

  if (!reset) {
    if (existing) {
      console.log(`Admin ${email} already exists; nothing changed. Use --reset to set a new password.`);
      return;
    }
    await prisma.adminUser.create({ data: { email, name: "Admin", passwordHash: await hashPassword(password) } });
    console.log(`Created admin ${email}. Sign in at /admin, then change the password under Account.`);
    return;
  }

  if (!existing) throw new Error(`No admin with email ${email}; run without --reset to create one.`);
  await prisma.$transaction([
    prisma.adminUser.update({
      where: { email },
      data: { passwordHash: await hashPassword(password), sessionVersion: { increment: 1 } },
    }),
    prisma.loginAttempt.deleteMany({ where: { emailHash: saltedHash(email, env.IP_HASH_SALT), success: false } }),
  ]);
  console.log(`Reset the password for ${email}; all of their sessions are signed out.`);
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
