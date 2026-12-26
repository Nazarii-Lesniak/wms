import type { MetadataRoute } from "next";
import { resolveSiteBaseUrl } from "@/shared/seo/site-url";

export default function robots(): MetadataRoute.Robots {
  const baseUrl = resolveSiteBaseUrl();
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: "/api/",
    },
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}
