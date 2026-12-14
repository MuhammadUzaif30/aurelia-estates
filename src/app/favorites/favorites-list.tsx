"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { loadFavoriteCards } from "@/app/actions/favorites";
import { PropertyGrid } from "@/components/property/property-grid";
import { useFavorites } from "@/lib/favorites";
import type { PropertyCardView } from "@/lib/view-models";

export function FavoritesList() {
  const slugs = useFavorites();
  const [cards, setCards] = useState<PropertyCardView[] | null>(null);
  const key = slugs.join(",");

  useEffect(() => {
    let active = true;
    loadFavoriteCards(key ? key.split(",") : []).then((c) => active && setCards(c));
    return () => {
      active = false;
    };
  }, [key]);

  if (cards === null) {
    return (
      <ul className="mt-16 grid gap-x-8 gap-y-14 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: Math.max(1, Math.min(slugs.length, 3)) }, (_, i) => (
          <li key={i} className="aspect-[4/5] animate-pulse rounded-xl bg-muted" />
        ))}
      </ul>
    );
  }

  // Hide cards the user just un-saved without waiting for the server round trip
  const visible = cards.filter((c) => slugs.includes(c.slug));

  if (visible.length === 0) {
    return (
      <div className="mt-16 rounded-2xl border border-dashed border-border py-28 text-center">
        <p className="font-display text-4xl">No saved homes yet.</p>
        <p className="mt-3 text-subtle">Tap the heart on any property to keep it here.</p>
        <Link href="/properties" className="mt-8 inline-block rounded-full bg-brand px-7 py-3.5 text-canvas transition-colors hover:bg-contrast">
          Browse properties
        </Link>
      </div>
    );
  }

  return (
    <>
      <p className="meta-label mt-16 border-b border-border pb-4">
        {visible.length} saved {visible.length === 1 ? "home" : "homes"}
      </p>
      <PropertyGrid properties={visible} className="mt-10" />
    </>
  );
}
