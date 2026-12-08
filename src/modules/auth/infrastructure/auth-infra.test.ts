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
  });

  it("enforces accountLinking.enabled: false and requireEmailVerification: false in Better Auth options", () => {
    const options = buildBetterAuthOptions({
      secret: "test-secret-at-least-32-characters-long",
      baseURL: "http://localhost:3000",
    });
    expect(options.emailAndPassword?.enabled).toBe(true);
    expect(options.emailAndPassword?.requireEmailVerification).toBe(false);
    expect(options.account?.accountLinking?.enabled).toBe(false);
  });
});
