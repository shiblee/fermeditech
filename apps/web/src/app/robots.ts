import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/server-api";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/admin", "/api/", "/nl/klantenportaal", "/en/customer-portal"] }],
    sitemap: `${siteUrl()}/sitemap.xml`,
  };
}
