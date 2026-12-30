const INVENTORY_REASON_KEY_MAP: Readonly<Record<string, string>> = {
  SKU_WEIGHT_REQUIRED_FOR_BIN: "errors.skuWeightRequiredForBin",
  BIN_WEIGHT_CAPACITY_EXCEEDED: "errors.binWeightCapacityExceeded",
  BIN_DIMENSION_CAPACITY_EXCEEDED: "errors.binDimensionCapacityExceeded",
  NO_ELIGIBLE_PUTAWAY_BIN: "errors.noEligiblePutawayBin",
  INSUFFICIENT_ON_HAND: "errors.insufficientOnHand",
  BATCH_HELD: "errors.batchHeld",
  EXPECTED_COMMITMENT_NOT_ACTIVE: "errors.expectedCommitmentNotActive",
  INVALID_VIRTUAL_TRANSFER: "errors.invalidVirtualTransfer",
  OTHER_REASON_EXPLANATION_REQUIRED: "errors.otherReasonExplanationRequired",
};

const KNOWN_TASK_ERROR_CODES = new Set([
  "UNAUTHORIZED",
  "FORBIDDEN",
  "NOT_FOUND",
  "CONFLICT",
  "TASK_ALREADY_CLAIMED",
  "LOCATION_FROZEN",
  "RATE_LIMITED",
  "VALIDATION_ERROR",
]);

export type TaskTranslator = (key: string) => string;

export function mapTaskActionError(
  tTasks: TaskTranslator,
  tInventory: TaskTranslator,
  errorCode?: string,
  errorReason?: string,
): string {
  if (errorReason) {
    const inventoryKey = INVENTORY_REASON_KEY_MAP[errorReason];
    if (inventoryKey) {
      return tInventory(inventoryKey);
    }
  }
  if (errorCode && KNOWN_TASK_ERROR_CODES.has(errorCode)) {
    return tTasks(`errors.${errorCode}`);
  }
  return tTasks("errors.GENERIC");
}
