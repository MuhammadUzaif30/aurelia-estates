import "server-only";
import { parseEnv } from "@/lib/env-schema";

/** Validated server configuration. Read settings from here, never from process.env directly. */
export const env = parseEnv(process.env);
