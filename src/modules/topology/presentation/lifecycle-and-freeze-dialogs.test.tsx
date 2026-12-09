import { readFileSync } from "node:fs";
import path from "node:path";
import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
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
  it("supports all 4 confirmation modes for SCR-06", () => {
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

    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={enMessages} timeZone="Europe/Kyiv">
        <TopologyConfirmDialog
          target={null}
          onClose={() => undefined}
          locale="en"
          warehouseId="wh-1"
          onSuccess={() => undefined}
        />
      </NextIntlClientProvider>,
    );
    expect(typeof html).toBe("string");
  });

  it("excludes short_pick_discrepancy from SCR-07 manual freeze options and enforces Other note (AC-10, AC-11)", () => {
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

    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={enMessages} timeZone="Europe/Kyiv">
        <SoftFreezeDialog
          target={null}
          onClose={() => undefined}
          locale="en"
          warehouseId="wh-1"
          onSuccess={() => undefined}
        />
      </NextIntlClientProvider>,
    );
    expect(typeof html).toBe("string");
  });
});
