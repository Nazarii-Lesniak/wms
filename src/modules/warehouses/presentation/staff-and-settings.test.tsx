import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { loadLocaleMessages } from "@/shared/i18n/load-messages";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

import { resolveWarehouseErrorKey } from "./error-mapping";
import { buildInvitationSharePath, resolveSettingsPosture } from "./settings-posture";
import { StaffManagementClient } from "./staff-management-client";
import { WarehouseSettingsClient } from "./warehouse-settings-client";

const enMessages = loadLocaleMessages("en") as Record<string, unknown>;

describe("T15 & T17: staff invitations, solo Sandbox settings, and Danger Zone posture", () => {
  it("resolves exact owner, invited admin, and invited non-admin settings postures with active-role precedence (F-05)", () => {
    expect(resolveSettingsPosture({ isOwner: true, activeRole: "system_administrator" })).toEqual({
      canEditMetadata: true,
      canSeeDangerZone: true,
      canLeaveWarehouse: false,
    });

    expect(resolveSettingsPosture({ isOwner: true, activeRole: "picker" })).toEqual({
      canEditMetadata: false,
      canSeeDangerZone: false,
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

  it("maps warehouses.already_member and sandbox.reset_in_progress to localized keys", () => {
    expect(
      resolveWarehouseErrorKey({
        code: "CONFLICT",
        message: "already member",
        details: { reason: "warehouses.already_member" },
      }),
    ).toBe("errors.reasons.warehouses_already_member");

    expect(
      resolveWarehouseErrorKey({
        code: "CONFLICT",
        message: "reset in progress",
        details: { reason: "sandbox.reset_in_progress" },
      }),
    ).toBe("errors.reasons.sandbox_reset_in_progress");
  });

  it("builds locale-preserving shareable invitation paths", () => {
    expect(buildInvitationSharePath("uk", "tok_123")).toBe("/uk/invite/tok_123");
    expect(buildInvitationSharePath("en", "a b")).toBe("/en/invite/a%20b");
  });

  it("renders SCR-05 solo Sandbox StaffManagementClient with legacy extra members preserved", () => {
    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={enMessages} timeZone="Europe/Kyiv">
        <StaffManagementClient
          locale="en"
          warehouseId="wh-sbx-1"
          isSandbox
          seatsUsed={2}
          seatsLimit={5}
          members={[
            {
              id: "m1",
              displayName: "Owner User",
              username: "owner",
              email: "owner@sandbox.example.test",
              isOwner: true,
              grantedRoles: ["warehouse_manager"],
              activeRole: "warehouse_manager",
            },
            {
              id: "m2",
              displayName: "Legacy Extra",
              username: "extra",
              email: "extra@sandbox.example.test",
              isOwner: false,
              grantedRoles: ["picker"],
              activeRole: "picker",
            },
          ]}
          invitations={[]}
        />
      </NextIntlClientProvider>,
    );

    expect(html).toContain("Demo Warehouse");
    expect(html).toContain("Invitations and member additions are disabled in Demo Warehouses.");
    expect(html).toContain("Existing extra members remain intact; new invitations are blocked.");
    expect(html).toContain("Legacy Extra");
    expect(html).not.toContain("2 / 5");
  });

  it("renders SCR-05/SCR-06 WarehouseSettingsClient with sandboxResetSlot and hides Leave on Sandbox", () => {
    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={enMessages} timeZone="Europe/Kyiv">
        <WarehouseSettingsClient
          locale="en"
          warehouseId="wh-sbx-1"
          initialName="Sandbox Warehouse"
          initialAddress=""
          isOwner
          isSandbox
          activeRole="system_administrator"
          sandboxResetSlot={<div data-testid="sandbox-reset-slot">Reset Trigger</div>}
        />
      </NextIntlClientProvider>,
    );

    expect(html).toContain("Reset Trigger");
    expect(html).not.toContain("Leave Warehouse");
    expect(html).toContain("Warehouse switcher");

    // Non-owner floor role (picker) sees Warehouse Switcher unconditionally with read-only metadata and Leave Warehouse (AC-09).
    const pickerHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={enMessages} timeZone="UTC">
        <WarehouseSettingsClient
          locale="en"
          warehouseId="wh-custom-1"
          initialName="Kyiv Hub"
          initialAddress="1 Warehouse St"
          isOwner={false}
          isSandbox={false}
          activeRole="picker"
          accessibleWarehouses={[
            { id: "wh-custom-1", name: "Kyiv Hub", isOwner: false, isSandbox: false },
          ]}
          ownedCustomWarehouseCount={0}
        />
      </NextIntlClientProvider>,
    );
    expect(pickerHtml).toContain("Warehouse switcher");
    expect(pickerHtml).toContain("Kyiv Hub");
    expect(pickerHtml).toContain("Leave warehouse");
    expect(pickerHtml).not.toContain("Danger Zone");
    expect(pickerHtml).not.toContain("Timezone");
  });

  it("preserves /settings on warehouse switch, locks metadata for non-admin, and enforces account-quota creation (AC-06)", () => {
    const managerHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={enMessages} timeZone="UTC">
        <WarehouseSettingsClient
          locale="en"
          warehouseId="wh-sbx-1"
          initialName="Demo Warehouse"
          initialAddress=""
          isOwner
          isSandbox
          activeRole="warehouse_manager"
          accessibleWarehouses={[
            { id: "wh-sbx-1", name: "Demo Warehouse", isOwner: true, isSandbox: true },
            { id: "wh-custom-2", name: "Lviv Depot", isOwner: false, isSandbox: false },
          ]}
          ownedCustomWarehouseCount={0}
        />
      </NextIntlClientProvider>,
    );

    expect(managerHtml).toContain('href="/en/w/wh-custom-2/settings"');
    expect(managerHtml).toContain("Create Custom Warehouse");
    expect(managerHtml).toContain(
      "Switch to System Administrator to edit warehouse name and address.",
    );

    const quotaReachedHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={enMessages} timeZone="UTC">
        <WarehouseSettingsClient
          locale="en"
          warehouseId="wh-custom-1"
          initialName="Kyiv Hub"
          initialAddress="Kyiv"
          isOwner
          isSandbox={false}
          activeRole="system_administrator"
          accessibleWarehouses={[
            { id: "wh-custom-1", name: "Kyiv Hub", isOwner: true, isSandbox: false },
            { id: "wh-sbx-1", name: "Demo Warehouse", isOwner: true, isSandbox: true },
          ]}
          ownedCustomWarehouseCount={1}
        />
      </NextIntlClientProvider>,
    );

    expect(quotaReachedHtml).toContain('href="/en/w/wh-sbx-1/settings"');
    expect(quotaReachedHtml).toContain('data-custom-quota-reached="true"');
  });
});
