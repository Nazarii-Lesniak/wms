import type { Metadata } from "next";
import { resolveSiteBaseUrl } from "./site-url";

export const PRIVATE_ROBOTS = {
  index: false,
  follow: false,
} as const;

export interface PublicPageMetadataInput {
  readonly locale: string;
  readonly path: "" | "/features" | "/pricing";
  readonly title: string;
  readonly description: string;
}

export function buildPublicPageMetadata({
  locale,
  path,
  title,
  description,
}: PublicPageMetadataInput): Metadata {
  const baseUrl = resolveSiteBaseUrl();
  const normalizedLocale = locale === "en" ? "en" : "uk";
  const ukUrl = `${baseUrl}/uk${path}`;
  const enUrl = `${baseUrl}/en${path}`;
  const canonicalUrl = `${baseUrl}/${normalizedLocale}${path}`;
  const ogImageUrl = `${baseUrl}/og/rackloop-${normalizedLocale}.png`;

  return {
    title,
    description,
    alternates: {
      canonical: canonicalUrl,
      languages: {
        uk: ukUrl,
        en: enUrl,
        "x-default": ukUrl,
      },
    },
    openGraph: {
      title,
      description,
      url: canonicalUrl,
      siteName: "RackLoop",
      locale: normalizedLocale === "uk" ? "uk_UA" : "en_US",
      type: "website",
      images: [
        {
          url: ogImageUrl,
          width: 1200,
          height: 630,
          alt: title,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [ogImageUrl],
    },
  };
}
