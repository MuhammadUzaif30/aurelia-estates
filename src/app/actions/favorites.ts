"use server";

import { z } from "zod";
import { getPropertiesBySlugs } from "@/lib/queries";
import { toCardView, type PropertyCardView } from "@/lib/view-models";

const slugsSchema = z.array(z.string().regex(/^[a-z0-9-]{1,120}$/)).max(50);

export async function loadFavoriteCards(slugs: string[]): Promise<PropertyCardView[]> {
  const parsed = slugsSchema.safeParse(slugs);
  if (!parsed.success) return [];
  const sorted = [...parsed.data].sort(); // stable cache key regardless of save order
  const rows = await getPropertiesBySlugs(sorted);
  const bySlug = new Map(rows.map((r) => [r.slug, toCardView(r)]));
  // Keep the user's order (most recently saved first)
  return parsed.data.map((s) => bySlug.get(s)).filter((v): v is PropertyCardView => !!v);
}
