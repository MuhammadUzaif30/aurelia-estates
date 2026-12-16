/**
 * Runs once when the server starts. Validating the environment here makes a misconfigured
 * deployment (e.g. production with a placeholder SES_FROM or a localhost SITE_URL) fail at
 * startup, so the server exits instead of serving errors from its first request on.
 * (env-schema is imported directly: src/lib/env.ts is server-only, for the app's own code.)
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { parseEnv } = await import("@/lib/env-schema");
  try {
    parseEnv(process.env);
  } catch (e) {
    // Exit rather than serve 500s: the container stops and the deploy fails visibly
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  }
}
