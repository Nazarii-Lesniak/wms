import { describe, expect, it } from "vitest";
import { isInvalidLocalePath, resolveProxyRedirect, shouldNoIndexPath } from "./proxy-guard";

describe("resolveProxyRedirect", () => {
  it("redirects unauthenticated protected paths to localized sign-in while leaving /invite public", () => {
    expect(resolveProxyRedirect({ pathname: "/en/w/123", hasSessionCookie: false })).toBe(
      "/en/sign-in",
    );
    expect(resolveProxyRedirect({ pathname: "/uk/account", hasSessionCookie: false })).toBe(
      "/uk/sign-in",
    );
    expect(
      resolveProxyRedirect({ pathname: "/en/invite/tok_1", hasSessionCookie: false }),
    ).toBeNull();
  });
});

describe("shouldNoIndexPath", () => {
  it("marks private, invite, account, onboarding, and auth routes as noindex", () => {
    for (const path of [
      "/uk/w/abc",
      "/en/w/abc/inventory",
      "/w/abc",
      "/uk/invite/token123",
      "/invite/token123",
      "/uk/account",
      "/en/onboarding",
      "/uk/sign-in",
      "/en/sign-up",
      "/sign-in",
    ]) {
      expect(shouldNoIndexPath(path)).toBe(true);
    }
  });

  it("leaves public pages indexable", () => {
    for (const path of ["/", "/uk", "/en", "/uk/features", "/en/pricing", "/pricing"]) {
      expect(shouldNoIndexPath(path)).toBe(false);
    }
  });
});

describe("isInvalidLocalePath", () => {
  it("flags unknown locale prefixes so proxy passes through to direct 404", () => {
    expect(isInvalidLocalePath("/fr/pricing")).toBe(true);
    expect(isInvalidLocalePath("/de")).toBe(true);
    expect(isInvalidLocalePath("/unknown/path")).toBe(true);
  });

  it("allows valid locales, root, valid unprefixed routes, assets, and SEO/API routes", () => {
    for (const path of [
      "/",
      "/uk",
      "/en",
      "/uk/pricing",
      "/en/features",
      "/pricing",
      "/features",
      "/sign-in",
      "/sign-up",
      "/account",
      "/onboarding",
      "/w/123",
      "/invite/abc",
      "/api/health",
      "/_next/static/chunk.js",
      "/robots.txt",
      "/sitemap.xml",
      "/og/rackloop-uk.png",
    ]) {
      expect(isInvalidLocalePath(path)).toBe(false);
    }
  });
});
