import { describe, expect, it } from "vitest";
import { resolveWarehouseErrorKey, resolveWorkspaceNoticeKey } from "./error-mapping";

describe("T13: warehouse onboarding & invite error mapping", () => {
  it("maps whitelisted workspace notice codes and drops untrusted raw query strings (F-08)", () => {
    expect(resolveWorkspaceNoticeKey("warehouse_deleted")).toBe("notices.warehouseDeleted");
    expect(resolveWorkspaceNoticeKey("warehouse_left")).toBe("notices.warehouseLeft");
    expect(resolveWorkspaceNoticeKey("access_removed")).toBe("notices.accessRemoved");
    expect(resolveWorkspaceNoticeKey("<script>alert(1)</script>")).toBeNull();
    expect(resolveWorkspaceNoticeKey(null)).toBeNull();
  });

  it("maps warehouse quota, direct-add, Danger Zone, and invitation reasons to approved i18n keys", () => {
    expect(
      resolveWarehouseErrorKey({
        code: "QUOTA_EXCEEDED",
        message: "cap",
        details: { reason: "warehouses.owned_warehouse_limit_reached" },
      }),
    ).toBe("errors.reasons.warehouses_owned_warehouse_quota_reached");

    expect(
      resolveWarehouseErrorKey({
        code: "QUOTA_EXCEEDED",
        message: "seats",
        details: { reason: "warehouses.seat_limit_reached" },
      }),
    ).toBe("errors.reasons.warehouses_seat_quota_reached");

    expect(
      resolveWarehouseErrorKey({
        code: "NOT_FOUND",
        message: "invalid invite",
        details: { reason: "warehouses.invitation_invalid" },
      }),
    ).toBe("errors.reasons.warehouses_invitation_invalid");
  });
});
