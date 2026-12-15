export const DEFAULT_LOCAL_ADMIN_PASSWORD = "change-me-locally";

/** The seeded admin password, refusing weak or default values in production. */
export function seedAdminPassword(nodeEnv: string | undefined, password: string | undefined): string {
  if (nodeEnv !== "production") return password || DEFAULT_LOCAL_ADMIN_PASSWORD;
  if (!password || password === DEFAULT_LOCAL_ADMIN_PASSWORD || password.length < 12) {
    throw new Error(
      "Refusing to seed in production: set SEED_ADMIN_PASSWORD to a unique password of at least 12 characters.",
    );
  }
  return password;
}
