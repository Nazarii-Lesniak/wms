export interface OutboundActionErrorDetails {
  readonly requestedQuantity?: number;
  readonly availableQuantity?: number;
  readonly shortfall?: number;
  readonly nonStorageAvailableQuantity?: number;
}

export interface OutboundActionFailureInput {
  readonly errorCode?: string;
  readonly errorReason?: string;
  readonly errorDetails?: OutboundActionErrorDetails;
}

export type OutboundErrorTranslator = (
  key: string,
  values?: Record<string, string | number>,
) => string;

const KNOWN_OUTBOUND_ERROR_CODES = new Set([
  "FORBIDDEN",
  "UNAUTHORIZED",
  "NOT_FOUND",
  "CONFLICT",
  "LOCATION_FROZEN",
  "TASK_ALREADY_CLAIMED",
  "RATE_LIMITED",
  "VALIDATION_ERROR",
]);

export function mapOutboundActionError(
  tOutbound: OutboundErrorTranslator,
  failure: OutboundActionFailureInput,
): string {
  if (failure.errorReason === "order_cancelled") {
    return tOutbound("errors.orderCancelled");
  }

  if (
    failure.errorCode === "INSUFFICIENT_STOCK" ||
    failure.errorReason === "INSUFFICIENT_ELIGIBLE_STOCK"
  ) {
    const requested = failure.errorDetails?.requestedQuantity;
    const available = failure.errorDetails?.availableQuantity;
    const shortfall = failure.errorDetails?.shortfall;
    const nonStorage = failure.errorDetails?.nonStorageAvailableQuantity ?? 0;

    const baseMessage =
      typeof requested === "number" &&
      typeof available === "number" &&
      typeof shortfall === "number"
        ? tOutbound("errors.insufficientStock", { requested, available, shortfall })
        : tOutbound("errors.CONFLICT");

    if (nonStorage > 0) {
      return `${baseMessage} ${tOutbound("errors.insufficientStockNonStorageHint", { count: nonStorage })}`;
    }
    return baseMessage;
  }

  if (failure.errorCode && KNOWN_OUTBOUND_ERROR_CODES.has(failure.errorCode)) {
    return tOutbound(`errors.${failure.errorCode}`);
  }

  return tOutbound("errors.GENERIC");
}
