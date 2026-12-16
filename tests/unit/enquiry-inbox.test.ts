import { describe, expect, it } from "vitest";
import { inboxHref, inboxOrderBy, parseInboxQuery } from "@/lib/enquiry-schema";

describe("inbox order", () => {
  it("is newest first, with a stable tie-break, whatever the status", () => {
    expect(inboxOrderBy()).toEqual([{ createdAt: "desc" }, { id: "desc" }]);
    // Status is never part of the order, so "All" and the dashboard agree
    expect(JSON.stringify(inboxOrderBy())).not.toContain("status");
  });
});

describe("alert problem filter", () => {
  it("is read from ?alert=problem only, and kept in links", () => {
    expect(parseInboxQuery({ alert: "problem" }).alert).toBe("problem");
    expect(parseInboxQuery({ alert: "anything" }).alert).toBeUndefined();
    const q = parseInboxQuery({ alert: "problem", status: "new" });
    expect(inboxHref(q, { page: 2 })).toBe("/admin/enquiries?status=NEW&alert=problem&page=2");
    expect(inboxHref(q, { alert: undefined })).toBe("/admin/enquiries?status=NEW");
  });
});
