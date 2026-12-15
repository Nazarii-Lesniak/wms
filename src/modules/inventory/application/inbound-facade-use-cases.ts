import { type AppError, err, ok, type Result } from "@/shared/errors";
import {
  computeEarliestReceiptAfterOutflow,
  computeEarliestReceiptOnInflow,
  createInventoryConflictError,
  createInventoryFrozenError,
  createInventoryInsufficientStockError,
  createInventoryNotFoundError,
  INVENTORY_ERROR_REASONS,
  type QualityStatus,
  resolveWarehouseLocalDate,
  type StockQuantLockKey,
  sortAndDeduplicateLockKeys,
  validatePositiveIntegerQuantity,
  validateQuantBalanceWithinInt4,
  validationFieldError,
} from "../domain";
import { validateActiveSkuAndBatchInTx } from "./guards";
import type { StockMutationOutcome } from "./lost-and-found-use-cases";
import type { InventoryAppPorts } from "./ports";

export interface ConvertQualityStatusInTxInput {
  readonly transaction: unknown;
  readonly warehouseId: string;
  readonly actorUserId: string;
  readonly binId: string;
  readonly skuId: string;
  readonly batchId: string | null;
  readonly sourceQualityStatus: "defect" | "quarantine";
  readonly quantity: number;
  readonly reasonCode: "quarantine_release_to_good" | "other";
  readonly reasonExplanation: string | null;
  readonly operationReference?: string | null;
}

export interface QuarantineOutflowInTxInput {
  readonly transaction: unknown;
  readonly warehouseId: string;
  readonly actorUserId: string;
  readonly binId: string;
  readonly skuId: string;
  readonly batchId: string | null;
  readonly sourceQualityStatus: "defect" | "quarantine";
  readonly quantity: number;
  readonly reasonCode: "quarantine_scrap" | "quarantine_return_to_supplier" | "other";
  readonly reasonExplanation: string | null;
  readonly operationReference?: string | null;
}

