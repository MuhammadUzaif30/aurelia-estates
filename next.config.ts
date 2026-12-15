import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV !== "production";

/** Origin of uploaded media (LocalStack locally, CloudFront on AWS), if configured. */
function mediaOrigin(): URL | null {
  try {
    return process.env.S3_PUBLIC_URL ? new URL(process.env.S3_PUBLIC_URL) : null;
  } catch {
    return null;
  }
}
const media = mediaOrigin();

/**
 * Where browsers POST uploads: LocalStack locally (same origin as the media URL), the
 * bucket's regional S3 endpoint on AWS (media itself is then served by CloudFront).
 */
function uploadOrigin(): string | null {
  try {
    if (process.env.AWS_ENDPOINT_URL) return new URL(process.env.AWS_ENDPOINT_URL).origin;
  } catch {
    return null;
  }
  const bucket = process.env.S3_BUCKET;
  return bucket ? `https://${bucket}.s3.${process.env.AWS_REGION ?? "me-central-1"}.amazonaws.com` : null;
}
const upload = media ? uploadOrigin() : null;

/** LocalStack runs on localhost, which the image optimizer refuses by default (SSRF guard). */
const mediaIsLocal = media ? ["localhost", "127.0.0.1"].includes(media.hostname) : false;

// Static CSP without nonces: nonces force every page to render dynamically, which
// would throw away the prerendered shells cacheComponents gives us. Inline scripts
// (the theme boot script and Next's payload) therefore need 'unsafe-inline';
// everything else is locked to known origins. React needs 'unsafe-eval' in dev only.
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  ["img-src 'self' data: blob: https://images.unsplash.com", media?.origin].filter(Boolean).join(" "),
  "font-src 'self'",
  // Map tiles, glyphs and sprites; media (360° textures) and the S3 upload endpoint
  ["connect-src 'self' https://tiles.openfreemap.org", media?.origin, upload, isDev && "ws:"].filter(Boolean).join(" "),
  "worker-src 'self' blob:",
  "media-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
]
  .filter(Boolean)
  .join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
  ...(isDev ? [] : [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" }]),
];

const nextConfig: NextConfig = {
  // Minimal self-contained server bundle for the Docker image (phase 6)
  output: "standalone",
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  images: {
    // Only ever true for a localhost media origin (LocalStack); never on AWS
    dangerouslyAllowLocalIP: mediaIsLocal,
    remotePatterns: [
      // Unsplash seed photos carry sizing params (?w=…), so query strings are allowed for this host only
      { protocol: "https", hostname: "images.unsplash.com", pathname: "/photo-**" },
      // Uploaded media: the LocalStack bucket locally, CloudFront on AWS
      ...(media
        ? [
            {
              protocol: media.protocol.replace(":", "") as "http" | "https",
              hostname: media.hostname,
              port: media.port,
              pathname: `${media.pathname.replace(/\/$/, "")}/**`,
            },
          ]
        : []),
    ],
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      { source: "/admin/:path*", headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] },
      { source: "/admin", headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
