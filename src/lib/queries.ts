import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { prisma } from "@/lib/prisma";

// All public reads are cached and tagged; admin mutations call
// revalidateTag("properties") so changes appear immediately (phase 5).

export async function getFeaturedProperties() {
  "use cache";
  cacheLife("hours");
  cacheTag("properties");

  return prisma.property.findMany({
    where: { featured: true, status: { in: ["AVAILABLE", "UNDER_OFFER"] } },
    orderBy: { createdAt: "desc" },
    include: { images: { orderBy: { position: "asc" }, take: 1 } },
  });
}

export async function getSettings() {
  "use cache";
  cacheLife("hours");
  cacheTag("settings");

  const rows = await prisma.setting.findMany();
  return Object.fromEntries(rows.map((r) => [r.key, r.value])) as Record<string, string>;
}
