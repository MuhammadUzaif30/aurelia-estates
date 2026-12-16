/**
 * Whether the image optimizer may fetch this URL: site-relative paths and https only.
 * Remote https hosts must still match images.remotePatterns in next.config.ts.
 */
export function isOptimizableMedia(src: string): boolean {
  if (src.startsWith("/") && !src.startsWith("//")) return true;
  try {
    return new URL(src).protocol === "https:";
  } catch {
    return false;
  }
}
