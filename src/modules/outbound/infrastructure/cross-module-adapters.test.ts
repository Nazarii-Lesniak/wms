import { describe, expect, it } from "vitest";
import {
  hasOutboundReferencesForBatchInTx,
  hasOutboundReferencesForPackagingInTx,
  hasOutboundReferencesForPartnerInTx,
  hasOutboundReferencesForSkuInTx,
  inspectOutboundBinOccupancyInTx,
  inspectOutboundZoneTypeLastBinGuardInTx,
  outboundTaskLifecycleProvider,
  relocateOutboundAllocatedStockInTx,
} from "./cross-module-adapters";

describe("T10: outbound AC-16 cross-module adapters", () => {
  it("exports all AC-16 adapter functions and OutboundTaskLifecyclePort", () => {
    expect(typeof relocateOutboundAllocatedStockInTx).toBe("function");
    expect(typeof inspectOutboundBinOccupancyInTx).toBe("function");
    expect(typeof inspectOutboundZoneTypeLastBinGuardInTx).toBe("function");
    expect(typeof hasOutboundReferencesForSkuInTx).toBe("function");
    expect(typeof hasOutboundReferencesForPackagingInTx).toBe("function");
    expect(typeof hasOutboundReferencesForBatchInTx).toBe("function");
    expect(typeof hasOutboundReferencesForPartnerInTx).toBe("function");
    expect(typeof outboundTaskLifecycleProvider.onPickTaskClaimedInTx).toBe("function");
    expect(typeof outboundTaskLifecycleProvider.onPickTaskReclaimedEmptyInTx).toBe("function");
    expect(typeof outboundTaskLifecycleProvider.onPickTaskReclaimedWithCartInTx).toBe("function");
    expect(typeof outboundTaskLifecycleProvider.onPutbackCompletedInTx).toBe("function");
  });
});
