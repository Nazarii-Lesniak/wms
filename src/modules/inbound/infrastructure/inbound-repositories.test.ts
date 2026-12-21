import { describe, expect, it } from "vitest";
import {
  clampInboundCursorLimit,
  isDuplicateAsnNumberError,
} from "./index";

describe("T5: inbound infrastructure repositories", () => {
  it("clamps cursor limits into [1, 100] with default 50", () => {
    expect(clampInboundCursorLimit(undefined)).toBe(50);
    expect(clampInboundCursorLimit(Number.NaN)).toBe(50);
    expect(clampInboundCursorLimit(0)).toBe(1);
    expect(clampInboundCursorLimit(-10)).toBe(1);
    expect(clampInboundCursorLimit(250)).toBe(100);
    expect(clampInboundCursorLimit(25.9)).toBe(25);
  });

  it("detects duplicate ASN number unique constraint violations directly and via DrizzleQueryError.cause (23505)", () => {
    expect(
      isDuplicateAsnNumberError({ code: "23505", constraint: "uq_asns_warehouse_asn_number" }),
    ).toBe(true);
    expect(
      isDuplicateAsnNumberError(
        Object.assign(new Error("Failed query"), {
          cause: { code: "23505", constraint: "uq_asns_warehouse_asn_number" },
        }),
      ),
    ).toBe(true);
    expect(
      isDuplicateAsnNumberError({
        cause: { code: "23505", constraint: "uq_other_constraint" },
      }),
    ).toBe(false);
    expect(isDuplicateAsnNumberError({ code: "22P02" })).toBe(false);
    expect(isDuplicateAsnNumberError(null)).toBe(false);
  });
});
