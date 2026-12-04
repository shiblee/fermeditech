import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/server-api";

// Rendered per request: SITE_URL is read at run time, so one image serves staging and production.
export const dynamic = "force-dynamic";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/admin", "/manufacturer", "/api/", "/nl/klantenportaal", "/en/customer-portal"] }],
    sitemap: `${siteUrl()}/sitemap.xml`,
  };
}
