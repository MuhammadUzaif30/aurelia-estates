import "server-only";
import { prisma } from "@/lib/prisma";
import type { Lookup } from "@/lib/slug-presence";

/**
 * Indexed existence checks (both slugs are unique). Drafts count as missing. A listing's old
 * address answers with its current slug, but only while that listing is live: an old
 * address of a draft is a 404 like the draft itself.
 */
export const lookupSlug: Lookup = async (kind, slug) => {
  if (kind === "agent") return (await prisma.agent.findUnique({ where: { slug }, select: { id: true } })) !== null;
  const row = await prisma.property.findUnique({ where: { slug }, select: { published: true } });
  if (row) return row.published;
  const old = await prisma.slugRedirect.findUnique({ where: { fromSlug: slug }, select: { property: { select: { slug: true, published: true } } } });
  return old?.property.published ? { redirectTo: old.property.slug } : false;
};
