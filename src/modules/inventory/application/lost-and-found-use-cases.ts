import { type AppError, err, ok, type Result } from "@/shared/errors";
import {
  computeEarliestReceiptAfterOutflow,
  computeEarliestReceiptOnInflow,
  createInventoryConflictError,
  createInventoryFrozenError,
  createInventoryInsufficientStockError,
  createInventoryNotFoundError,
  INVENTORY_ERROR_REASONS,
  MAX_POSTGRES_INT4,
  type QualityStatus,
  type QuantLocationType,
  type ReasonCode,
  validateAdjustmentReason,
  validationFieldError,
} from "../domain";
import { requireRoleAndRateLimit, validateActiveSkuAndBatchInTx } from "./guards";
import type { InventoryAppPorts, StockLedgerRecord, StockQuantRecord } from "./ports";

export interface LostAndFoundAdjustmentInput {
  readonly warehouseId: string;
  readonly actorUserId: string;
  readonly binId: string;
  readonly locationType?: QuantLocationType;
  readonly skuId: string;
  readonly batchId: string | null;
  readonly qualityStatus: QualityStatus;
  readonly quantityDelta: number;
  readonly reasonCode: ReasonCode;
  readonly reasonExplanation: string | null;
}

export interface StockMutationOutcome {
  readonly updatedQuants: readonly StockQuantRecord[];
  readonly ledgerEntryId: string;
  readonly ledgerEntry: StockLedgerRecord;
}

