import { describe, expect, it } from "vitest";
import { normalizeLocale } from "@/shared/i18n/routing";
import { resolveAuthErrorReasonKey } from "./error-mapping";
import { resolveProxyRedirect } from "./proxy-guard";

describe("T12: auth proxy guard and error mapping", () => {
  it("redirects unauthenticated visits to protected workspace/account/onboarding routes while preserving locale", () => {
    expect(
      resolveProxyRedirect({
        pathname: "/uk/w/0194f6a0-0000-7000-8000-000000000001",
        hasSessionCookie: false,
      }),
    ).toBe("/uk/sign-in");

    expect(
      resolveProxyRedirect({
        pathname: "/en/account",
        hasSessionCookie: false,
      }),
    ).toBe("/en/sign-in");

    expect(
      resolveProxyRedirect({
        pathname: "/uk/onboarding",
        hasSessionCookie: false,
      }),
    ).toBe("/uk/sign-in");
  });

  it("allows public invite links and never redirect-loops on sign-in or sign-up", () => {
    expect(
      resolveProxyRedirect({
        pathname: "/uk/invite/secret-token-123",
        hasSessionCookie: false,
      }),
    ).toBeNull();

    expect(
      resolveProxyRedirect({
        pathname: "/en/sign-in",
        hasSessionCookie: false,
      }),
    ).toBeNull();

    expect(
      resolveProxyRedirect({
        pathname: "/uk/w/0194f6a0-0000-7000-8000-000000000001",
        hasSessionCookie: true,
      }),
    ).toBeNull();
  });

  it("maps AppError reasons to approved i18n keys cleanly", () => {
    expect(
      resolveAuthErrorReasonKey({
        code: "CONFLICT",
        message: "collision",
        details: { reason: "auth.unverified_email_collision" },
      }),
    ).toBe("errors.reasons.auth_unverified_email_collision");

    expect(
      resolveAuthErrorReasonKey({
        code: "RATE_LIMITED",
        message: "slow down",
        details: { reason: "auth.rate_limited" },
      }),
    ).toBe("errors.reasons.auth_rate_limited");
  });

  it("sanitizes locale strings against open redirects (F-03)", () => {
    expect(normalizeLocale("uk")).toBe("uk");
    expect(normalizeLocale("en")).toBe("en");
    expect(normalizeLocale("/evil.com")).toBe("uk");
    expect(normalizeLocale("https://evil.com")).toBe("uk");
    expect(normalizeLocale("")).toBe("uk");
  });
});
