// Startup check, loaded by src/instrumentation.ts on the Node.js runtime only. Validating
// the environment here makes a misconfigured deployment (e.g. production with a
// placeholder SES_FROM or a localhost SITE_URL) exit at startup instead of serving errors
// from its first request on. (env-schema is used directly: src/lib/env.ts is server-only.)
import { parseEnv } from "@/lib/env-schema";

try {
  parseEnv(process.env);
} catch (e) {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
}
