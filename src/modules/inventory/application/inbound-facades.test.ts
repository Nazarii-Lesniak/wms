import { describe, expect, it } from "vitest";
import { RATE_LIMIT_POLICIES } from "@/modules/auth";
import {
  convertQualityStatusInTx,
  hasNonEmptyVirtualCartInTx,
  returnToSupplierInTx,
  setStagedPutawayGuardProvider,
  writeOffToLostAndFoundInTx,
} from "@/modules/inventory";

describe("T4: cross-module facade extensions (AC-08, AC-14)", () => {
  it("registers inbound_tasks_write rate-limit scope at <= 60 attempts per 60s", () => {
    expect(RATE_LIMIT_POLICIES.inbound_tasks_write).toEqual({
      scope: "inbound_tasks_write",
      maxAttempts: 60,
      windowSeconds: 60,
    });
  });

  it("exports quality conversion, quarantine return/write-off, virtual cart check, and StagedPutawayGuardPort", () => {
    expect(typeof convertQualityStatusInTx).toBe("function");
    expect(typeof returnToSupplierInTx).toBe("function");
    expect(typeof writeOffToLostAndFoundInTx).toBe("function");
    expect(typeof hasNonEmptyVirtualCartInTx).toBe("function");
    expect(typeof setStagedPutawayGuardProvider).toBe("function");
  });
});
