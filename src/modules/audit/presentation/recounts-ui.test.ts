import { describe, expect, it } from "vitest";
import {
  computeBaseUomConversionPreview,
  parseBlindScanCode,
  removeDraftUnmatchedFinding,
  validateBlindCountLineInput,
  validateBlindCountSubmit,
  verifyAssignedBinScan,
} from "./blind-count-terminal-client";
import { resolveCampaignBinFreezeHolds } from "./campaign-detail-client";
import { canClaimRecountForRole, canReclaimRecountForRole } from "./recount-queue-client";

describe("recounts-ui (T16)", () => {
  it("gates claim (inventory_auditor) and reclaim (warehouse_manager) roles", () => {
    expect(canClaimRecountForRole("inventory_auditor")).toBe(true);
    expect(canClaimRecountForRole("picker")).toBe(false);
    expect(canReclaimRecountForRole("warehouse_manager")).toBe(true);
    expect(canReclaimRecountForRole("inventory_auditor")).toBe(false);
  });

  it("parses structured QR labels vs plain SKU barcodes (Q3)", () => {
    expect(parseBlindScanCode("WMS|SKU-100|BATCH-2026")).toEqual({
      kind: "structured_qr",
      skuCode: "SKU-100",
      batchCode: "BATCH-2026",
    });
    expect(parseBlindScanCode("SKU-100")).toEqual({
      kind: "plain_sku",
      skuCode: "SKU-100",
      batchCode: null,
    });
  });

  it("enforces integer quantity >= 1 and batch presence on batch-tracked SKUs", () => {
    expect(
      validateBlindCountLineInput({
        quantity: 0,
        trackBatches: false,
        batchId: null,
      }).ok,
    ).toBe(false);

    expect(
      validateBlindCountLineInput({
        quantity: 1.5,
        trackBatches: false,
        batchId: null,
      }).ok,
    ).toBe(false);

    expect(
      validateBlindCountLineInput({
        quantity: 2,
        trackBatches: true,
        batchId: null,
      }).ok,
    ).toBe(false);

    expect(
      validateBlindCountLineInput({
        quantity: 3,
        trackBatches: true,
        batchId: "batch-1",
      }).ok,
    ).toBe(true);
  });

  it("requires unconditional empty-Bin confirmation when zero lines and zero findings are submitted", () => {
    expect(
      validateBlindCountSubmit({
        confirmedEmptyBin: false,
        countedLines: [],
        unmatchedFindings: [],
      }).ok,
    ).toBe(false);

    expect(
      validateBlindCountSubmit({
        confirmedEmptyBin: true,
        countedLines: [],
        unmatchedFindings: [],
      }).ok,
    ).toBe(true);
  });

  it("verifies assigned-Bin barcode scans case-insensitively and computes packaging-to-Base-UoM preview (F-08)", () => {
    expect(verifyAssignedBinScan("stg-a-01-1-a", "STG-A-01-1-A")).toBe(true);
    expect(verifyAssignedBinScan("STG-B-02-1-A", "STG-A-01-1-A")).toBe(false);
    expect(computeBaseUomConversionPreview(3, 12)).toBe(36);
    expect(computeBaseUomConversionPreview(0, 12)).toBeNull();
    expect(computeBaseUomConversionPreview(1.5, 12)).toBeNull();
  });

  it("returns real active bin freeze holds (including manual holds) without synthesizing fake holds (F-13)", () => {
    const manualHold = {
      id: "hold-manual-1",
      holdOrigin: "manual",
      reasonCode: "physical_damage_spill",
      isActive: true,
    };
    const cycleCountHold = {
      id: "hold-cc-1",
      holdOrigin: "cycle_count",
      reasonCode: "inventory_discrepancy_cycle_count",
      isActive: true,
    };
    expect(
      resolveCampaignBinFreezeHolds({ "bin-1": [cycleCountHold, manualHold] }, "bin-1"),
    ).toEqual([cycleCountHold, manualHold]);
    expect(resolveCampaignBinFreezeHolds({}, "bin-2")).toEqual([]);
  });

  it("removes a logged draft unmatched finding by index without mutating remaining entries (F-19)", () => {
    const first = {
      findingKind: "inactive_or_unlisted_sku" as const,
      scannedSkuCode: "UNLISTED-E2E-01",
      scannedBatchCode: null,
      quantity: 2,
      note: "Extra box",
    };
    const second = {
      findingKind: "unknown_batch" as const,
      scannedSkuCode: "SKU-200",
      scannedBatchCode: "BATCH-99",
      quantity: 1,
      note: null,
    };

    expect(removeDraftUnmatchedFinding([first, second], 0)).toEqual([second]);
    expect(removeDraftUnmatchedFinding([first, second], 1)).toEqual([first]);
  });
});
