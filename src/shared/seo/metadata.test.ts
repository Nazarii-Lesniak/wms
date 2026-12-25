import { afterEach, describe, expect, it } from "vitest";
import robots from "@/app/robots";
import sitemap from "@/app/sitemap";
import { buildPublicPageMetadata, PRIVATE_ROBOTS } from "./metadata";
import { resolveSiteBaseUrl } from "./site-url";

const ORIGINAL_APP_URL = process.env.NEXT_PUBLIC_APP_URL;
const ORIGINAL_VERCEL_URL = process.env.VERCEL_PROJECT_PRODUCTION_URL;

afterEach(() => {
  if (ORIGINAL_APP_URL === undefined) {
    delete process.env.NEXT_PUBLIC_APP_URL;
  } else {
    process.env.NEXT_PUBLIC_APP_URL = ORIGINAL_APP_URL;
  }
  if (ORIGINAL_VERCEL_URL === undefined) {
    delete process.env.VERCEL_PROJECT_PRODUCTION_URL;
  } else {
    process.env.VERCEL_PROJECT_PRODUCTION_URL = ORIGINAL_VERCEL_URL;
  }
});

describe("resolveSiteBaseUrl", () => {
  it("prefers NEXT_PUBLIC_APP_URL and strips trailing slash", () => {
    process.env.NEXT_PUBLIC_APP_URL = "https://rackloop.example.test/";
    process.env.VERCEL_PROJECT_PRODUCTION_URL = "rackloop.vercel.app";
    expect(resolveSiteBaseUrl()).toBe("https://rackloop.example.test");
  });

  it("falls back to VERCEL_PROJECT_PRODUCTION_URL then localhost", () => {
    delete process.env.NEXT_PUBLIC_APP_URL;
    process.env.VERCEL_PROJECT_PRODUCTION_URL = "rackloop.vercel.app";
    expect(resolveSiteBaseUrl()).toBe("https://rackloop.vercel.app");

    delete process.env.VERCEL_PROJECT_PRODUCTION_URL;
    expect(resolveSiteBaseUrl()).toBe("http://localhost:3000");
  });
});

describe("buildPublicPageMetadata and PRIVATE_ROBOTS", () => {
  it("defines non-indexing PRIVATE_ROBOTS", () => {
    expect(PRIVATE_ROBOTS).toEqual({ index: false, follow: false });
  });

  it("builds canonical, reciprocal hreflang with x-default -> /uk*, and localized OG image", () => {
    process.env.NEXT_PUBLIC_APP_URL = "https://rackloop.example.test";
    const meta = buildPublicPageMetadata({
      locale: "en",
      path: "/pricing",
      title: "Pricing — RackLoop",
      description: "Transparent Free vs Paid concept comparison",
    });

    expect(meta.alternates?.canonical).toBe("https://rackloop.example.test/en/pricing");
    expect(meta.alternates?.languages).toEqual({
      uk: "https://rackloop.example.test/uk/pricing",
      en: "https://rackloop.example.test/en/pricing",
      "x-default": "https://rackloop.example.test/uk/pricing",
    });
    expect(meta.openGraph?.images).toEqual([
      {
        url: "https://rackloop.example.test/og/rackloop-en.png",
        width: 1200,
        height: 630,
        alt: "Pricing — RackLoop",
      },
    ]);
  });
});

describe("robots and sitemap routes", () => {
  it("robots disallows /api/ only and points to sitemap", () => {
    process.env.NEXT_PUBLIC_APP_URL = "https://rackloop.example.test";
    const result = robots();
    expect(result.rules).toEqual({ userAgent: "*", allow: "/", disallow: "/api/" });
    expect(result.sitemap).toBe("https://rackloop.example.test/sitemap.xml");
  });

  it("sitemap lists strictly the 6 canonical public uk/en URLs with x-default -> /uk*", () => {
    process.env.NEXT_PUBLIC_APP_URL = "https://rackloop.example.test";
    const entries = sitemap();
    expect(entries.map((entry) => entry.url)).toEqual([
      "https://rackloop.example.test/uk",
      "https://rackloop.example.test/en",
      "https://rackloop.example.test/uk/features",
      "https://rackloop.example.test/en/features",
      "https://rackloop.example.test/uk/pricing",
      "https://rackloop.example.test/en/pricing",
    ]);
    for (const entry of entries) {
      expect(entry.alternates?.languages?.["x-default"]).toMatch(/\/uk(\/|$)/);
    }
  });
});
