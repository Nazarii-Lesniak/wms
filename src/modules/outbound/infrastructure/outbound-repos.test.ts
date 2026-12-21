import { describe, expect, it } from "vitest";
import {
  clampOutboundCursorLimit,
  OutboundAllocationRepository,
  OutboundDiscrepancyRepository,
  OutboundOrderRepository,
  OutboundParcelRepository,
  OutboundQueryRepository,
} from "./index";

describe("T5: outbound Drizzle repositories", () => {
  it("clamps cursor limits and exposes all 5 outbound repositories", () => {
    expect(clampOutboundCursorLimit(undefined)).toBe(50);
    expect(clampOutboundCursorLimit(0)).toBe(1);
    expect(clampOutboundCursorLimit(500)).toBe(100);
    expect(clampOutboundCursorLimit(25)).toBe(25);

    const orderRepo = new OutboundOrderRepository();
    const allocationRepo = new OutboundAllocationRepository();
    const parcelRepo = new OutboundParcelRepository();
    const discrepancyRepo = new OutboundDiscrepancyRepository();
    const queryRepo = new OutboundQueryRepository();

    expect(typeof orderRepo.transitionPackedToShippedSingleWinnerInTx).toBe("function");
    expect(typeof allocationRepo.listActiveStorageAllocationsOldestFirstInTxForUpdate).toBe(
      "function",
    );
    expect(typeof parcelRepo.insertParcelsBatchInTx).toBe("function");
    expect(typeof discrepancyRepo.insertDiscrepancyInTx).toBe("function");
    expect(typeof queryRepo.listOutboundOrders).toBe("function");
    expect(typeof queryRepo.getOutboundOrderDetail).toBe("function");
  });
});
