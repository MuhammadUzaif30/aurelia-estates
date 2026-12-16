import "server-only";
import { prisma } from "@/lib/prisma";
import type { Lookup } from "@/lib/slug-presence";

/** Indexed existence checks (both slugs are unique). Drafts count as missing. */
export const lookupSlug: Lookup = async (kind, slug) => {
  const row =
    kind === "property"
      ? await prisma.property.findFirst({ where: { slug, published: true }, select: { id: true } })
      : await prisma.agent.findUnique({ where: { slug }, select: { id: true } });
  return row !== null;
};
