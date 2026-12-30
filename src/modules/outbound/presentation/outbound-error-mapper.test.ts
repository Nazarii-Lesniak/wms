import { describe, expect, it } from "vitest";
import { mapOutboundActionError } from "./outbound-error-mapper";

describe("mapOutboundActionError", () => {
  const tOutbound = (key: string, values?: Record<string, string | number>) =>
    values ? `${key}:${JSON.stringify(values)}` : key;

  it("formats INSUFFICIENT_STOCK with structured counts and non-storage hint without leaking UUIDs", () => {
    const message = mapOutboundActionError(tOutbound, {
      errorCode: "INSUFFICIENT_STOCK",
      errorReason: "INSUFFICIENT_ELIGIBLE_STOCK",
      errorDetails: {
        requestedQuantity: 5,
        availableQuantity: 2,
        shortfall: 3,
        nonStorageAvailableQuantity: 4,
      },
    });

    expect(message).toContain(
      'errors.insufficientStock:{"requested":5,"available":2,"shortfall":3}',
    );
    expect(message).toContain('errors.insufficientStockNonStorageHint:{"count":4}');
  });

  it("maps order_cancelled reason and known error codes to localized keys", () => {
    expect(
      mapOutboundActionError(tOutbound, {
        errorCode: "CONFLICT",
        errorReason: "order_cancelled",
      }),
    ).toBe("errors.orderCancelled");

    expect(mapOutboundActionError(tOutbound, { errorCode: "CONFLICT" })).toBe("errors.CONFLICT");
    expect(mapOutboundActionError(tOutbound, { errorCode: "FORBIDDEN" })).toBe("errors.FORBIDDEN");
    expect(mapOutboundActionError(tOutbound, { errorCode: "UNKNOWN" })).toBe("errors.GENERIC");
  });
});
