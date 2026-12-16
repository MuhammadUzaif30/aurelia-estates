import { describe, expect, it } from "vitest";
import { inboxOrderBy } from "@/lib/enquiry-schema";

describe("inbox order", () => {
  it("is newest first, with a stable tie-break, whatever the status", () => {
    expect(inboxOrderBy()).toEqual([{ createdAt: "desc" }, { id: "desc" }]);
    // Status is never part of the order, so "All" and the dashboard agree
    expect(JSON.stringify(inboxOrderBy())).not.toContain("status");
  });
});
