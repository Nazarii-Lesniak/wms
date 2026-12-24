import { describe, expect, it, vi } from "vitest";
import { setBalanceViewLogger as setInboundBalanceViewLogger } from "@/modules/inbound";
import { setBalanceViewLogger as setInventoryBalanceViewLogger } from "@/modules/inventory";
import { setBalanceViewLogger as setOutboundBalanceViewLogger } from "@/modules/outbound";

describe("prior-view-wiring (T11)", () => {
  it("exposes setBalanceViewLogger hooks on inventory, inbound, and outbound services", () => {
    const logger = vi.fn().mockResolvedValue(undefined);
    expect(() => {
      setInventoryBalanceViewLogger(logger);
      setInboundBalanceViewLogger(logger);
      setOutboundBalanceViewLogger(logger);
    }).not.toThrow();
    expect(typeof setInventoryBalanceViewLogger).toBe("function");
    expect(typeof setInboundBalanceViewLogger).toBe("function");
    expect(typeof setOutboundBalanceViewLogger).toBe("function");
  });
});
