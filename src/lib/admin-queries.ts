import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { INBOX_PAGE_SIZE, inboxOrderBy, OPEN_ENQUIRY_STATUSES, type InboxQuery } from "@/lib/enquiry-schema";
import { STALE_PENDING_MS } from "@/lib/mail-templates";
import { publishProblems } from "@/lib/listing-schema";
import { prisma } from "@/lib/prisma";
import { emailKey, endOfKarachiDay, phoneKey } from "@/lib/crm";
import { listingsWhere, type ListingsQuery } from "@/lib/admin-listings-query";

// Admin reads: uncached on purpose (admins must see their own writes, drafts included).
// Callers must have passed requireAdmin() first.

/** Leads whose team alert failed, or has been PENDING too long (the same rule as alertProblem). */
export function alertProblemWhere(now: Date): Prisma.EnquiryWhereInput {
  return {
    OR: [{ emailStatus: "FAILED" }, { emailStatus: "PENDING", updatedAt: { lte: new Date(now.getTime() - STALE_PENDING_MS) } }],
  };
}

/** A NEW lead older than this needs attention */
export const STALE_NEW_MS = 24 * 60 * 60 * 1000;

export async function getDashboard(now: Date) {
  const [published, drafts, newEnquiries, recentEnquiries, liveIncomplete, alertProblems, emailSetting, staleNew, followUps, followUpCount] =
    await Promise.all([
      prisma.property.count({ where: { published: true } }),
      prisma.property.count({ where: { published: false } }),
      prisma.enquiry.count({ where: { status: "NEW" } }),
      prisma.enquiry.findMany({
        orderBy: { createdAt: "desc" },
        take: 5,
        select: { id: true, name: true, status: true, createdAt: true, property: { select: { title: true } } },
      }),
      getLiveListingsMissingDetails(),
      prisma.enquiry.count({ where: alertProblemWhere(now) }),
      prisma.setting.findUnique({ where: { key: "email" }, select: { value: true } }),
      // New leads nobody has answered for a day
      prisma.enquiry.count({ where: { status: "NEW", createdAt: { lt: new Date(now.getTime() - STALE_NEW_MS) } } }),
      prisma.enquiry.findMany({
        where: followUpDueWhere(now),
        orderBy: [{ followUpAt: "asc" }, { id: "asc" }],
        take: 5,
        select: { id: true, name: true, followUpAt: true, assignedAgent: { select: { name: true } } },
      }),
      prisma.enquiry.count({ where: followUpDueWhere(now) }),
    ]);
  return {
    published,
    drafts,
    newEnquiries,
    recentEnquiries,
    liveIncomplete,
    alertProblems,
    siteEmail: emailSetting?.value ?? null,
    staleNew,
    followUps,
    followUpCount,
  };
}

/**
 * Live listings that no longer meet the publishing rules (e.g. edited before the
 * live-save guard existed). Read only: reported on the dashboard, never changed.
 */
export async function getLiveListingsMissingDetails() {
  const rows = await prisma.property.findMany({
    where: {
      published: true,
      OR: [
        { priceCents: { lte: 0 } },
        { address: { equals: "" } },
        { area: { equals: "" } },
        { city: { equals: "" } },
        { AND: [{ latitude: 0 }, { longitude: 0 }] },
        { images: { none: {} } },
      ],
    },
    orderBy: { updatedAt: "desc" },
    select: {
      id: true,
      title: true,
      priceCents: true,
      address: true,
      area: true,
      city: true,
      latitude: true,
      longitude: true,
      _count: { select: { images: true } },
    },
  });
  return rows.map((p) => ({ id: p.id, title: p.title, problems: publishProblems({ ...p, imageCount: p._count.images }) }));
}

export async function getAdminListings(query: ListingsQuery = { q: "" }) {
  return prisma.property.findMany({
    where: listingsWhere(query) as Prisma.PropertyWhereInput,
    orderBy: [{ published: "asc" }, { updatedAt: "desc" }],
    select: {
      id: true,
      slug: true,
      title: true,
      area: true,
      city: true,
      priceCents: true,
      currency: true,
      purpose: true,
      status: true,
      featured: true,
      published: true,
      updatedAt: true,
      type: true,
      images: { orderBy: { position: "asc" }, take: 1, select: { url: true } },
      _count: { select: { images: true } },
    },
  });
}

export async function countAdminListings() {
  return prisma.property.count();
}

export async function getListingForEdit(id: string) {
  return prisma.property.findUnique({
    where: { id },
    include: {
      images: { orderBy: { position: "asc" }, select: { id: true, url: true, alt: true } },
    },
  });
}

/** A listing as the public page shows it, drafts included: for the admin preview only. */
export async function getListingPreview(id: string) {
  return prisma.property.findUnique({
    where: { id },
    include: { images: { orderBy: { position: "asc" } }, agent: true },
  });
}

