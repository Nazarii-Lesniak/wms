import { describe, expect, it } from "vitest";
import { selectFefoFifoSlices } from "./fefo-fifo-selector";

describe("selectFefoFifoSlices non-storage hint", () => {
  it("reports nonStorageAvailableQuantity when eligible good stock sits in receiving instead of storage", () => {
    const result = selectFefoFifoSlices({
      skuId: "01960000-0000-7000-8000-000000000001",
      requestedQuantity: 5,
      mode: "all_or_nothing",
      skuRequiresExpiry: false,
      warehouseLocalToday: "2026-12-30",
      candidates: [
        {
          binId: "01960000-0000-7000-8000-000000000010",
          canonicalAddress: "REC-01-01-1-A",
          zoneType: "receiving",
          isBinActive: true,
          isBinFrozen: false,
          pickSequence: 1,
          skuId: "01960000-0000-7000-8000-000000000001",
          batchId: null,
          batchExpiryDate: null,
          isBatchHeld: false,
          qualityStatus: "good",
          quantityOnHand: 5,
          quantityAllocated: 0,
          earliestReceiptAt: new Date("2026-12-30T08:00:00Z"),
        },
      ],
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe("INSUFFICIENT_STOCK");
      const details = result.error.details as Record<string, unknown>;
      expect(details.requestedQuantity).toBe(5);
      expect(details.availableQuantity).toBe(0);
      expect(details.shortfall).toBe(5);
      expect(details.nonStorageAvailableQuantity).toBe(5);
    }
  });

  it("excludes expired and batch-held receiving lots from nonStorageAvailableQuantity", () => {
    const result = selectFefoFifoSlices({
      skuId: "01960000-0000-7000-8000-000000000001",
      requestedQuantity: 5,
      mode: "all_or_nothing",
      skuRequiresExpiry: true,
      warehouseLocalToday: "2026-12-30",
      candidates: [
        {
          binId: "01960000-0000-7000-8000-000000000010",
          canonicalAddress: "REC-01-01-1-A",
          zoneType: "receiving",
          isBinActive: true,
          isBinFrozen: false,
          pickSequence: 1,
          skuId: "01960000-0000-7000-8000-000000000001",
          batchId: "01960000-0000-7000-8000-000000000021",
          batchExpiryDate: "2026-12-29",
          isBatchHeld: false,
          qualityStatus: "good",
          quantityOnHand: 3,
          quantityAllocated: 0,
          earliestReceiptAt: new Date("2026-12-30T08:00:00Z"),
        },
        {
          binId: "01960000-0000-7000-8000-000000000011",
          canonicalAddress: "REC-01-01-1-B",
          zoneType: "receiving",
          isBinActive: true,
          isBinFrozen: false,
          pickSequence: 2,
          skuId: "01960000-0000-7000-8000-000000000001",
          batchId: "01960000-0000-7000-8000-000000000022",
          batchExpiryDate: "2027-06-01",
          isBatchHeld: true,
          qualityStatus: "good",
          quantityOnHand: 4,
          quantityAllocated: 0,
          earliestReceiptAt: new Date("2026-12-30T08:00:00Z"),
        },
      ],
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      const details = result.error.details as Record<string, unknown>;
      expect(details.nonStorageAvailableQuantity).toBeUndefined();
    }
  });
});
