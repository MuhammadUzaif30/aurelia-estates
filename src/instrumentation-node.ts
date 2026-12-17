// Startup check, loaded by src/instrumentation.ts on the Node.js runtime only. Validating
// the environment here makes a misconfigured deployment (e.g. production with a
// placeholder SES_FROM or a localhost SITE_URL) exit at startup instead of serving errors
// from its first request on. (env-schema is used directly: src/lib/env.ts is server-only.)
import { parseEnv } from "@/lib/env-schema";
import { log } from "@/lib/logger";

try {
  const env = parseEnv(process.env);
  // Staging starts without HTTPS or an email sender; say so on every start
  for (const warning of env.DELIVERY_WARNINGS) log.warn("startup.delivery_not_ready", { warning });
} catch (e) {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
}
