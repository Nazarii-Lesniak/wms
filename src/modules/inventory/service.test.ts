import { describe, expect, it } from "vitest";
import { register } from "@/instrumentation";
import * as inventoryFacade from "./index";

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
});
