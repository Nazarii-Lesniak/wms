import { describe, expect, it } from "vitest";
import { register } from "@/instrumentation";
import { createAppError } from "@/shared/errors";
import * as inventoryFacade from "./index";
import { createInventoryFreezeRedirectProvider } from "./service";

describe("T9: inventory dual-tier facade, IoC adapters, and cold-start instrumentation", () => {
  it("exposes external UI operations, trusted *InTx primitives, and IoC registration on index.ts", () => {
    expect(typeof inventoryFacade.listStockQuants).toBe("function");
    expect(typeof inventoryFacade.listStockLedgerEntries).toBe("function");
    expect(typeof inventoryFacade.listPutawayRules).toBe("function");
    expect(typeof inventoryFacade.createPutawayRule).toBe("function");
    expect(typeof inventoryFacade.updatePutawayRule).toBe("function");
    expect(typeof inventoryFacade.deletePutawayRule).toBe("function");
    expect(typeof inventoryFacade.createLostAndFoundAdjustment).toBe("function");
    expect(typeof inventoryFacade.createManualStockMove).toBe("function");
    expect(typeof inventoryFacade.previewFefoFifoAllocation).toBe("function");
    expect(typeof inventoryFacade.allocateStockFefoFifo).toBe("function");
    expect(typeof inventoryFacade.releaseStockAllocation).toBe("function");
    expect(typeof inventoryFacade.suggestAndCommitPutaway).toBe("function");
    expect(typeof inventoryFacade.releaseExpectedCommitment).toBe("function");
    expect(typeof inventoryFacade.postVirtualLocationTransfer).toBe("function");

    expect(typeof inventoryFacade.allocateStockFefoFifoInTx).toBe("function");
    expect(typeof inventoryFacade.releaseStockAllocationInTx).toBe("function");
    expect(typeof inventoryFacade.suggestAndCommitPutawayInTx).toBe("function");
    expect(typeof inventoryFacade.releaseExpectedCommitmentInTx).toBe("function");
    expect(typeof inventoryFacade.redirectExpectedOnSoftFreezeInTx).toBe("function");
    expect(typeof inventoryFacade.postVirtualLocationTransferInTx).toBe("function");

    expect(typeof inventoryFacade.registerInventoryCrossModuleProviders).toBe("function");
    expect(typeof inventoryFacade.setReservationRelocationProvider).toBe("function");
  });

  it("registers live cross-module IoC providers on cold start via instrumentation.ts", async () => {
    await expect(register()).resolves.toBeUndefined();
  });

  it("rejects malformed UUIDs with hide-existence NOT_FOUND before DB access", async () => {
    const result = await inventoryFacade.listStockQuants("not-a-uuid", "bad-wh", { limit: 50 });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe("NOT_FOUND");
    }
  });

  it("rejects malformed nested entity UUIDs with VALIDATION_ERROR before DB access", async () => {
    const validActor = "01940000-0000-7000-8000-000000000001";
    const validWarehouse = "01940000-0000-7000-8000-000000000002";

    const moveRes = await inventoryFacade.createManualStockMove(validActor, validWarehouse, {
      sourceBinId: "bad-source-bin",
      destinationBinId: validWarehouse,
      skuId: validWarehouse,
      batchId: null,
      qualityStatus: "good",
      quantity: 1,
    });
    expect(moveRes.ok).toBe(false);
    if (!moveRes.ok) {
      expect(moveRes.error.code).toBe("VALIDATION_ERROR");
      expect(moveRes.error.details?.field).toBe("sourceBinId");
    }

    const previewRes = await inventoryFacade.previewFefoFifoAllocation(validActor, validWarehouse, {
      skuId: "not-a-uuid",
      quantity: 1,
      mode: "all_or_nothing",
    });
    expect(previewRes.ok).toBe(false);
    if (!previewRes.ok) {
      expect(previewRes.error.code).toBe("VALIDATION_ERROR");
      expect(previewRes.error.details?.field).toBe("skuId");
    }

    const releaseRes = await inventoryFacade.releaseStockAllocation(validActor, validWarehouse, {
      slices: [
        {
          binId: "bad-bin",
          skuId: validWarehouse,
          batchId: null,
          qualityStatus: "good",
          quantity: 1,
        },
      ],
    });
    expect(releaseRes.ok).toBe(false);
    if (!releaseRes.ok) {
      expect(releaseRes.error.code).toBe("VALIDATION_ERROR");
    }
  });

  it("throws from createInventoryFreezeRedirectProvider when redirectExpectedOnSoftFreezeInTx fails", async () => {
    const provider = createInventoryFreezeRedirectProvider({
      lockWarehouseForUpdate: async () => {
        throw createAppError("VALIDATION_ERROR", "Expected balance exceeds INT4.");
      },
    } as never);
    await expect(
      provider.redirectExpectedOnSoftFreezeInTx(
        {},
        "01940000-0000-7000-8000-000000000001",
        "01940000-0000-7000-8000-000000000002",
        "01940000-0000-7000-8000-000000000003",
      ),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
  });
});
