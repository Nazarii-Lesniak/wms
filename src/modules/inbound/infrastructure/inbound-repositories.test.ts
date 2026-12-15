import { describe, expect, it } from "vitest";
import {
  AsnRepository,
  clampInboundCursorLimit,
  InboundQueryRepository,
  isDuplicateAsnNumberError,
  QuarantineDispositionRepository,
  ReceiptBatchRepository,
} from "./index";

describe("T5: inbound infrastructure repositories", () => {
  it("exports repository classes and cursor limit clamping (<= 100)", () => {
    expect(typeof AsnRepository).toBe("function");
    expect(typeof ReceiptBatchRepository).toBe("function");
    expect(typeof QuarantineDispositionRepository).toBe("function");
    expect(typeof InboundQueryRepository).toBe("function");

    expect(clampInboundCursorLimit(undefined)).toBe(50);
    expect(clampInboundCursorLimit(0)).toBe(1);
    expect(clampInboundCursorLimit(250)).toBe(100);
    expect(clampInboundCursorLimit(25)).toBe(25);
  });

  it("detects duplicate ASN number unique constraint violations (23505)", () => {
    expect(
      isDuplicateAsnNumberError({ code: "23505", constraint: "uq_asns_warehouse_asn_number" }),
    ).toBe(true);
    expect(isDuplicateAsnNumberError({ code: "22P02" })).toBe(false);
    expect(isDuplicateAsnNumberError(null)).toBe(false);
  });
});