export async function convertQualityStatusInTx(
  ports: InventoryAppPorts,
  input: ConvertQualityStatusInTxInput,
): Promise<Result<StockMutationOutcome, AppError>> {
  const quantityCheck = validatePositiveIntegerQuantity(input.quantity, "quantity");
  if (!quantityCheck.ok) {
    return quantityCheck;
  }

  const warehouse = await ports.lockWarehouseForUpdate(input.transaction, input.warehouseId);
  if (!warehouse) {
    return err(createInventoryNotFoundError("Warehouse"));
  }

  const bin = await ports.topology.findBinByIdInTxForUpdate(
    input.transaction,
    input.warehouseId,
    input.binId,
  );
  if (!bin) {
    return err(createInventoryNotFoundError("Quarantine bin"));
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
      createInventoryFrozenError(`Bin ${bin.canonicalAddress} is under Soft Freeze.`, {
        binId: bin.id,
      }),
    );
  }
  if (bin.zoneType !== "quarantine") {
    return err(
      createInventoryConflictError(
        INVENTORY_ERROR_REASONS.QUARANTINE_ZONE_REQUIRED,
        `Quality conversion requires a Quarantine zone bin (got '${bin.zoneType}').`,
      ),
    );
  }

  const skuBatch = await validateActiveSkuAndBatchInTx({
    ports,
    transaction: input.transaction,
    warehouseId: input.warehouseId,
    skuId: input.skuId,
    batchId: input.batchId,
  });
  if (!skuBatch.ok) {
    return skuBatch;
  }
  const { batch } = skuBatch.value;

  if (batch?.isHeld) {
    return err(
      createInventoryConflictError(
        INVENTORY_ERROR_REASONS.BATCH_HELD,
        "Cannot release stock to 'good' while its batch is under Batch Hold.",
      ),
    );
  }
  if (batch?.expiryDate) {
    const todayLocal = resolveWarehouseLocalDate(warehouse.timezone, ports.now());
    if (batch.expiryDate < todayLocal) {
      return err(
        createInventoryConflictError(
          INVENTORY_ERROR_REASONS.VALIDATION_FAILED,
          "Cannot release an expired batch to 'good' stock.",
          { expiryDate: batch.expiryDate, warehouseLocalDate: todayLocal },
        ),
      );
    }
  }

  const sourceKey: StockQuantLockKey = {
    locationType: "bin",
    locationId: bin.id,
    skuId: input.skuId,
    batchId: input.batchId,
    qualityStatus: input.sourceQualityStatus,
  };
  const targetKey: StockQuantLockKey = {
    locationType: "bin",
    locationId: bin.id,
    skuId: input.skuId,
    batchId: input.batchId,
    qualityStatus: "good",
  };
  const orderedKeys = sortAndDeduplicateLockKeys([sourceKey, targetKey]);
  const lockedQuants = await ports.stockQuants.ensureAndLockQuantsInTx(
    input.transaction,
    input.warehouseId,
    orderedKeys,
  );
  const sourceQuant = lockedQuants.find((q) => q.qualityStatus === input.sourceQualityStatus);
  const targetQuant = lockedQuants.find((q) => q.qualityStatus === "good");

  if (!sourceQuant || !targetQuant) {
    return err(createInventoryNotFoundError("Stock quant"));
  }

  const available = sourceQuant.quantityOnHand - sourceQuant.quantityAllocated;
  if (available < input.quantity) {
    return err(
      createInventoryInsufficientStockError(
        INVENTORY_ERROR_REASONS.INSUFFICIENT_ELIGIBLE_STOCK,
        `Insufficient available ${input.sourceQualityStatus} stock in ${bin.canonicalAddress} (available ${available}, requested ${input.quantity}).`,
      ),
    );
  }

  const nextTargetOnHand = targetQuant.quantityOnHand + input.quantity;
  const overflowCheck = validateQuantBalanceWithinInt4(nextTargetOnHand, "quantity");
  if (!overflowCheck.ok) {
    return overflowCheck;
  }

  const nextSourceOnHand = sourceQuant.quantityOnHand - input.quantity;
  const updatedSource = await ports.stockQuants.updateQuantBalancesInTx(
    input.transaction,
    input.warehouseId,
    sourceQuant.id,
    {
      quantityOnHand: nextSourceOnHand,
      quantityAllocated: sourceQuant.quantityAllocated,
      quantityExpected: sourceQuant.quantityExpected,
      earliestReceiptAt: computeEarliestReceiptAfterOutflow({
        nextOnHand: nextSourceOnHand,
        currentEarliestReceiptAt: sourceQuant.earliestReceiptAt,
      }),
    },
  );

  const updatedTarget = await ports.stockQuants.updateQuantBalancesInTx(
    input.transaction,
    input.warehouseId,
    targetQuant.id,
    {
      quantityOnHand: nextTargetOnHand,
      quantityAllocated: targetQuant.quantityAllocated,
      quantityExpected: targetQuant.quantityExpected,
      earliestReceiptAt: computeEarliestReceiptOnInflow({
        currentOnHand: targetQuant.quantityOnHand,
        currentEarliestReceiptAt: targetQuant.earliestReceiptAt,
        incomingEarliestReceiptAt: sourceQuant.earliestReceiptAt ?? ports.now(),
      }),
    },
  );

  const ledgerEntry = await ports.stockLedger.insertEntryInTx(input.transaction, {
    id: ports.generateId(),
    warehouseId: input.warehouseId,
    skuId: input.skuId,
    batchId: input.batchId,
    qualityStatus: "good",
    sourceQualityStatus: input.sourceQualityStatus,
    quantity: input.quantity,
    fromLocationType: "bin",
    fromLocationId: bin.id,
    toLocationType: "bin",
    toLocationId: bin.id,
    movementKind: "quality_conversion",
    reasonCode: input.reasonCode,
    reasonExplanation: input.reasonExplanation,
    putawayRuleId: null,
    operationReference: input.operationReference ?? null,
    actorUserId: input.actorUserId,
  });

  return ok({
    updatedQuants: [updatedSource, updatedTarget],
    ledgerEntryId: ledgerEntry.id,
    ledgerEntry,
  });
}

