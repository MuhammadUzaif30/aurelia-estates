import { describe, expect, it } from "vitest";
import { databaseName, e2eDatabaseUrl, maintenanceUrl } from "../support/e2e-database";

const DEV = "postgresql://aurelia:aurelia@localhost:5433/aurelia?schema=public";

describe("e2e database URL", () => {
  it("swaps the development database for aurelia_e2e on the same server", () => {
    const url = e2eDatabaseUrl({ DATABASE_URL: DEV });
    expect(url).toBe("postgresql://aurelia:aurelia@localhost:5433/aurelia_e2e?schema=public");
    expect(databaseName(url)).toBe("aurelia_e2e");
  });

  it("prefers E2E_DATABASE_URL when it is set", () => {
    const url = e2eDatabaseUrl({ DATABASE_URL: DEV, E2E_DATABASE_URL: "postgresql://u:p@db:5432/ci_e2e" });
    expect(databaseName(url)).toBe("ci_e2e");
  });

  it("refuses a database whose name doesn't say e2e, so the dev data can't be wiped", () => {
    expect(() => e2eDatabaseUrl({ DATABASE_URL: DEV, E2E_DATABASE_URL: DEV })).toThrow(/must contain "e2e"/);
    expect(() => e2eDatabaseUrl({ E2E_DATABASE_URL: "postgresql://u:p@db/prod" })).toThrow(/must contain "e2e"/);
  });

  it("refuses the same database as DATABASE_URL", () => {
    const same = "postgresql://u:p@localhost:5432/app_e2e";
    expect(() => e2eDatabaseUrl({ DATABASE_URL: same, E2E_DATABASE_URL: same })).toThrow(/same database/);
  });

  it("refuses names that would need quoting", () => {
    expect(() => e2eDatabaseUrl({ E2E_DATABASE_URL: 'postgresql://u:p@db/e2e";drop' })).toThrow();
  });

  it("needs a URL to start from", () => {
    expect(() => e2eDatabaseUrl({})).toThrow(/DATABASE_URL/);
  });

  it("creates the database from the server's maintenance database", () => {
    expect(maintenanceUrl("postgresql://u:p@db:5432/aurelia_e2e?schema=public")).toBe("postgresql://u:p@db:5432/postgres");
  });
});
