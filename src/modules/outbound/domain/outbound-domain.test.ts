import { describe, expect, it } from "vitest";
import {
  assertAllParcelsScanned,
  assertOrderCanAllocate,
  assertOrderCanCancel,
  assertOrderCanEditOrDelete,
  assertOrderCanPack,
  assertOrderCanShip,
  assertOrderCanToggleVip,
  assertOrderCanVerifyByChecker,
  assertOrderHasActiveHold,
  OUTBOUND_CANCEL_REASON_CODES,
  OUTBOUND_HOLD_KINDS,
  OUTBOUND_ORDER_STATUSES,
  SHORT_SHIP_REASON_CODES,
  sortPickStopsBySnakeRoute,
  validateLabelDimensions,
  validateOutboundReasonCode,
  validateParcelPlan,
} from "./index";

describe("T2: outbound domain state machines and invariants", () => {
  it("enforces Outbound Order lifecycle transitions, VIP, hold, and cancel guards (AC-01, AC-02, AC-03, AC-12)", () => {
    expect(OUTBOUND_ORDER_STATUSES).toHaveLength(8);
    expect(OUTBOUND_HOLD_KINDS).toEqual([
      "checker_discrepancy",
      "soft_freeze",
      "batch_hold",
      "expired_batch",
    ]);

    expect(assertOrderCanEditOrDelete("new").ok).toBe(true);
    expect(assertOrderCanEditOrDelete("allocated").ok).toBe(false);
    expect(assertOrderCanEditOrDelete("shipped").ok).toBe(false);

    expect(assertOrderCanAllocate("new").ok).toBe(true);
    expect(assertOrderCanAllocate("allocated").ok).toBe(false);

    expect(assertOrderCanToggleVip("new", null).ok).toBe(true);
    expect(assertOrderCanToggleVip("allocated", null).ok).toBe(true);
    expect(assertOrderCanToggleVip("in_picking", null).ok).toBe(false);

    expect(assertOrderCanCancel("new", false).ok).toBe(true);
    expect(assertOrderCanCancel("allocated", false).ok).toBe(true);
    expect(assertOrderCanCancel("in_picking", false).ok).toBe(false);
    expect(assertOrderCanCancel("in_picking", true).ok).toBe(true);
    expect(assertOrderCanCancel("packed", true).ok).toBe(true);
    const shippedCancel = assertOrderCanCancel("shipped", true);
    expect(shippedCancel.ok).toBe(false);
    if (!shippedCancel.ok) {
      expect(shippedCancel.error.code).toBe("CONFLICT");
    }

    expect(assertOrderCanVerifyByChecker("picked", null).ok).toBe(true);
    expect(assertOrderCanVerifyByChecker("picked", "soft_freeze").ok).toBe(false);
    expect(assertOrderCanPack("checked", null).ok).toBe(true);
    expect(assertOrderCanPack("checked", "checker_discrepancy").ok).toBe(false);
    expect(assertOrderCanShip("packed", null).ok).toBe(true);
    expect(assertOrderCanShip("checked", null).ok).toBe(false);
    expect(assertOrderHasActiveHold("checked", "checker_discrepancy").ok).toBe(true);
    expect(assertOrderHasActiveHold("checked", null).ok).toBe(false);
  });

  it("validates per-flow outbound Reason Code catalogs and mandatory other explanations (AC-03, AC-05, AC-08)", () => {
    expect(SHORT_SHIP_REASON_CODES).toContain("stock_not_found");
    expect(OUTBOUND_CANCEL_REASON_CODES).toContain("customer_cancelled");

    expect(
      validateOutboundReasonCode({
        catalog: "short_ship",
        reasonCode: "stock_not_found",
        reasonExplanation: null,
      }).ok,
    ).toBe(true);

    const blankOther = validateOutboundReasonCode({
      catalog: "cancel",
      reasonCode: "other",
      reasonExplanation: "   ",
    });
    expect(blankOther.ok).toBe(false);
    if (!blankOther.ok) {
      expect(blankOther.error.code).toBe("VALIDATION_ERROR");
    }

    const validOther = validateOutboundReasonCode({
      catalog: "supervisor_resolution",
      reasonCode: "other",
      reasonExplanation: "  Customer approved split shipment  ",
    });
    expect(validOther.ok).toBe(true);
    if (validOther.ok) {
      expect(validOther.value.reasonExplanation).toBe("Customer approved split shipment");
    }
  });

  it("enforces 100% parcel unit completeness, millimeter label bounds, and complete parcel scan set (AC-10, AC-12)", () => {
    const validPlan = validateParcelPlan({
      verifiedRequirements: [
        { outboundOrderLineId: "line-1", skuId: "sku-1", batchId: "batch-1", quantity: 5 },
        { outboundOrderLineId: "line-2", skuId: "sku-2", batchId: null, quantity: 2 },
      ],
      parcels: [
        {
          items: [
            { outboundOrderLineId: "line-1", skuId: "sku-1", batchId: "batch-1", quantity: 3 },
          ],
        },
        {
          items: [
            { outboundOrderLineId: "line-1", skuId: "sku-1", batchId: "batch-1", quantity: 2 },
            { outboundOrderLineId: "line-2", skuId: "sku-2", batchId: null, quantity: 2 },
          ],
        },
      ],
    });
    expect(validPlan.ok).toBe(true);

    const unassignedPlan = validateParcelPlan({
      verifiedRequirements: [
        { outboundOrderLineId: "line-1", skuId: "sku-1", batchId: "batch-1", quantity: 5 },
      ],
      parcels: [
        {
          items: [
            { outboundOrderLineId: "line-1", skuId: "sku-1", batchId: "batch-1", quantity: 4 },
          ],
        },
      ],
    });
    expect(unassignedPlan.ok).toBe(false);

    expect(validateLabelDimensions({ widthMm: 58, heightMm: 40 }).ok).toBe(true);
    expect(validateLabelDimensions({ widthMm: 29, heightMm: 40 }).ok).toBe(false);
    expect(validateLabelDimensions({ widthMm: 58, heightMm: 298 }).ok).toBe(false);

    expect(
      assertAllParcelsScanned({
        expectedParcelBarcodes: ["PKG-1", "PKG-2"],
        scannedParcelBarcodes: ["PKG-2", "PKG-1"],
      }).ok,
    ).toBe(true);
    expect(
      assertAllParcelsScanned({
        expectedParcelBarcodes: ["PKG-1", "PKG-2"],
        scannedParcelBarcodes: ["PKG-1"],
      }).ok,
    ).toBe(false);
    expect(
      assertAllParcelsScanned({
        expectedParcelBarcodes: ["PKG-1", "PKG-2"],
        scannedParcelBarcodes: ["PKG-1", "PKG-FOREIGN"],
      }).ok,
    ).toBe(false);
  });

  it("sorts advisory pick stops by pickSequence ascending then canonicalAddress (AC-04)", () => {
    const sorted = sortPickStopsBySnakeRoute([
      { id: "3", pickSequence: 20, canonicalAddress: "A-02-01-1-A", skuCode: "SKU-2" },
      { id: "1", pickSequence: 10, canonicalAddress: "A-01-01-1-B", skuCode: "SKU-1" },
      { id: "2", pickSequence: 10, canonicalAddress: "A-01-01-1-A", skuCode: "SKU-1" },
      { id: "4", pickSequence: null, canonicalAddress: "B-01-01-1-A", skuCode: "SKU-3" },
    ]);
    expect(sorted.map((item) => item.id)).toEqual(["2", "1", "3", "4"]);
  });
});
