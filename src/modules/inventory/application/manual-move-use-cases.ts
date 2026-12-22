import { type AppError, err, ok, type Result } from "@/shared/errors";
import {
  checkBinCapacity,
  computeEarliestReceiptAfterOutflow,
  computeEarliestReceiptOnInflow,
  createInventoryConflictError,
  createInventoryFrozenError,
  createInventoryNotFoundError,
  INVENTORY_ERROR_REASONS,
  type LedgerLocationType,
  type QualityStatus,
  type StockQuantLockKey,
  sortAndDeduplicateLockKeys,
  splitManualMoveQuantities,
  validatePositiveIntegerQuantity,
  validateQuantBalanceWithinInt4,
  validationFieldError,
} from "../domain";
import { requireRoleAndRateLimit, validateActiveSkuAndBatchInTx } from "./guards";
import type { StockMutationOutcome } from "./lost-and-found-use-cases";
import type { InventoryAppPorts } from "./ports";

export interface ManualStockMoveInput {
  readonly warehouseId: string;
  readonly actorUserId: string;
  readonly sourceBinId: string;
  readonly destinationBinId: string;
  readonly sourceLocationType?: LedgerLocationType;
  readonly destinationLocationType?: LedgerLocationType;
  readonly skuId: string;
  readonly batchId: string | null;
  readonly qualityStatus: QualityStatus;
  readonly quantity: number;
  readonly packagingId?: string | null;
}

