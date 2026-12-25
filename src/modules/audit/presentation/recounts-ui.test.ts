import { describe, expect, it } from "vitest";
import {
  parseBlindScanCode,
  validateBlindCountLineInput,
  validateBlindCountSubmit,
} from "./blind-count-terminal-client";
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
});
