import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV !== "production";

// The Content-Security-Policy is set per request in src/proxy.ts from runtime env, so
// nothing environment-specific is baked into the build (one image for every environment).
// These headers are the same everywhere.
const securityHeaders = [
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
    // Fixed patterns so the same build works everywhere. Only https origins go through the
    // optimizer: LocalStack's plain-http media is rendered unoptimized (MediaImage), so
    // local addresses are never allowed.
    remotePatterns: [
      // Unsplash seed photos carry sizing params (?w=…), so query strings are allowed for this host only
      { protocol: "https", hostname: "images.unsplash.com", pathname: "/photo-**" },
      // Uploaded media on AWS, served by CloudFront (phase 8). A custom media domain needs adding here.
      { protocol: "https", hostname: "**.cloudfront.net", pathname: "/**" },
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
