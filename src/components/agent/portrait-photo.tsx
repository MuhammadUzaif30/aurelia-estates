"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { MediaImage } from "@/components/media-image";

/**
 * A portrait photo that falls back to `fallback` (the monogram) when the image can't load,
 * e.g. the optimizer returns 504 or an uploaded object is gone, instead of an empty circle.
 * Also catches a failure that happened before hydration, when onError wasn't attached yet.
 */
export function PortraitPhoto({
  src,
  alt,
  sizes,
  priority,
  className,
  fallback,
}: {
  src: string;
  alt: string;
  sizes: string;
  priority?: boolean;
  className?: string;
  fallback: ReactNode;
}) {
  const [failed, setFailed] = useState(false);
  const ref = useRef<HTMLImageElement>(null);

  useEffect(() => {
    const img = ref.current;
    // An image that finished loading before hydration with no pixels has already failed
    if (img && img.complete && img.naturalWidth === 0) setFailed(true);
  }, []);

  if (failed) return fallback;
  return (
    <MediaImage ref={ref} src={src} alt={alt} fill priority={priority} sizes={sizes} className={className} onError={() => setFailed(true)} />
  );
}
