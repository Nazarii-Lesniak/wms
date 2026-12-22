import { describe, expect, it } from "vitest";
import { clampOutboundCursorLimit, OutboundQueryRepository } from "./index";

describe("T5: outbound Drizzle repositories", () => {
  it("clamps cursor limits across invalid, negative, zero, and oversized inputs", () => {
    expect(clampOutboundCursorLimit(undefined)).toBe(50);
    expect(clampOutboundCursorLimit(Number.NaN)).toBe(50);
    expect(clampOutboundCursorLimit(Number.POSITIVE_INFINITY)).toBe(50);
    expect(clampOutboundCursorLimit(-5)).toBe(1);
    expect(clampOutboundCursorLimit(0)).toBe(1);
    expect(clampOutboundCursorLimit(500)).toBe(100);
    expect(clampOutboundCursorLimit(25.9)).toBe(25);
  });

  it("rejects non-UUID warehouseId or orderId cleanly in getOutboundOrderDetail without hitting DB", async () => {
    const queryRepo = new OutboundQueryRepository();
    await expect(
      queryRepo.getOutboundOrderDetail("not-a-uuid", "also-not-uuid"),
    ).resolves.toBeNull();
    await expect(
      queryRepo.getOutboundOrderDetail("0194f0b0-0000-7000-8000-000000000001", "bad-id"),
    ).resolves.toBeNull();
  });
});
