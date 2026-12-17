import { describe, expect, it } from "vitest";
import { inboxHref, inboxOrderBy, parseInboxQuery, updateEnquirySchema } from "@/lib/enquiry-schema";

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

describe("CRM fields", () => {
  const base = { id: "c" + "a".repeat(24), status: "CONTACTED", notes: "" };

  it("follow=due survives parsing and links", () => {
    const q = parseInboxQuery({ follow: "due" });
    expect(q.follow).toBe("due");
    expect(parseInboxQuery({ follow: "x" }).follow).toBeUndefined();
    expect(inboxHref(q, { id: "c" + "b".repeat(24) })).toBe(`/admin/enquiries?follow=due&id=c${"b".repeat(24)}`);
  });

  it("assignment and follow-up are optional; blank clears them", () => {
    const r = updateEnquirySchema.parse({ ...base, assignedAgentId: "", followUp: "" });
    expect(r).toMatchObject({ assignedAgentId: null, followUp: null });
    // Older forms without the fields still parse (nothing is required)
    expect(updateEnquirySchema.parse(base)).toMatchObject({ assignedAgentId: null, followUp: null });
  });

  it("a follow-up date is stored as that Pakistan day; bad values are refused", () => {
    const r = updateEnquirySchema.parse({ ...base, assignedAgentId: "c" + "d".repeat(24), followUp: "2026-12-20" });
    expect(r.followUp?.toISOString()).toBe("2026-12-20T04:00:00.000Z");
    const bad = updateEnquirySchema.safeParse({ ...base, followUp: "2026-02-30", assignedAgentId: "not-an-id" });
    expect(bad.success).toBe(false);
    expect(bad.error?.issues.map((i) => i.path[0]).sort()).toEqual(["assignedAgentId", "followUp"]);
  });
});
