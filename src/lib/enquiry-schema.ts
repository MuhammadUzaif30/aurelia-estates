import { z } from "zod";
import { followUpFromInput } from "@/lib/crm";

// Enquiry inbox: statuses, filters and the update form. Pure, so it is unit-tested.

export const ENQUIRY_STATUSES = ["NEW", "CONTACTED", "VIEWING_SCHEDULED", "NEGOTIATING", "CLOSED_WON", "CLOSED_LOST"] as const;
export type EnquiryStatusValue = (typeof ENQUIRY_STATUSES)[number];

export const ENQUIRY_STATUS_LABEL: Record<EnquiryStatusValue, string> = {
  NEW: "New",
  CONTACTED: "Contacted",
  VIEWING_SCHEDULED: "Viewing scheduled",
  NEGOTIATING: "Negotiating",
  CLOSED_WON: "Closed won",
  CLOSED_LOST: "Closed lost",
};

export const INBOX_PAGE_SIZE = 20;

/** URL search params → a safe inbox query (unknown values fall back to defaults). */
export function parseInboxQuery(sp: Record<string, string | string[] | undefined>) {
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
  const status = one(sp.status).toUpperCase();
  const page = Number.parseInt(one(sp.page), 10);
  const id = one(sp.id);
  return {
    /** "problem": leads whose team alert failed or is stuck (see alertProblem). */
    alert: one(sp.alert) === "problem" ? ("problem" as const) : undefined,
    /** "due": open leads whose follow-up is today or earlier (Pakistan time) */
    follow: one(sp.follow) === "due" ? ("due" as const) : undefined,
    status: (ENQUIRY_STATUSES as readonly string[]).includes(status) ? (status as EnquiryStatusValue) : undefined,
    q: one(sp.q).trim().slice(0, 100),
    page: Number.isFinite(page) && page > 0 ? Math.min(page, 10_000) : 1,
    id: /^[a-z0-9]{20,32}$/.test(id) ? id : undefined,
  };
}

export type InboxQuery = ReturnType<typeof parseInboxQuery>;

/**
 * Inbox order: newest first, in "All" and in every status tab, the same as the
 * dashboard's latest enquiries (so a lead keeps its place wherever it's seen).
 * New leads stand out by their badge and the "New" tab instead. The id breaks ties
 * so paging is stable.
 */
export function inboxOrderBy() {
  return [{ createdAt: "desc" as const }, { id: "desc" as const }];
}

/** Inbox URL keeping the current filters; `patch` overrides individual params. */
export function inboxHref(q: InboxQuery, patch: Partial<InboxQuery> = {}): string {
  const next = { ...q, ...patch };
  const params = new URLSearchParams();
  if (next.status) params.set("status", next.status);
  if (next.alert) params.set("alert", next.alert);
  if (next.follow) params.set("follow", next.follow);
  if (next.q) params.set("q", next.q);
  if (next.page > 1) params.set("page", String(next.page));
  if (next.id) params.set("id", next.id);
  const s = params.toString();
  return `/admin/enquiries${s ? `?${s}` : ""}`;
}

/** Closed leads need no follow-up, whatever date is left on them. */
export const OPEN_ENQUIRY_STATUSES = ENQUIRY_STATUSES.filter((s) => s !== "CLOSED_WON" && s !== "CLOSED_LOST");

export const updateEnquirySchema = z.object({
  id: z.cuid(),
  status: z.enum(ENQUIRY_STATUSES, "Choose a status"),
  notes: z
    .string()
    .max(5000, "Notes can be up to 5,000 characters")
    .transform((v) => v.trim() || null),
  /** "" = nobody */
  assignedAgentId: z
    .union([z.literal(""), z.cuid("Choose an agent from the list")])
    .default("")
    .transform((v) => v || null),
  /** A date input's value; "" clears the follow-up */
  followUp: z
    .string()
    .default("")
    .transform((v, ctx) => {
      if (!v.trim()) return null;
      const d = followUpFromInput(v.trim());
      if (!d) ctx.addIssue({ code: "custom", message: "Use a date, like 20/12/2026" });
      return d;
    }),
});

/** Property statuses an admin can set from an enquiry (closing a deal, or reopening). */
export const DEAL_PROPERTY_STATUSES = ["AVAILABLE", "UNDER_OFFER", "SOLD", "RENTED"] as const;
