import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import type { PropertyFilters } from "@/lib/filters";

// All public reads are cached and tagged. Admin mutations call
// updateTag("properties") etc. so changes appear immediately (phase 5).

const PUBLIC_STATUSES = ["AVAILABLE", "UNDER_OFFER", "SOLD", "RENTED"] as const;

const cardInclude = {
  images: { orderBy: { position: "asc" }, take: 2 },
} satisfies Prisma.PropertyInclude;

export type PropertyCardData = Prisma.PropertyGetPayload<{ include: typeof cardInclude }>;

export async function getFeaturedProperties() {
  "use cache";
  cacheLife("hours");
  cacheTag("properties");

  return prisma.property.findMany({
    where: { featured: true, status: { in: ["AVAILABLE", "UNDER_OFFER"] } },
    orderBy: { priceCents: "desc" },
    include: cardInclude,
  });
}

export async function searchProperties(filters: PropertyFilters) {
  "use cache";
  cacheLife("hours");
  cacheTag("properties");

  const where: Prisma.PropertyWhereInput = { status: { in: [...PUBLIC_STATUSES] } };
  if (filters.purpose) where.purpose = filters.purpose;
  if (filters.type) where.type = filters.type;
  if (filters.area) where.area = filters.area;
  if (filters.beds) where.bedrooms = { gte: filters.beds };
  if (filters.minPrice || filters.maxPrice) {
    where.priceCents = {
      ...(filters.minPrice ? { gte: BigInt(filters.minPrice) * 100n } : {}),
      ...(filters.maxPrice ? { lte: BigInt(filters.maxPrice) * 100n } : {}),
    };
  }
  if (filters.q) {
    where.OR = [
      { title: { contains: filters.q, mode: "insensitive" } },
      { area: { contains: filters.q, mode: "insensitive" } },
      { city: { contains: filters.q, mode: "insensitive" } },
    ];
  }

  const orderBy: Prisma.PropertyOrderByWithRelationInput =
    filters.sort === "price-asc"
      ? { priceCents: "asc" }
      : filters.sort === "price-desc"
        ? { priceCents: "desc" }
        : filters.sort === "size"
          ? { areaSqft: "desc" }
          : { createdAt: "desc" };

  return prisma.property.findMany({ where, orderBy, include: cardInclude });
}

export async function getFilterOptions() {
  "use cache";
  cacheLife("hours");
  cacheTag("properties");

  const areas = await prisma.property.findMany({
    distinct: ["area"],
    select: { area: true },
    orderBy: { area: "asc" },
  });
  return { areas: areas.map((a) => a.area) };
}

export async function getPropertySlugs() {
  "use cache";
  cacheLife("hours");
  cacheTag("properties");

  const rows = await prisma.property.findMany({ select: { slug: true } });
  return rows.map((r) => r.slug);
}

export async function getPropertyBySlug(slug: string) {
  "use cache";
  cacheLife("hours");
  cacheTag("properties", `property:${slug}`);

  return prisma.property.findUnique({
    where: { slug },
    include: { images: { orderBy: { position: "asc" } }, agent: true },
  });
}

export async function getSimilarProperties(id: string, type: string, purpose: string) {
  "use cache";
  cacheLife("hours");
  cacheTag("properties");

  return prisma.property.findMany({
    where: {
      id: { not: id },
      status: { in: ["AVAILABLE", "UNDER_OFFER"] },
      OR: [{ type: type as never }, { purpose: purpose as never }],
    },
    take: 3,
    orderBy: { featured: "desc" },
    include: cardInclude,
  });
}

export async function getPropertiesBySlugs(slugs: string[]) {
  "use cache";
  cacheLife("hours");
  cacheTag("properties");

  if (slugs.length === 0) return [];
  return prisma.property.findMany({ where: { slug: { in: slugs } }, include: cardInclude });
}

export async function getAgents() {
  "use cache";
  cacheLife("hours");
  cacheTag("agents");

  return prisma.agent.findMany({
    orderBy: { position: "asc" },
    include: { _count: { select: { properties: true } } },
  });
}

export async function getAgentBySlug(slug: string) {
  "use cache";
  cacheLife("hours");
  cacheTag("agents", "properties");

  return prisma.agent.findUnique({
    where: { slug },
    include: {
      properties: {
        where: { status: { in: [...PUBLIC_STATUSES] } },
        include: cardInclude,
        orderBy: { priceCents: "desc" },
      },
    },
  });
}

export async function getTestimonials() {
  "use cache";
  cacheLife("hours");
  cacheTag("testimonials");

  return prisma.testimonial.findMany({ where: { published: true }, orderBy: { position: "asc" } });
}

export async function getStats() {
  "use cache";
  cacheLife("hours");
  cacheTag("properties");

  const [listings, forSale, areas] = await Promise.all([
    prisma.property.count({ where: { status: { in: ["AVAILABLE", "UNDER_OFFER"] } } }),
    prisma.property.aggregate({ where: { purpose: "SALE" }, _sum: { priceCents: true } }),
    prisma.property.findMany({ distinct: ["area"], select: { area: true } }),
  ]);
  return {
    listings,
    portfolioValue: forSale._sum.priceCents ?? 0n,
    neighbourhoods: areas.length,
  };
}

export async function getSettings() {
  "use cache";
  cacheLife("hours");
  cacheTag("settings");

  const rows = await prisma.setting.findMany();
  return Object.fromEntries(rows.map((r) => [r.key, r.value])) as Record<string, string>;
}
