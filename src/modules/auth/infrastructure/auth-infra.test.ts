import { describe, expect, it } from "vitest";
import { buildBetterAuthOptions } from "./better-auth";
import { computeRateLimitWindowStart, hashRateLimitKey } from "./rate-limit-repository";

describe("T6: auth infrastructure unit invariants", () => {
  it("hashes rate-limit keys deterministically as 64-char hex SHA-256 without plaintext PII", () => {
    const hash = hashRateLimitKey("sign_in_pair", "203.0.113.10:admin@warehouse.ua");
    expect(hash).toMatch(/^[a-f0-9]{64}$/);
    expect(hash).not.toContain("admin@warehouse.ua");
    expect(hash).not.toContain("203.0.113.10");
    expect(hashRateLimitKey("sign_in_pair", "203.0.113.10:admin@warehouse.ua")).toBe(hash);
  });

  it("aligns fixed rate-limit windows cleanly to windowSeconds boundaries", () => {
    const now = new Date("2026-12-08T10:17:42.500Z");
    const windowStart = computeRateLimitWindowStart(now, 900);
    expect(windowStart.toISOString()).toBe("2026-12-08T10:15:00.000Z");

    const beforeMinuteRollover = computeRateLimitWindowStart(
      new Date("2026-12-26T08:24:59.999Z"),
      60,
    );
    const atMinuteRollover = computeRateLimitWindowStart(new Date("2026-12-26T08:25:00.000Z"), 60);
    expect(beforeMinuteRollover.toISOString()).toBe("2026-12-26T08:24:00.000Z");
    expect(atMinuteRollover.toISOString()).toBe("2026-12-26T08:25:00.000Z");
  });

  it("enables explicit account linking while disabling implicit linking and fail-closes missing secret in production", () => {
    const options = buildBetterAuthOptions({
      secret: "test-secret-at-least-32-characters-long",
      baseURL: "http://localhost:3000",
    });
    expect(options.emailAndPassword?.enabled).toBe(true);
    expect(options.emailAndPassword?.requireEmailVerification).toBe(false);
    expect(options.account?.accountLinking?.enabled).toBe(true);
    expect(options.account?.accountLinking?.disableImplicitLinking).toBe(true);

    const previousNodeEnv = process.env.NODE_ENV;
    const previousSecret = process.env.BETTER_AUTH_SECRET;
    try {
      (process.env as Record<string, string | undefined>).NODE_ENV = "production";
      delete process.env.BETTER_AUTH_SECRET;
      expect(() => buildBetterAuthOptions({})).toThrow(/BETTER_AUTH_SECRET/);
    } finally {
      (process.env as Record<string, string | undefined>).NODE_ENV = previousNodeEnv;
      if (previousSecret !== undefined) {
        process.env.BETTER_AUTH_SECRET = previousSecret;
      }
    }
  });
});
