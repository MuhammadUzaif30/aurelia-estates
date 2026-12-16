import { MediaImage } from "@/components/media-image";
import { cn } from "@/lib/utils";

/** Initials for agents without a photo: "Ayesha Siddiqui" → "AS". */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const first = parts[0]?.[0] ?? "";
  const last = parts.length > 1 ? parts[parts.length - 1][0] : "";
  return (first + last).toUpperCase();
}

/**
 * An agent's photo, or a typeset monogram when there isn't one. Fills its (relative,
 * sized) parent like next/image `fill`.
 */
export function AgentPortrait({
  name,
  photoUrl,
  sizes,
  priority,
  className,
  monogramClassName,
}: {
  name: string;
  photoUrl: string | null;
  sizes: string;
  priority?: boolean;
  className?: string;
  monogramClassName?: string;
}) {
  if (photoUrl) {
    return <MediaImage src={photoUrl} alt={name} fill priority={priority} sizes={sizes} className={cn("object-cover", className)} />;
  }
  return (
    <span
      role="img"
      aria-label={name}
      className={cn("absolute inset-0 grid place-items-center bg-surface font-display text-brand", monogramClassName)}
    >
      {initials(name)}
    </span>
  );
}
