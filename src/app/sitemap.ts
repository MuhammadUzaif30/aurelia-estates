import type { MetadataRoute } from "next";
import { connection } from "next/server";
import { getSitemapEntries } from "@/lib/queries";
import { env } from "@/lib/env";

// Generated per request (listings come from the database, which the build never reads);
// the reads themselves are cached and tagged.
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  await connection();
  const { properties, agents } = await getSitemapEntries();
  const pages = ["", "/properties", "/agents", "/about", "/contact"].map((path) => ({ url: `${env.SITE_URL}${path}` }));
  return [
    ...pages,
    ...properties.map((p) => ({ url: `${env.SITE_URL}/properties/${p.slug}`, lastModified: p.updatedAt })),
    ...agents.map((a) => ({ url: `${env.SITE_URL}/agents/${a.slug}` })),
  ];
}
