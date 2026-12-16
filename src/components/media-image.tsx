import Image, { type ImageProps } from "next/image";
import { isOptimizableMedia } from "@/lib/media-url";

/**
 * next/image for URLs that come from the database (uploaded media and seed photos).
 * The image optimizer only fetches https origins listed in next.config (Unsplash and
 * CloudFront), so the same build works in every environment. LocalStack's plain-http
 * media is served as-is instead; the production image never allows local addresses.
 */
export function MediaImage({ src, alt, unoptimized, ...props }: ImageProps & { src: string; ref?: React.Ref<HTMLImageElement> }) {
  return <Image src={src} alt={alt} unoptimized={unoptimized ?? !isOptimizableMedia(src)} {...props} />;
}
