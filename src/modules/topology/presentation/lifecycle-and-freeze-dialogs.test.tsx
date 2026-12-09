import { readFileSync } from "node:fs";
import path from "node:path";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@radix-ui/react-dialog", () => ({
  Root: ({ open, children }: { readonly open?: boolean; readonly children?: ReactNode }) =>
    open ? <div data-testid="dialog-root">{children}</div> : null,
  Portal: ({ children }: { readonly children?: ReactNode }) => <>{children}</>,
  Overlay: ({ className }: { readonly className?: string }) => <div className={className} />,
  Content: ({
    children,
    className,
  }: {
    readonly children?: ReactNode;
    readonly className?: string;
  }) => (
    <div role="dialog" className={className}>
      {children}
    </div>
  ),
  Title: ({
    children,
    className,
  }: {
    readonly children?: ReactNode;
    readonly className?: string;
  }) => <h2 className={className}>{children}</h2>,
  Description: ({
    children,
    className,
  }: {
    readonly children?: ReactNode;
    readonly className?: string;
  }) => <p className={className}>{children}</p>,
  Close: ({ children }: { readonly children?: ReactNode }) => <>{children}</>,
}));

import {
  getAvailableFreezeReasonCodes,
  getAvailableUnblockReasonCodes,
  SoftFreezeDialog,
  validateSoftFreezeClientInput,
} from "./soft-freeze-dialog";
import { resolveTopologyConfirmModeConfig, TopologyConfirmDialog } from "./topology-confirm-dialog";

const REPO_ROOT = path.resolve(import.meta.dirname, "../../../..");
const enMessages = JSON.parse(
  readFileSync(path.join(REPO_ROOT, "messages/en.json"), "utf8"),
) as Record<string, unknown>;

describe("T10: SCR-06 TopologyConfirmDialog and SCR-07 SoftFreezeDialog", () => {
  it("renders all 4 open confirmation modes for SCR-06", () => {
    const deleteZone = resolveTopologyConfirmModeConfig({
      kind: "deleteZone",
      zoneId: "z-1",
      zoneCode: "STG",
    });
    expect(deleteZone.variant).toBe("danger");
    expect(deleteZone.titleKey).toBe("topology.confirm.deleteZoneTitle");

    const deactivateBin = resolveTopologyConfirmModeConfig({
      kind: "deactivateBin",
      binId: "b-1",
      canonicalAddress: "STG-01-01-1-A",
    });
    expect(deactivateBin.variant).toBe("primary");
    expect(deactivateBin.titleKey).toBe("topology.confirm.deactivateBinTitle");

    const reactivateBin = resolveTopologyConfirmModeConfig({
      kind: "reactivateBin",
      binId: "b-1",
      canonicalAddress: "STG-01-01-1-A",
    });
    expect(reactivateBin.variant).toBe("primary");
    expect(reactivateBin.titleKey).toBe("topology.confirm.reactivateBinTitle");

    const deleteBin = resolveTopologyConfirmModeConfig({
      kind: "deleteBin",
      binId: "b-1",
      canonicalAddress: "STG-01-01-1-A",
    });
    expect(deleteBin.variant).toBe("danger");
    expect(deleteBin.titleKey).toBe("topology.confirm.deleteBinTitle");

    const deleteZoneHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={enMessages} timeZone="Europe/Kyiv">
        <TopologyConfirmDialog
          target={{ kind: "deleteZone", zoneId: "z-1", zoneCode: "STG" }}
          onClose={() => undefined}
          locale="en"
          warehouseId="wh-1"
          onSuccess={() => undefined}
        />
      </NextIntlClientProvider>,
    );
    expect(deleteZoneHtml).toContain("Delete Zone STG?");
    expect(deleteZoneHtml).toContain("Delete Zone");

    const deleteBinHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={enMessages} timeZone="Europe/Kyiv">
        <TopologyConfirmDialog
          target={{ kind: "deleteBin", binId: "b-1", canonicalAddress: "STG-01-01-1-A" }}
          onClose={() => undefined}
          locale="en"
          warehouseId="wh-1"
          onSuccess={() => undefined}
        />
      </NextIntlClientProvider>,
    );
    expect(deleteBinHtml).toContain("Delete Bin STG-01-01-1-A permanently?");
    expect(deleteBinHtml).toContain("Delete permanently");
  });

  it("renders open SCR-07 freeze & unblock dialogs with 5 manual freeze reasons excluding short_pick_discrepancy (AC-10, AC-11)", () => {
    const freezeCodes = getAvailableFreezeReasonCodes();
    expect(freezeCodes).toHaveLength(5);
    expect(freezeCodes).not.toContain("short_pick_discrepancy");

    const unblockCodes = getAvailableUnblockReasonCodes();
    expect(unblockCodes).toHaveLength(4);

    expect(validateSoftFreezeClientInput("other", "   ")).toBe(
      "topology.validation.otherNoteRequired",
    );
    expect(validateSoftFreezeClientInput("other", "Beam repaired")).toBeNull();
    expect(validateSoftFreezeClientInput("damaged_rack_safety_hazard", "")).toBeNull();

    const freezeHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={enMessages} timeZone="Europe/Kyiv">
        <SoftFreezeDialog
          target={{ mode: "freeze", binId: "b-1", canonicalAddress: "STG-01-01-1-A" }}
          onClose={() => undefined}
          locale="en"
          warehouseId="wh-1"
          onSuccess={() => undefined}
        />
      </NextIntlClientProvider>,
    );
    expect(freezeHtml).toContain("Place Soft Freeze");
    expect(freezeHtml).toContain("STG-01-01-1-A");
    expect(freezeHtml).toContain("Damaged Rack / Safety Hazard");
    expect(freezeHtml).toContain("0 / 500");
    expect(freezeHtml).not.toContain("short_pick_discrepancy");

    const unblockHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={enMessages} timeZone="Europe/Kyiv">
        <SoftFreezeDialog
          target={{ mode: "unblock", binId: "b-1", canonicalAddress: "STG-01-01-1-A" }}
          onClose={() => undefined}
          locale="en"
          warehouseId="wh-1"
          onSuccess={() => undefined}
        />
      </NextIntlClientProvider>,
    );
    expect(unblockHtml).toContain("Lift Soft Freeze");
    expect(unblockHtml).toContain("Issue Resolved / Repaired");
  });
});
