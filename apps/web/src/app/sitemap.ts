import type { MetadataRoute } from "next";
import { getSitemapEntries, siteUrl } from "@/lib/server-api";

export const dynamic = "force-dynamic";

/** Only live, indexable translations; each with its hreflang alternates. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = siteUrl();
  const entries = await getSitemapEntries();
  return entries.map((e) => ({
    url: `${base}${e.path}`,
    lastModified: e.lastModified,
    alternates: { languages: Object.fromEntries(e.alternates.map((a) => [a.locale, `${base}${a.path}`])) },
  }));
}