export async function getListingFormOptions() {
  const [agents, areas, amenityRows] = await Promise.all([
    prisma.agent.findMany({ orderBy: { position: "asc" }, select: { id: true, name: true } }),
    prisma.property.findMany({ distinct: ["area"], select: { area: true }, orderBy: { area: "asc" } }),
    prisma.property.findMany({ select: { amenities: true } }),
  ]);
  // Every amenity already used anywhere, offered as a choice (drafts included)
  const amenities = [...new Set(amenityRows.flatMap((r) => r.amenities).map((a) => a.trim()).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b),
  );
  return { agents, areas: areas.map((a) => a.area).filter(Boolean), amenities };
}

/** Open leads whose follow-up day has come (today or earlier, in Pakistan). */
export function followUpDueWhere(now: Date): Prisma.EnquiryWhereInput {
  return { followUpAt: { lte: endOfKarachiDay(now) }, status: { in: [...OPEN_ENQUIRY_STATUSES] } };
}

export async function getInbox(query: InboxQuery, now: Date) {
  const search: Prisma.EnquiryWhereInput = query.q
    ? {
        OR: [
          { name: { contains: query.q, mode: "insensitive" } },
          { email: { contains: query.q, mode: "insensitive" } },
          { phone: { contains: query.q } },
          // A phone-looking query also matches however the number was typed ("0300-1234567" vs "0300 1234567")
          ...(/^[+\d\s()-]{7,}$/.test(query.q) ? [{ phone: { contains: query.q.replace(/\D/g, "").slice(-7) } }] : []),
        ],
      }
    : {};
  const alert = query.alert ? alertProblemWhere(now) : {};
  const follow = query.follow ? followUpDueWhere(now) : {};
  const where: Prisma.EnquiryWhereInput = { AND: [search, alert, follow, query.status ? { status: query.status } : {}] };

  const [total, rows, byStatus, alertProblems] = await Promise.all([
    prisma.enquiry.count({ where }),
    prisma.enquiry.findMany({
      where,
      orderBy: inboxOrderBy(),
      skip: (query.page - 1) * INBOX_PAGE_SIZE,
      take: INBOX_PAGE_SIZE,
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        status: true,
        emailStatus: true,
        createdAt: true,
        updatedAt: true,
        followUpAt: true,
        assignedAgent: { select: { name: true } },
        property: { select: { title: true } },
      },
    }),
    prisma.enquiry.groupBy({ by: ["status"], where: { AND: [search, alert, follow] }, _count: { _all: true } }),
    prisma.enquiry.count({ where: alertProblemWhere(now) }),
  ]);

  const counts = Object.fromEntries(byStatus.map((g) => [g.status, g._count._all])) as Partial<Record<string, number>>;
  return { total, rows, counts, alertProblems, pages: Math.max(1, Math.ceil(total / INBOX_PAGE_SIZE)) };
}

export async function getEnquiry(id: string) {
  return prisma.enquiry.findUnique({
    where: { id },
    include: {
      property: {
        select: { id: true, title: true, slug: true, status: true, purpose: true, published: true, agent: { select: { id: true, name: true } } },
      },
      assignedAgent: { select: { id: true, name: true } },
    },
  });
}

/**
 * The person's other enquiries, matched on email (any case) or the last 10 phone digits.
 * Read only: repeats are listed and linked, never merged or deleted.
 */
export async function getRelatedEnquiries(e: { id: string; email: string; phone: string }) {
  const phone = phoneKey(e.phone);
  // Phone numbers are stored as typed, so compare digits only (a sequential scan over
  // enquiries; fine at this size, an expression index if it ever isn't)
  const ids = await prisma.$queryRaw<{ id: string }[]>`
    SELECT id FROM "Enquiry"
    WHERE id <> ${e.id}
      AND (lower(trim(email)) = ${emailKey(e.email)}
           OR (${phone}::text IS NOT NULL AND right(regexp_replace(phone, '[^0-9]', '', 'g'), 10) = ${phone}))
    ORDER BY "createdAt" DESC
    LIMIT 50`;
  if (ids.length === 0) return [];
  return prisma.enquiry.findMany({
    where: { id: { in: ids.map((r) => r.id) } },
    orderBy: { createdAt: "desc" },
    select: { id: true, createdAt: true, status: true, property: { select: { title: true } } },
  });
}

/** Agents for the enquiry's "Assigned to" select. */
export async function getAgentOptions() {
  return prisma.agent.findMany({ orderBy: [{ position: "asc" }, { name: "asc" }], select: { id: true, name: true } });
}

export async function getAdminAgents() {
  return prisma.agent.findMany({
    orderBy: [{ position: "asc" }, { name: "asc" }],
    select: { id: true, slug: true, name: true, title: true, photoUrl: true, position: true, _count: { select: { properties: true } } },
  });
}

export async function getAgentForEdit(id: string) {
  return prisma.agent.findUnique({
    where: { id },
    include: { properties: { select: { id: true, title: true, published: true }, orderBy: { title: "asc" } } },
  });
}
