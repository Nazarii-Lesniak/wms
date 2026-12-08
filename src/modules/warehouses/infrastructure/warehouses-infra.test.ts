import { describe, expect, it } from "vitest";
import { computeInvitationDisplayStatus, hashInvitationToken } from "./invitation-repository";

describe("T8: warehouses infrastructure unit helpers", () => {
  it("hashes raw invitation tokens to 64-char hex SHA-256", () => {
    const raw = "invite-secret-token-value";
    const hashed = hashInvitationToken(raw);
    expect(hashed).toMatch(/^[a-f0-9]{64}$/);
    expect(hashed).not.toContain(raw);
    expect(hashInvitationToken(raw)).toBe(hashed);
  });

  it("computes display_status = 'expired' dynamically for pending rows past expiresAt", () => {
    const now = new Date("2026-12-10T12:00:00.000Z");
    expect(
      computeInvitationDisplayStatus("pending", new Date("2026-12-09T12:00:00.000Z"), now),
    ).toBe("expired");
    expect(
      computeInvitationDisplayStatus("pending", new Date("2026-12-11T12:00:00.000Z"), now),
    ).toBe("pending");
    expect(
      computeInvitationDisplayStatus("redeemed", new Date("2026-12-09T12:00:00.000Z"), now),
    ).toBe("redeemed");
    expect(
      computeInvitationDisplayStatus("revoked", new Date("2026-12-11T12:00:00.000Z"), now),
    ).toBe("revoked");
  });
});
