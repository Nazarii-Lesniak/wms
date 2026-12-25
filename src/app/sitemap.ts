import type { MetadataRoute } from "next";
import { resolveSiteBaseUrl } from "@/shared/seo/site-url";

const PUBLIC_PATHS = ["", "/features", "/pricing"] as const;
const LOCALES = ["uk", "en"] as const;

export default function sitemap(): MetadataRoute.Sitemap {
  const baseUrl = resolveSiteBaseUrl();

  return PUBLIC_PATHS.flatMap((path) => {
    const languages = {
      uk: `${baseUrl}/uk${path}`,
      en: `${baseUrl}/en${path}`,
      "x-default": `${baseUrl}/uk${path}`,
    };

    return LOCALES.map((locale) => ({
      url: `${baseUrl}/${locale}${path}`,
      changeFrequency: "monthly" as const,
      priority: path === "" ? 1.0 : 0.8,
      alternates: {
        languages,
      },
    }));
  });
}
