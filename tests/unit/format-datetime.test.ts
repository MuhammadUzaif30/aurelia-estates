import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { formatDateTime, formatDateTimeShort } from "@/lib/format";

describe("dates in Pakistan time", () => {
  it("shows a UTC instant in Asia/Karachi (UTC+5), whatever the server's zone", () => {
    // The enquiry from the review: stored 18:37 UTC, received 23:37 in Islamabad
    expect(formatDateTimeShort(new Date("2026-12-16T18:37:01Z"))).toBe("16 Dec, 23:37");
    expect(formatDateTime(new Date("2026-12-16T18:37:01Z"))).toBe("16 Dec 2026, 23:37");
  });

  it("rolls over to the next day after 19:00 UTC", () => {
    expect(formatDateTimeShort(new Date("2026-12-16T20:30:00Z"))).toBe("17 Dec, 01:30");
    expect(formatDateTime(new Date("2026-12-31T19:15:00Z"))).toBe("1 Jan 2027, 00:15");
  });

  it("is the only place that formats dates, so no screen can fall back to the server's zone", () => {
    const root = path.resolve(__dirname, "../../src");
    const offenders: string[] = [];
    const walk = (dir: string) => {
      // The listing's own entry types: no separate stat before reading (CodeQL js/file-system-race)
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const name = entry.name;
        const full = path.join(dir, name);
        if (entry.isDirectory()) {
          if (name !== "generated") walk(full);
        } else if (/\.tsx?$/.test(name) && full !== path.join(root, "lib/format.ts")) {
          const text = readFileSync(full, "utf8");
          if (/new Intl\.DateTimeFormat|\.toLocale(Date|Time)String\(/.test(text)) offenders.push(path.relative(root, full));
        }
      }
    };
    walk(root);
    expect(offenders, "use formatDateTime / formatDateTimeShort from src/lib/format.ts").toEqual([]);
  });
});
