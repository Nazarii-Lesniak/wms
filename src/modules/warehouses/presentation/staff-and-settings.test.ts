import { describe, expect, it } from "vitest";
import { buildInvitationSharePath, resolveSettingsPosture } from "./settings-posture";

describe("T15: staff invitations and warehouse settings posture", () => {
  it("resolves exact owner, invited admin, and invited non-admin settings postures", () => {
    expect(resolveSettingsPosture({ isOwner: true, activeRole: "system_administrator" })).toEqual({
      canEditMetadata: true,
      canSeeDangerZone: true,
      canLeaveWarehouse: false,
    });

    expect(resolveSettingsPosture({ isOwner: false, activeRole: "system_administrator" })).toEqual({
      canEditMetadata: true,
      canSeeDangerZone: false,
      canLeaveWarehouse: true,
    });

    expect(resolveSettingsPosture({ isOwner: false, activeRole: "picker" })).toEqual({
      canEditMetadata: false,
      canSeeDangerZone: false,
      canLeaveWarehouse: true,
    });
  });

  it("builds locale-preserving shareable invitation paths", () => {
    expect(buildInvitationSharePath("uk", "tok_123")).toBe("/uk/invite/tok_123");
    expect(buildInvitationSharePath("en", "a b")).toBe("/en/invite/a%20b");
  });
});
