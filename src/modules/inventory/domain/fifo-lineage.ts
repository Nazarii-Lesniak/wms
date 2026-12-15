import { type AppError, err, ok, type Result } from "@/shared/errors";
import {
  createInventoryInsufficientStockError,
  INVENTORY_ERROR_REASONS,
  validatePositiveIntegerQuantity,
} from "./errors";

export function computeEarliestReceiptOnInflow(params: {
  readonly currentOnHand: number;
  readonly currentEarliestReceiptAt: Date | null;
  readonly incomingEarliestReceiptAt: Date;
}): Date {
  if (params.currentOnHand === 0 || params.currentEarliestReceiptAt === null) {
    return params.incomingEarliestReceiptAt;
  }
  return params.currentEarliestReceiptAt.getTime() <= params.incomingEarliestReceiptAt.getTime()
    ? params.currentEarliestReceiptAt
    : params.incomingEarliestReceiptAt;
}

export function computeEarliestReceiptAfterOutflow(params: {
  readonly nextOnHand: number;
  readonly currentEarliestReceiptAt: Date | null;
}): Date | null {
  if (params.nextOnHand === 0) {
    return null;
  }
  return params.currentEarliestReceiptAt;
}

export function splitManualMoveQuantities(params: {
  readonly sourceOnHand: number;
  readonly sourceAllocated: number;
  readonly moveQuantity: number;
}): Result<{ readonly movedAvailable: number; readonly movedAllocated: number }, AppError> {
  const quantityResult = validatePositiveIntegerQuantity(params.moveQuantity, "quantity");
  if (!quantityResult.ok) {
    return quantityResult;
  }
  if (params.moveQuantity > params.sourceOnHand) {
    return err(
      createInventoryInsufficientStockError(
        INVENTORY_ERROR_REASONS.INSUFFICIENT_ON_HAND,
        `Requested move quantity (${params.moveQuantity}) exceeds source bin on-hand balance (${params.sourceOnHand}).`,
        {
          requestedQuantity: params.moveQuantity,
          availableOnHand: params.sourceOnHand,
        },
      ),
    );
  }
  const availableStock = Math.max(0, params.sourceOnHand - params.sourceAllocated);
  const movedAvailable = Math.min(availableStock, params.moveQuantity);
  const movedAllocated = params.moveQuantity - movedAvailable;
  return ok({ movedAvailable, movedAllocated });
}
