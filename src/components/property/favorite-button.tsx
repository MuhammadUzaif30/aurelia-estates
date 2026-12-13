"use client";

import { Heart } from "lucide-react";
import { cn } from "@/lib/utils";
import { toggleFavorite, useFavorites } from "@/lib/favorites";

export function FavoriteButton({ slug, title, className }: { slug: string; title: string; className?: string }) {
  const saved = useFavorites().includes(slug);

  return (
    <button
      type="button"
      onClick={(e) => {
        // Cards are links; don't navigate when saving
        e.preventDefault();
        e.stopPropagation();
        toggleFavorite(slug);
      }}
      aria-pressed={saved}
      aria-label={saved ? `Remove ${title} from saved homes` : `Save ${title}`}
      className={cn(
        "grid size-10 place-items-center rounded-full bg-ink/60 backdrop-blur transition-all duration-300 hover:scale-110 active:scale-95",
        saved ? "text-gold" : "text-bone",
        className,
      )}
    >
      <Heart className={cn("size-[18px] transition-transform duration-300", saved && "scale-110 fill-current")} />
    </button>
  );
}
