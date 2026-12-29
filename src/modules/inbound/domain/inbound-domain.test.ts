import { describe, expect, it } from "vitest";
import {
  assertAsnTransition,
  canCancelAsn,
  canDeleteAsn,
  canEditAsn,
  evaluateBatchForReceiving,
  evaluateFinishReceiving,
  validateAsnLinesInput,
  validateReasonCodeSelection,
} from "./index";

describe("T2: inbound domain state machine & invariants", () => {
  it("enforces ASN lifecycle transitions (AC-01, AC-02)", () => {
    expect(canEditAsn("draft")).toBe(true);
    expect(canEditAsn("expected")).toBe(false);
    expect(canDeleteAsn("draft")).toBe(true);
    expect(canDeleteAsn("expected")).toBe(false);
    expect(canCancelAsn("expected")).toBe(true);
    expect(canCancelAsn("in_receiving")).toBe(false);

    expect(assertAsnTransition("draft", "expected").ok).toBe(true);
    expect(assertAsnTransition("expected", "cancelled").ok).toBe(true);
    expect(assertAsnTransition("expected", "in_receiving").ok).toBe(true);
    expect(assertAsnTransition("in_receiving", "received").ok).toBe(true);
    expect(assertAsnTransition("in_receiving", "discrepancy").ok).toBe(true);
    expect(assertAsnTransition("discrepancy", "closed").ok).toBe(true);

    const invalid = assertAsnTransition("received", "cancelled");
    expect(invalid.ok).toBe(false);
  });

  it("validates ASN lines: non-empty, unique SKUs, positive integer Base UoM (AC-02)", () => {
    expect(validateAsnLinesInput([]).ok).toBe(false);
    expect(
      validateAsnLinesInput([
        { skuId: "sku-1", expectedQuantity: 10 },
        { skuId: "sku-1", expectedQuantity: 5 },
      ]).ok,
    ).toBe(false);
    expect(validateAsnLinesInput([{ skuId: "sku-1", expectedQuantity: 0 }]).ok).toBe(false);
    expect(validateAsnLinesInput([{ skuId: "sku-1", expectedQuantity: 2.5 }]).ok).toBe(false);
    expect(
      validateAsnLinesInput([
        { skuId: "sku-1", expectedQuantity: 12 },
        { skuId: "sku-2", expectedQuantity: 4 },
      ]).ok,
    ).toBe(true);
  });

  it("validates Batch/expiry rules in UTC and auto-quarantines expired/held lots (AC-03, AC-05, AC-08)", () => {
    const now = new Date("2026-12-15T22:30:00Z"); // 2026-12-15 in UTC (2026-12-16 00:30 in Europe/Kyiv)

    // Untracked SKU rejects batch/expiry inputs
    const untrackedWithBatch = evaluateBatchForReceiving({
      isBatchTracked: false,
      isExpiryTracked: false,
      batchCode: "LOT-1",
      expiryDate: null,
      requestedQualityStatus: "good",
      now,
      existingBatch: null,
    });
    expect(untrackedWithBatch.ok).toBe(false);

    // Batch-tracked SKU missing batchCode is rejected
    const missingBatch = evaluateBatchForReceiving({
      isBatchTracked: true,
      isExpiryTracked: false,
      batchCode: "   ",
      expiryDate: null,
      requestedQualityStatus: "good",
      now,
      existingBatch: null,
    });
    expect(missingBatch.ok).toBe(false);

    // Existing batch with conflicting expiry date is rejected
    const conflictingExpiry = evaluateBatchForReceiving({
      isBatchTracked: true,
      isExpiryTracked: true,
      batchCode: "LOT-1",
      expiryDate: "2027-01-10",
      requestedQualityStatus: "good",
      now,
      existingBatch: { expiryDate: "2027-02-01", isHeld: false },
    });
    expect(conflictingExpiry.ok).toBe(false);

    // Same UTC date (2026-12-15) stays good even though Kyiv local time is already 2026-12-16
    const validUtcToday = evaluateBatchForReceiving({
      isBatchTracked: true,
      isExpiryTracked: true,
      batchCode: "LOT-TODAY",
      expiryDate: "2026-12-15",
      requestedQualityStatus: "good",
      now,
      existingBatch: null,
    });
    expect(validUtcToday.ok).toBe(true);
    if (validUtcToday.ok) {
      expect(validUtcToday.value.effectiveQualityStatus).toBe("good");
      expect(validUtcToday.value.autoQuarantinedReason).toBeNull();
    }

    // Expired on 2026-12-14 in UTC auto-quarantines
    const expiredUtc = evaluateBatchForReceiving({
      isBatchTracked: true,
      isExpiryTracked: true,
      batchCode: "LOT-EXP",
      expiryDate: "2026-12-14",
      requestedQualityStatus: "good",
      now,
      existingBatch: null,
    });
    expect(expiredUtc.ok).toBe(true);
    if (expiredUtc.ok) {
      expect(expiredUtc.value.effectiveQualityStatus).toBe("quarantine");
      expect(expiredUtc.value.autoQuarantinedReason).toBe("expired_batch");
    }

    // Held batch auto-quarantines
    const heldBatch = evaluateBatchForReceiving({
      isBatchTracked: true,
      isExpiryTracked: true,
      batchCode: "LOT-HOLD",
      expiryDate: "2027-06-01",
      requestedQualityStatus: "good",
      now,
      existingBatch: { expiryDate: "2027-06-01", isHeld: true },
    });
    expect(heldBatch.ok).toBe(true);
    if (heldBatch.ok) {
      expect(heldBatch.value.effectiveQualityStatus).toBe("quarantine");
      expect(heldBatch.value.autoQuarantinedReason).toBe("batch_hold");
    }

    // Batch-tracked without requiresExpiry accepts optional expiryDate
    const optionalExpiry = evaluateBatchForReceiving({
      isBatchTracked: true,
      isExpiryTracked: false,
      batchCode: "LOT-OPT",
      expiryDate: "2027-06-01",
      requestedQualityStatus: "good",
      now,
      existingBatch: null,
    });
    expect(optionalExpiry.ok).toBe(true);

    // Invalid calendar date (2026-02-31) is rejected
    expect(
      evaluateBatchForReceiving({
        isBatchTracked: true,
        isExpiryTracked: true,
        batchCode: "LOT-BADDATE",
        expiryDate: "2026-02-31",
        requestedQualityStatus: "good",
        now,
        existingBatch: null,
      }).ok,
    ).toBe(false);

    // Missing expiryDate on expiry-tracked SKU and null-to-dated existing batch conflict are rejected
    expect(
      evaluateBatchForReceiving({
        isBatchTracked: true,
        isExpiryTracked: true,
        batchCode: "LOT-NOEXP",
        expiryDate: null,
        requestedQualityStatus: "good",
        now,
        existingBatch: null,
      }).ok,
    ).toBe(false);
    expect(
      evaluateBatchForReceiving({
        isBatchTracked: true,
        isExpiryTracked: false,
        batchCode: "LOT-MISMATCH",
        expiryDate: "2027-06-01",
        requestedQualityStatus: "good",
        now,
        existingBatch: { expiryDate: null, isHeld: false },
      }).ok,
    ).toBe(false);
  });

  it("enforces reason codes and trimmed explanation for 'other' across receipt, discrepancy, and quarantine (AC-05, AC-08)", () => {
    expect(
      validateReasonCodeSelection({
        allowedCodes: ["damaged_in_transit", "other"],
        reasonCode: "unknown_code",
        reasonExplanation: null,
        field: "reasonCode",
      }).ok,
    ).toBe(false);
    expect(
      validateReasonCodeSelection({
        allowedCodes: ["damaged_in_transit", "other"],
        reasonCode: "other",
        reasonExplanation: "   ",
        field: "reasonExplanation",
      }).ok,
    ).toBe(false);

    expect(
      validateReasonCodeSelection({
        allowedCodes: ["damaged_in_transit", "other"],
        reasonCode: "other",
        reasonExplanation: "Crushed outer carton",
        field: "reasonExplanation",
      }).ok,
    ).toBe(true);
  });

  it("counts good + defect + quarantine against expected quantity when finishing receiving (AC-04)", () => {
    const exactGood = evaluateFinishReceiving({
      lines: [{ expectedQuantity: 10, goodQuantity: 10, defectQuantity: 0, quarantineQuantity: 0 }],
    });
    expect(exactGood.nextStatus).toBe("received");
    expect(exactGood.requiresDiscrepancyReason).toBe(false);

    // 8 good + 2 defect = 10 total received vs 10 expected: no shortage/surplus (no reason code required),
    // but quality exception still routes to discrepancy for supervisor review (AC-04 / AC-08).
    const exactWithDefect = evaluateFinishReceiving({
      lines: [{ expectedQuantity: 10, goodQuantity: 8, defectQuantity: 2, quarantineQuantity: 0 }],
    });
    expect(exactWithDefect.totalShortage).toBe(0);
    expect(exactWithDefect.totalSurplus).toBe(0);
    expect(exactWithDefect.hasQualityException).toBe(true);
    expect(exactWithDefect.nextStatus).toBe("discrepancy");
    expect(exactWithDefect.requiresDiscrepancyReason).toBe(false);

    const surplus = evaluateFinishReceiving({
      lines: [{ expectedQuantity: 10, goodQuantity: 12, defectQuantity: 0, quarantineQuantity: 0 }],
    });
    expect(surplus.totalSurplus).toBe(2);
    expect(surplus.nextStatus).toBe("discrepancy");
    expect(surplus.requiresDiscrepancyReason).toBe(true);

    const shortage = evaluateFinishReceiving({
      lines: [{ expectedQuantity: 10, goodQuantity: 7, defectQuantity: 0, quarantineQuantity: 0 }],
    });
    expect(shortage.totalShortage).toBe(3);
    expect(shortage.nextStatus).toBe("discrepancy");
    expect(shortage.requiresDiscrepancyReason).toBe(true);
  });
});
