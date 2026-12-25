/**
 * Content-Security-Policy, built at request time (in src/proxy.ts) from runtime env so
 * one image works in every environment: the media origin (local S3 in development, CloudFront
 * on AWS) and the S3 upload origin are not known at build time.
 *
 * No nonces: they would force every page to render dynamically and throw away the
 * prerendered shells, so inline scripts (the theme boot script and Next's payload) need
 * 'unsafe-inline'. Everything else is locked to known origins. React needs 'unsafe-eval'
 * in development only.
 */
export type CspInput = {
  dev: boolean;
  /** Public base URL of uploaded media (S3_PUBLIC_URL). */
  mediaUrl?: string;
  /** Local S3 endpoint (AWS_ENDPOINT_URL); unset on AWS. */
  endpointUrl?: string;
  bucket: string;
  region: string;
};

function origin(url: string | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}

/**
 * Where browsers POST uploads: the local S3 endpoint in development, the bucket's regional
 * endpoint on AWS (media itself is then served by CloudFront).
 */
export function uploadOrigin({ endpointUrl, bucket, region }: Pick<CspInput, "endpointUrl" | "bucket" | "region">): string {
  return origin(endpointUrl) ?? `https://${bucket}.s3.${region}.amazonaws.com`;
}

export function buildCsp(input: CspInput): string {
  const media = origin(input.mediaUrl);
  const upload = media ? uploadOrigin(input) : null;
  const list = (...items: (string | null | false | undefined)[]) => [...new Set(items.filter(Boolean))].join(" ");

  return [
    "default-src 'self'",
    list("script-src 'self' 'unsafe-inline'", input.dev && "'unsafe-eval'"),
    "style-src 'self' 'unsafe-inline'",
    list("img-src 'self' data: blob: https://images.unsplash.com", media),
    "font-src 'self'",
    // Map tiles, glyphs and sprites; media (360° textures) and the S3 upload endpoint
    list("connect-src 'self' https://tiles.openfreemap.org", media, upload, input.dev && "ws:"),
    "worker-src 'self' blob:",
    "media-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}
