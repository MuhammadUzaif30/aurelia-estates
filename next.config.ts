import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Minimal self-contained server bundle for the Docker image (phase 6)
  output: "standalone",
  cacheComponents: true,
  partialPrefetching: true,
  images: {
    remotePatterns: [
      // Unsplash seed photos carry sizing params (?w=…), so query strings are allowed for this host only
      { protocol: "https", hostname: "images.unsplash.com", pathname: "/photo-**" },
      // CloudFront/S3 domain is added here once the infra exists (phase 8)
    ],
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