export async function createLostAndFoundAdjustmentUseCase(
  ports: InventoryAppPorts,
  input: LostAndFoundAdjustmentInput,
): Promise<Result<StockMutationOutcome, AppError>> {
  if (input.locationType && input.locationType !== "bin") {
    return validationFieldError(
      "binId",
      "Lost and found adjustments target physical bins only, never virtual locations.",
      INVENTORY_ERROR_REASONS.VIRTUAL_LOCATION_REJECTED,
    );
  }
  if (
    !Number.isInteger(input.quantityDelta) ||
    input.quantityDelta === 0 ||
    Math.abs(input.quantityDelta) > MAX_POSTGRES_INT4
  ) {
    return validationFieldError(
      "quantityDelta",
      "Quantity delta must be a non-zero integer within PostgreSQL 32-bit bounds.",
    );
  }

  const reasonResult = validateAdjustmentReason(input.reasonCode, input.reasonExplanation);
  if (!reasonResult.ok) {
    return reasonResult;
  }

  const guard = await requireRoleAndRateLimit({
    ports,
    warehouseId: input.warehouseId,
    actorUserId: input.actorUserId,
    allowedRoles: ["warehouse_manager"],
    roleErrorMessage: "Only Warehouse Manager / Supervisor can post lost_and_found adjustments.",
  });
  if (!guard.ok) {
    return guard;
  }

  return ports.runInTransaction(async (transaction) => {
    const warehouse = await ports.lockWarehouseForUpdate(transaction, input.warehouseId);
    if (!warehouse) {
      return err(createInventoryNotFoundError("Warehouse"));
    }

    const bin = await ports.topology.findBinByIdInTxForUpdate(
      transaction,
      input.warehouseId,
      input.binId,
    );
    if (!bin) {
      return err(createInventoryNotFoundError("Bin"));
    }
    if (!bin.isActive) {
      return err(
        createInventoryConflictError(
          INVENTORY_ERROR_REASONS.LOCATION_INACTIVE,
          `Bin ${bin.canonicalAddress} is inactive.`,
        ),
      );
    }
    if (bin.isFrozen) {
      return err(
        createInventoryFrozenError(
          `Bin ${bin.canonicalAddress} is under Soft Freeze and cannot be adjusted.`,
          { binId: bin.id },
        ),
      );
    }

    const skuBatchResult = await validateActiveSkuAndBatchInTx({
      ports,
      transaction,
      warehouseId: input.warehouseId,
      skuId: input.skuId,
      batchId: input.batchId,
    });
    if (!skuBatchResult.ok) {
      return skuBatchResult;
    }

    if (
      input.quantityDelta > 0 &&
      (input.qualityStatus === "defect" || input.qualityStatus === "quarantine") &&
      bin.zoneType !== "quarantine"
    ) {
      return err(
        createInventoryConflictError(
          INVENTORY_ERROR_REASONS.QUARANTINE_ZONE_REQUIRED,
          `Positive ${input.qualityStatus} adjustments must target a Quarantine zone bin.`,
        ),
      );
    }

    const lockedQuants = await ports.stockQuants.ensureAndLockQuantsInTx(
      transaction,
      input.warehouseId,
      [
        {
          locationId: bin.id,
          locationType: "bin",
          skuId: input.skuId,
          batchId: input.batchId,
          qualityStatus: input.qualityStatus,
        },
      ],
    );
    const quant = lockedQuants[0];
    if (!quant) {
      return err(createInventoryNotFoundError("Stock quant"));
    }

    const nextOnHand = quant.quantityOnHand + input.quantityDelta;
    if (nextOnHand < 0) {
      return err(
        createInventoryInsufficientStockError(
          INVENTORY_ERROR_REASONS.INSUFFICIENT_ON_HAND,
          `Write-off quantity (${Math.abs(input.quantityDelta)}) exceeds bin on-hand balance (${quant.quantityOnHand}).`,
          { onHand: quant.quantityOnHand, requestedWriteOff: Math.abs(input.quantityDelta) },
        ),
      );
    }
    if (nextOnHand < quant.quantityAllocated) {
      return err(
        createInventoryInsufficientStockError(
          INVENTORY_ERROR_REASONS.INSUFFICIENT_AVAILABLE_FOR_WRITE_OFF,
          `Adjustment would reduce on-hand (${nextOnHand}) below active allocated reservations (${quant.quantityAllocated}).`,
          {
            onHand: quant.quantityOnHand,
            allocated: quant.quantityAllocated,
            available: quant.quantityOnHand - quant.quantityAllocated,
          },
        ),
      );
    }

    const now = ports.now();
    const nextEarliestReceiptAt =
      input.quantityDelta > 0
        ? computeEarliestReceiptOnInflow({
            currentOnHand: quant.quantityOnHand,
            currentEarliestReceiptAt: quant.earliestReceiptAt,
            incomingEarliestReceiptAt: now,
          })
        : computeEarliestReceiptAfterOutflow({
            nextOnHand,
            currentEarliestReceiptAt: quant.earliestReceiptAt,
          });

    const updatedQuant = await ports.stockQuants.updateQuantBalancesInTx(
      transaction,
      input.warehouseId,
      quant.id,
      {
        quantityOnHand: nextOnHand,
        quantityAllocated: quant.quantityAllocated,
        quantityExpected: quant.quantityExpected,
        earliestReceiptAt: nextEarliestReceiptAt,
      },
    );

    const ledgerEntry = await ports.stockLedger.insertEntryInTx(transaction, {
      id: ports.generateId(),
      warehouseId: input.warehouseId,
      skuId: input.skuId,
      batchId: input.batchId,
      qualityStatus: input.qualityStatus,
      quantity: Math.abs(input.quantityDelta),
      fromLocationType: input.quantityDelta > 0 ? "lost_and_found" : "bin",
      fromLocationId: input.quantityDelta > 0 ? null : bin.id,
      toLocationType: input.quantityDelta > 0 ? "bin" : "lost_and_found",
      toLocationId: input.quantityDelta > 0 ? bin.id : null,
      movementKind: "adjustment",
      reasonCode: reasonResult.value.reasonCode,
      reasonExplanation: reasonResult.value.reasonExplanation,
      putawayRuleId: null,
      operationReference: null,
      actorUserId: input.actorUserId,
    });

    return ok({
      updatedQuants: [updatedQuant],
      ledgerEntryId: ledgerEntry.id,
      ledgerEntry,
    });
  });
}
