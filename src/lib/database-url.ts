// Builds the PostgreSQL connection string. No imports, so prisma.config.ts, the scripts and
// the app can all share it.
//
// Two ways to configure the database:
//   DATABASE_URL                     local development, compose and CI (used as is)
//   DB_HOST, DB_NAME, DB_USER,       AWS: the password comes from Secrets Manager and the
//   DB_PASSWORD, DB_TLS_CA, DB_PORT  connection always verifies the server certificate
//
// The two database drivers read TLS settings differently, so the parts become a different
// URL for each (both checked against a real TLS server: scripts/db-tls-smoke.sh):
//   node-pg        the app, scripts, seed: sslmode=verify-full&sslrootcert=<CA file>
//   prisma-engine  prisma migrate: sslmode=require&sslcert=<CA file>&sslaccept=strict
//                  (it silently skips verification when given node-pg's settings, and
//                  node-pg reads "sslcert" as a client certificate)

export type DatabaseUrlTarget = "node-pg" | "prisma-engine";

type Source = Record<string, string | undefined>;

const PARTS = ["DB_HOST", "DB_NAME", "DB_USER", "DB_PASSWORD", "DB_TLS_CA"] as const;

function value(source: Source, key: string): string | undefined {
  const v = source[key]?.trim();
  return v ? v : undefined;
}

/**
 * The connection string for `target`, or undefined when neither DATABASE_URL nor DB_HOST is
 * set. Errors name the missing settings but never include the password.
 */
export function resolveDatabaseUrl(source: Source, target: DatabaseUrlTarget): string | undefined {
  const url = value(source, "DATABASE_URL");
  const host = value(source, "DB_HOST");

  if (url && host) {
    throw new Error("Set either DATABASE_URL or DB_HOST and the other DB_* settings, not both");
  }
  if (url) return url;
  if (!host) return undefined;

  const missing = PARTS.filter((key) => !value(source, key));
  if (missing.length) throw new Error(`Database settings missing: ${missing.join(", ")}`);

  if (!/^[A-Za-z0-9.-]+$/.test(host)) throw new Error("DB_HOST must be a host name");
  const port = value(source, "DB_PORT") ?? "5432";
  if (!/^\d{1,5}$/.test(port) || Number(port) < 1 || Number(port) > 65535) {
    throw new Error("DB_PORT must be a port number");
  }
  const name = value(source, "DB_NAME")!;
  if (!/^[A-Za-z0-9_]+$/.test(name)) throw new Error("DB_NAME may only contain letters, digits and _");
  const ca = value(source, "DB_TLS_CA")!;
  if (!ca.startsWith("/")) throw new Error("DB_TLS_CA must be an absolute path to a CA bundle");

  const user = encodeURIComponent(value(source, "DB_USER")!);
  // Not trimmed: a password is used exactly as given
  const password = encodeURIComponent(source.DB_PASSWORD!);
  const tls: Record<string, string> =
    target === "node-pg"
      ? { sslmode: "verify-full", sslrootcert: ca }
      : { sslmode: "require", sslcert: ca, sslaccept: "strict" };
  const params = new URLSearchParams({ schema: "public", ...tls });

  return `postgresql://${user}:${password}@${host}:${port}/${name}?${params}`;
}
