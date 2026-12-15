import { passwordProblems } from "./password-policy";

export const DEFAULT_LOCAL_ADMIN_PASSWORD = "change-me-locally";

/**
 * The admin password for the seed and admin:bootstrap. Locally it falls back to the
 * default; in production it must be set and pass the same rules as /admin/account.
 */
export function seedAdminPassword(nodeEnv: string | undefined, password: string | undefined, email?: string): string {
  if (nodeEnv !== "production") return password || DEFAULT_LOCAL_ADMIN_PASSWORD;
  const problems = password ? passwordProblems(password, email) : ["It is not set."];
  if (!password || password === DEFAULT_LOCAL_ADMIN_PASSWORD || problems.length) {
    throw new Error(
      `Refusing to create the admin in production: SEED_ADMIN_PASSWORD must be a unique, strong password. ${problems.join(" ")}`.trim(),
    );
  }
  return password;
}