export async function createManualStockMoveUseCase(
  ports: InventoryAppPorts,
  input: ManualStockMoveInput,
): Promise<Result<StockMutationOutcome, AppError>> {
  if (
    (input.sourceLocationType && input.sourceLocationType !== "bin") ||
    (input.destinationLocationType && input.destinationLocationType !== "bin")
  ) {
    return validationFieldError(
      "sourceBinId",
      "Manual stock moves only support physical bins, never virtual locations.",
      INVENTORY_ERROR_REASONS.VIRTUAL_LOCATION_REJECTED,
    );
  }
  if (input.sourceBinId === input.destinationBinId) {
    return validationFieldError(
      "destinationBinId",
      "Source and destination bins must be different.",
      INVENTORY_ERROR_REASONS.SAME_SOURCE_AND_DESTINATION,
    );
  }

  const quantityCheck = validatePositiveIntegerQuantity(input.quantity, "quantity");
  if (!quantityCheck.ok) {
    return quantityCheck;
  }

  const guard = await requireRoleAndRateLimit({
    ports,
    warehouseId: input.warehouseId,
    actorUserId: input.actorUserId,
    allowedRoles: ["picker"],
    roleErrorMessage: "Only Picker / Storekeeper can execute manual bin-to-bin moves.",
  });
  if (!guard.ok) {
    return guard;
  }

  return ports.runInTransaction(async (transaction) => {
    const warehouse = await ports.lockWarehouseForUpdate(transaction, input.warehouseId);
    if (!warehouse) {
      return err(createInventoryNotFoundError("Warehouse"));
    }

    // Lock source and destination bins in deterministic ascending ID order to avoid deadlocks.
    const [firstBinId, secondBinId] =
      input.sourceBinId < input.destinationBinId
        ? [input.sourceBinId, input.destinationBinId]
        : [input.destinationBinId, input.sourceBinId];

    const firstBin = await ports.topology.findBinByIdInTxForUpdate(
      transaction,
      input.warehouseId,
      firstBinId,
    );
    const secondBin = await ports.topology.findBinByIdInTxForUpdate(
      transaction,
      input.warehouseId,
      secondBinId,
    );

    const sourceBin = input.sourceBinId === firstBinId ? firstBin : secondBin;
    const destinationBin = input.destinationBinId === firstBinId ? firstBin : secondBin;

    if (!sourceBin) {
      return err(createInventoryNotFoundError("Source bin"));
    }
    if (!destinationBin) {
      return err(createInventoryNotFoundError("Destination bin"));
    }

    for (const bin of [sourceBin, destinationBin]) {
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
    }

    if (destinationBin.zoneType !== "storage" && destinationBin.zoneType !== "quarantine") {
      return err(
        createInventoryConflictError(
          INVENTORY_ERROR_REASONS.DESTINATION_ZONE_FORBIDDEN,
          `Manual moves cannot target ${destinationBin.zoneType} zones.`,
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
    const { sku, batch } = skuBatchResult.value;

    let effectiveBaseQuantity = input.quantity;
    if (input.packagingId) {
      const packaging = await ports.catalog.findPackagingByIdInTx(
        transaction,
        input.warehouseId,
        input.packagingId,
      );
      if (!packaging?.isActive || packaging.skuId !== sku.id) {
        return validationFieldError(
          "packagingId",
          "Packaging tier is inactive or does not belong to the selected SKU.",
          INVENTORY_ERROR_REASONS.PACKAGING_INVALID,
        );
      }
      effectiveBaseQuantity = input.quantity * packaging.baseUomMultiplier;
      const effectiveQuantityCheck = validatePositiveIntegerQuantity(
        effectiveBaseQuantity,
        "quantity",
      );
      if (!effectiveQuantityCheck.ok) {
        return effectiveQuantityCheck;
      }
    }

    if (destinationBin.storageMode === "static") {
      const hasStaticRule = await ports.putawayRules.hasActiveStaticRuleForBinAndSkuInTx(
        transaction,
        input.warehouseId,
        destinationBin.id,
        sku.id,
      );
      if (!hasStaticRule) {
        return err(
          createInventoryConflictError(
            INVENTORY_ERROR_REASONS.STATIC_BIN_RULE_MISMATCH,
            `Destination bin ${destinationBin.canonicalAddress} is static and has no active primary-SKU rule for ${sku.skuCode}.`,
          ),
        );
      }
    }

    const destinationLoad = await ports.stockQuants.getBinLoadTotalsInTx(
      transaction,
      input.warehouseId,
      destinationBin.id,
    );
    if (destinationBin.maxWeightKg !== null && destinationLoad.hasUnweighedStock) {
      return err(
        createInventoryConflictError(
          INVENTORY_ERROR_REASONS.SKU_WEIGHT_REQUIRED_FOR_BIN,
          "Destination bin enforces a weight limit and holds existing unweighed stock.",
        ),
      );
    }

    const capacityCheck = checkBinCapacity({
      bin: destinationBin,
      sku,
      existingWeightKg: destinationLoad.existingWeightKg,
      incomingQuantity: effectiveBaseQuantity,
    });
    if (!capacityCheck.ok) {
      return capacityCheck;
    }

    const sourceKey: StockQuantLockKey = {
      locationId: sourceBin.id,
      locationType: "bin",
      skuId: sku.id,
      batchId: input.batchId,
      qualityStatus: input.qualityStatus,
    };
    const destinationKey: StockQuantLockKey = {
      locationId: destinationBin.id,
      locationType: "bin",
      skuId: sku.id,
      batchId: input.batchId,
      qualityStatus: input.qualityStatus,
    };
    const orderedKeys = sortAndDeduplicateLockKeys([sourceKey, destinationKey]);
    const lockedExisting = await Promise.all(
      orderedKeys.map((key) =>
        ports.stockQuants.lockQuantByNaturalKeyIfExistsInTx(transaction, input.warehouseId, key),
      ),
    );
    const sourceQuant = lockedExisting[orderedKeys[0]?.locationId === sourceBin.id ? 0 : 1] ?? null;
    const existingDestinationQuant =
      lockedExisting[orderedKeys[0]?.locationId === destinationBin.id ? 0 : 1] ?? null;

    const splitResult = splitManualMoveQuantities({
      sourceOnHand: sourceQuant?.quantityOnHand ?? 0,
      sourceAllocated: sourceQuant?.quantityAllocated ?? 0,
      moveQuantity: effectiveBaseQuantity,
    });
    if (!splitResult.ok) {
      return splitResult;
    }

    if (
      input.qualityStatus === "good" &&
      (sourceBin.zoneType === "receiving" || sourceBin.zoneType === "quarantine") &&
      ports.stagedPutawayGuard
    ) {
      const stagedQuantity = await ports.stagedPutawayGuard.getStagedPutawayQuantityInTx(
        transaction,
        input.warehouseId,
        sourceBin.id,
        sku.id,
        input.batchId,
      );
      const remainingOnHand = (sourceQuant?.quantityOnHand ?? 0) - effectiveBaseQuantity;
      if (remainingOnHand < stagedQuantity) {
        return err(
          createInventoryConflictError(
            INVENTORY_ERROR_REASONS.STAGED_PUTAWAY_PROTECTED,
            `Cannot move ${effectiveBaseQuantity} units from ${sourceBin.canonicalAddress}: ${stagedQuantity} units are staged for open putaway tasks.`,
          ),
        );
      }
    }

    const { movedAllocated } = splitResult.value;
    if (movedAllocated > 0) {
      if (batch?.isHeld) {
        return err(
          createInventoryConflictError(
            INVENTORY_ERROR_REASONS.BATCH_HELD,
            "Cannot move allocated stock on a batch currently under Batch Hold.",
          ),
        );
      }
      if (destinationBin.zoneType !== "storage") {
        return err(
          createInventoryConflictError(
            INVENTORY_ERROR_REASONS.DESTINATION_ZONE_FORBIDDEN,
            "Allocated stock can only be moved to an active Storage zone bin.",
          ),
        );
      }
    }

    const isQuarantineRequired =
      Boolean(batch?.isHeld) ||
      input.qualityStatus === "defect" ||
      input.qualityStatus === "quarantine";

    if (isQuarantineRequired && destinationBin.zoneType !== "quarantine") {
      return err(
        createInventoryConflictError(
          INVENTORY_ERROR_REASONS.QUARANTINE_ZONE_REQUIRED,
          "Held batches and defect/quarantine stock may only move to a Quarantine zone bin.",
        ),
      );
    }

    const nextDestinationOnHand =
      (existingDestinationQuant?.quantityOnHand ?? 0) + effectiveBaseQuantity;
    const nextDestinationAllocated =
      (existingDestinationQuant?.quantityAllocated ?? 0) + movedAllocated;
    const onHandOverflowCheck = validateQuantBalanceWithinInt4(nextDestinationOnHand, "quantity");
    if (!onHandOverflowCheck.ok) {
      return onHandOverflowCheck;
    }
    const allocatedOverflowCheck = validateQuantBalanceWithinInt4(
      nextDestinationAllocated,
      "quantity",
    );
    if (!allocatedOverflowCheck.ok) {
      return allocatedOverflowCheck;
    }

    if (!sourceQuant) {
      return err(createInventoryNotFoundError("Stock quant"));
    }

    const destinationQuant =
      existingDestinationQuant ??
      (
        await ports.stockQuants.ensureAndLockQuantsInTx(transaction, input.warehouseId, [
          destinationKey,
        ])
      )[0];
    if (!destinationQuant) {
      return err(createInventoryNotFoundError("Stock quant"));
    }

    const sourceNextOnHand = sourceQuant.quantityOnHand - effectiveBaseQuantity;
    const sourceNextAllocated = sourceQuant.quantityAllocated - movedAllocated;
    const sourceNextEarliest = computeEarliestReceiptAfterOutflow({
      nextOnHand: sourceNextOnHand,
      currentEarliestReceiptAt: sourceQuant.earliestReceiptAt,
    });

    const incomingReceiptAt = sourceQuant.earliestReceiptAt ?? ports.now();
    const destinationNextEarliest = computeEarliestReceiptOnInflow({
      currentOnHand: destinationQuant.quantityOnHand,
      currentEarliestReceiptAt: destinationQuant.earliestReceiptAt,
      incomingEarliestReceiptAt: incomingReceiptAt,
    });

    if (movedAllocated > 0) {
      const relocationResult = await ports.reservationRelocation.relocateAllocatedStockInTx(
        transaction,
        {
          warehouseId: input.warehouseId,
          sourceBinId: sourceBin.id,
          destinationBinId: destinationBin.id,
          skuId: sku.id,
          batchId: input.batchId,
          qualityStatus: input.qualityStatus,
          relocatedQuantity: movedAllocated,
          actorUserId: input.actorUserId,
        },
      );
      if (!relocationResult.ok) {
        return relocationResult;
      }
    }

    const updatedSource = await ports.stockQuants.updateQuantBalancesInTx(
      transaction,
      input.warehouseId,
      sourceQuant.id,
      {
        quantityOnHand: sourceNextOnHand,
        quantityAllocated: sourceNextAllocated,
        quantityExpected: sourceQuant.quantityExpected,
        earliestReceiptAt: sourceNextEarliest,
      },
    );

    const updatedDestination = await ports.stockQuants.updateQuantBalancesInTx(
      transaction,
      input.warehouseId,
      destinationQuant.id,
      {
        quantityOnHand: destinationQuant.quantityOnHand + effectiveBaseQuantity,
        quantityAllocated: destinationQuant.quantityAllocated + movedAllocated,
        quantityExpected: destinationQuant.quantityExpected,
        earliestReceiptAt: destinationNextEarliest,
      },
    );

    const ledgerEntry = await ports.stockLedger.insertEntryInTx(transaction, {
      id: ports.generateId(),
      warehouseId: input.warehouseId,
      skuId: sku.id,
      batchId: input.batchId,
      qualityStatus: input.qualityStatus,
      quantity: effectiveBaseQuantity,
      fromLocationType: "bin",
      fromLocationId: sourceBin.id,
      toLocationType: "bin",
      toLocationId: destinationBin.id,
      movementKind: "manual_move",
      reasonCode: null,
      reasonExplanation: null,
      putawayRuleId: null,
      operationReference: null,
      actorUserId: input.actorUserId,
    });

    return ok({
      updatedQuants: [updatedSource, updatedDestination],
      ledgerEntryId: ledgerEntry.id,
      ledgerEntry,
    });
  });
}
