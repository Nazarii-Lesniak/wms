import { describe, expect, it } from "vitest";
import {
  inspectOutboundZoneTypeLastBinGuardInTx,
  outboundTaskLifecycleProvider,
  relocateOutboundAllocatedStockInTx,
} from "./cross-module-adapters";

describe("T10: outbound AC-16 cross-module adapters", () => {
  it("short-circuits relocation for non-good or zero-quantity moves without touching DB", async () => {
    const defectResult = await relocateOutboundAllocatedStockInTx(null, {
      warehouseId: "0194f0b0-0000-7000-8000-000000000001",
      sourceBinId: "0194f0b0-0000-7000-8000-000000000002",
      destinationBinId: "0194f0b0-0000-7000-8000-000000000003",
      skuId: "0194f0b0-0000-7000-8000-000000000004",
      batchId: null,
      qualityStatus: "defect",
      relocatedQuantity: 5,
      actorUserId: "0194f0b0-0000-7000-8000-000000000005",
    });
    expect(defectResult.ok).toBe(true);

    const zeroResult = await relocateOutboundAllocatedStockInTx(null, {
      warehouseId: "0194f0b0-0000-7000-8000-000000000001",
      sourceBinId: "0194f0b0-0000-7000-8000-000000000002",
      destinationBinId: "0194f0b0-0000-7000-8000-000000000003",
      skuId: "0194f0b0-0000-7000-8000-000000000004",
      batchId: null,
      qualityStatus: "good",
      relocatedQuantity: 0,
      actorUserId: "0194f0b0-0000-7000-8000-000000000005",
    });
    expect(zeroResult.ok).toBe(true);
  });

  it("allows last-bin guard when remaining active unfrozen bins > 0 or zone is storage", async () => {
    const nonLast = await inspectOutboundZoneTypeLastBinGuardInTx(
      null,
      "0194f0b0-0000-7000-8000-000000000001",
      "packing",
      2,
    );
    expect(nonLast.blocked).toBe(false);

    const storageZone = await inspectOutboundZoneTypeLastBinGuardInTx(
      null,
      "0194f0b0-0000-7000-8000-000000000001",
      "storage",
      0,
    );
    expect(storageZone.blocked).toBe(false);
    expect(typeof outboundTaskLifecycleProvider.onCartPutbackReassignedInTx).toBe("function");
  });
});