async function executeQuarantineOutflowInTx(
  ports: InventoryAppPorts,
  input: QuarantineOutflowInTxInput,
  destination: {
    readonly toLocationType: "external_supplier" | "lost_and_found";
    readonly movementKind: "dispatch" | "adjustment";
  },
): Promise<Result<StockMutationOutcome, AppError>> {
  const quantityCheck = validatePositiveIntegerQuantity(input.quantity, "quantity");
  if (!quantityCheck.ok) {
    return quantityCheck;
  }

  if (input.reasonCode === "other" && !input.reasonExplanation?.trim().length) {
    return validationFieldError(
      "reasonExplanation",
      "An explanation is required when the reason code is 'other'.",
      INVENTORY_ERROR_REASONS.OTHER_REASON_EXPLANATION_REQUIRED,
    );
  }

  const warehouse = await ports.lockWarehouseForUpdate(input.transaction, input.warehouseId);
  if (!warehouse) {
    return err(createInventoryNotFoundError("Warehouse"));
  }

  const bin = await ports.topology.findBinByIdInTxForUpdate(
    input.transaction,
    input.warehouseId,
    input.binId,
  );
  if (!bin) {
    return err(createInventoryNotFoundError("Quarantine bin"));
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
      createInventoryFrozenError(`Bin ${bin.canonicalAddress} is under Soft Freeze.`, {
        binId: bin.id,
      }),
    );
  }
  if (bin.zoneType !== "quarantine") {
    return err(
      createInventoryConflictError(
        INVENTORY_ERROR_REASONS.QUARANTINE_ZONE_REQUIRED,
        `Quarantine disposition requires a Quarantine zone bin (got '${bin.zoneType}').`,
      ),
    );
  }

  const sourceQuant = await ports.stockQuants.lockQuantByNaturalKeyIfExistsInTx(
    input.transaction,
    input.warehouseId,
    {
      locationType: "bin",
      locationId: bin.id,
      skuId: input.skuId,
      batchId: input.batchId,
      qualityStatus: input.sourceQualityStatus,
    },
  );
  if (!sourceQuant) {
    return err(
      createInventoryInsufficientStockError(
        INVENTORY_ERROR_REASONS.INSUFFICIENT_ELIGIBLE_STOCK,
        `No ${input.sourceQualityStatus} stock found in ${bin.canonicalAddress}.`,
      ),
    );
  }

  const available = sourceQuant.quantityOnHand - sourceQuant.quantityAllocated;
  if (available < input.quantity) {
    return err(
      createInventoryInsufficientStockError(
        INVENTORY_ERROR_REASONS.INSUFFICIENT_ELIGIBLE_STOCK,
        `Insufficient available ${input.sourceQualityStatus} stock in ${bin.canonicalAddress} (available ${available}, requested ${input.quantity}).`,
      ),
    );
  }

  const nextOnHand = sourceQuant.quantityOnHand - input.quantity;
  const updatedSource = await ports.stockQuants.updateQuantBalancesInTx(
    input.transaction,
    input.warehouseId,
    sourceQuant.id,
    {
      quantityOnHand: nextOnHand,
      quantityAllocated: sourceQuant.quantityAllocated,
      quantityExpected: sourceQuant.quantityExpected,
      earliestReceiptAt: computeEarliestReceiptAfterOutflow({
        nextOnHand,
        currentEarliestReceiptAt: sourceQuant.earliestReceiptAt,
      }),
    },
  );

  const ledgerEntry = await ports.stockLedger.insertEntryInTx(input.transaction, {
    id: ports.generateId(),
    warehouseId: input.warehouseId,
    skuId: input.skuId,
    batchId: input.batchId,
    qualityStatus: input.sourceQualityStatus as QualityStatus,
    sourceQualityStatus: null,
    quantity: input.quantity,
    fromLocationType: "bin",
    fromLocationId: bin.id,
    toLocationType: destination.toLocationType,
    toLocationId: null,
    movementKind: destination.movementKind,
    reasonCode: input.reasonCode,
    reasonExplanation: input.reasonExplanation,
    putawayRuleId: null,
    operationReference: input.operationReference ?? null,
    actorUserId: input.actorUserId,
  });

  return ok({
    updatedQuants: [updatedSource],
    ledgerEntryId: ledgerEntry.id,
    ledgerEntry,
  });
}

export async function returnToSupplierInTx(
  ports: InventoryAppPorts,
  input: QuarantineOutflowInTxInput,
): Promise<Result<StockMutationOutcome, AppError>> {
  return executeQuarantineOutflowInTx(ports, input, {
    toLocationType: "external_supplier",
    movementKind: "dispatch",
  });
}

export async function writeOffToLostAndFoundInTx(
  ports: InventoryAppPorts,
  input: QuarantineOutflowInTxInput,
): Promise<Result<StockMutationOutcome, AppError>> {
  return executeQuarantineOutflowInTx(ports, input, {
    toLocationType: "lost_and_found",
    movementKind: "adjustment",
  });
}

export async function hasNonEmptyVirtualCartInTx(
  ports: InventoryAppPorts,
  transaction: unknown,
  warehouseId: string,
  userId: string,
): Promise<boolean> {
  if (!ports.stockQuants.hasNonEmptyCartInTx) {
    return false;
  }
  return ports.stockQuants.hasNonEmptyCartInTx(transaction, warehouseId, userId);
}
