import { type AppError, err, ok, type Result } from "@/shared/errors";
import {
  checkBinCapacity,
  computeEarliestReceiptAfterOutflow,
  computeEarliestReceiptOnInflow,
  createInventoryConflictError,
  createInventoryFrozenError,
  createInventoryInsufficientStockError,
  createInventoryNotFoundError,
  INVENTORY_ERROR_REASONS,
  type LedgerLocationType,
  type QualityStatus,
  type ReasonCode,
  type StockQuantLockKey,
  sortAndDeduplicateLockKeys,
  validatePositiveIntegerQuantity,
  validateQuantBalanceWithinInt4,
  validationFieldError,
} from "../domain";
import { requireRoleOnly, validateActiveSkuAndBatchInTx } from "./guards";
import type { StockMutationOutcome } from "./lost-and-found-use-cases";
import type { InventoryAppPorts, StockQuantRecord } from "./ports";

export type VirtualMovementKind = "receipt" | "pick" | "putback" | "dispatch";

export interface PostVirtualLocationTransferInTxInput {
  readonly transaction: unknown;
  readonly warehouseId: string;
  readonly actorUserId: string;
  readonly movementKind: VirtualMovementKind;
  readonly skuId: string;
  readonly batchId: string | null;
  readonly qualityStatus: QualityStatus;
  readonly quantity: number;
  readonly fromLocationType: LedgerLocationType;
  readonly fromLocationId: string | null;
  readonly toLocationType: LedgerLocationType;
  readonly toLocationId: string | null;
  readonly expectedCommitmentId?: string | null;
  readonly operationReference?: string | null;
  readonly enforceStorageZone?: boolean;
  readonly reasonCode?: ReasonCode | null;
  readonly reasonExplanation?: string | null;
}

export type PostVirtualLocationTransferInput = Omit<
  PostVirtualLocationTransferInTxInput,
  "transaction"
>;

function requiredRoleForMovement(movementKind: VirtualMovementKind): string {
  if (movementKind === "receipt") {
    return "receiver";
  }
  if (movementKind === "dispatch") {
    return "loader";
  }
  return "picker";
}

function validateVirtualEndpoints(
  input: Omit<PostVirtualLocationTransferInTxInput, "transaction">,
): Result<void, AppError> {
  if (input.movementKind === "receipt") {
    if (
      input.fromLocationType !== "external_supplier" ||
      input.fromLocationId !== null ||
      input.toLocationType !== "bin" ||
      !input.toLocationId
    ) {
      return validationFieldError(
        "movementKind",
        "Receipt transfer requires external_supplier -> physical bin.",
        INVENTORY_ERROR_REASONS.INVALID_VIRTUAL_TRANSFER,
      );
    }
    return ok(undefined);
  }
  if (input.movementKind === "pick") {
    if (
      input.fromLocationType !== "bin" ||
      !input.fromLocationId ||
      input.toLocationType !== "cart_user" ||
      !input.toLocationId
    ) {
      return validationFieldError(
        "movementKind",
        "Pick transfer requires physical bin -> cart_user_<id>.",
        INVENTORY_ERROR_REASONS.INVALID_VIRTUAL_TRANSFER,
      );
    }
    return ok(undefined);
  }
  if (input.movementKind === "putback") {
    if (
      input.fromLocationType !== "cart_user" ||
      !input.fromLocationId ||
      input.toLocationType !== "bin" ||
      !input.toLocationId
    ) {
      return validationFieldError(
        "movementKind",
        "Putback transfer requires cart_user_<id> -> physical bin.",
        INVENTORY_ERROR_REASONS.INVALID_VIRTUAL_TRANSFER,
      );
    }
    return ok(undefined);
  }
  if (
    input.fromLocationType !== "cart_user" ||
    !input.fromLocationId ||
    input.toLocationType !== "shipped" ||
    input.toLocationId !== null
  ) {
    return validationFieldError(
      "movementKind",
      "Dispatch transfer requires cart_user_<id> -> shipped.",
      INVENTORY_ERROR_REASONS.INVALID_VIRTUAL_TRANSFER,
    );
  }
  return ok(undefined);
}

export async function postVirtualLocationTransferInTx(
  ports: InventoryAppPorts,
  input: PostVirtualLocationTransferInTxInput,
): Promise<Result<StockMutationOutcome, AppError>> {
  const quantityResult = validatePositiveIntegerQuantity(input.quantity, "quantity");
  if (!quantityResult.ok) {
    return quantityResult;
  }
  const endpointsResult = validateVirtualEndpoints(input);
  if (!endpointsResult.ok) {
    return endpointsResult;
  }

  const warehouse = await ports.lockWarehouseForUpdate(input.transaction, input.warehouseId);
  if (!warehouse) {
    return err(createInventoryNotFoundError("Warehouse"));
  }

  const skuBatchResult = await validateActiveSkuAndBatchInTx({
    ports,
    transaction: input.transaction,
    warehouseId: input.warehouseId,
    skuId: input.skuId,
    batchId: input.batchId,
  });
  if (!skuBatchResult.ok) {
    return skuBatchResult;
  }
  const { sku, batch } = skuBatchResult.value;

  const operationReference = input.operationReference?.trim() ?? null;
  if (operationReference !== null && operationReference.length > 120) {
    return validationFieldError(
      "operationReference",
      "operationReference must be 120 characters or fewer.",
    );
  }

  let putawayRuleId: string | null = null;
  const lockKeys: StockQuantLockKey[] = [];

  // Validate physical bin rules and capacity before locking stock_quants.
  if (input.movementKind === "receipt" || input.movementKind === "putback") {
    const targetBinId = input.toLocationId;
    if (!targetBinId) {
      return err(createInventoryNotFoundError("Target bin"));
    }
    const targetBin = await ports.topology.findBinByIdInTxForUpdate(
      input.transaction,
      input.warehouseId,
      targetBinId,
    );
    if (!targetBin) {
      return err(createInventoryNotFoundError("Target bin"));
    }
    if (!targetBin.isActive) {
      return err(
        createInventoryConflictError(
          INVENTORY_ERROR_REASONS.LOCATION_INACTIVE,
          `Bin ${targetBin.canonicalAddress} is inactive.`,
        ),
      );
    }
    if (targetBin.isFrozen) {
      return err(
        createInventoryFrozenError(`Bin ${targetBin.canonicalAddress} is under Soft Freeze.`, {
          binId: targetBin.id,
        }),
      );
    }
    if (input.enforceStorageZone && targetBin.zoneType !== "storage") {
      return err(
        createInventoryConflictError(
          INVENTORY_ERROR_REASONS.DESTINATION_ZONE_FORBIDDEN,
          `Putaway destination bin ${targetBin.canonicalAddress} must belong to a 'storage' zone (got '${targetBin.zoneType}').`,
        ),
      );
    }
    if (
      (input.qualityStatus !== "good" || Boolean(batch?.isHeld)) &&
      targetBin.zoneType !== "quarantine"
    ) {
      return err(
        createInventoryConflictError(
          INVENTORY_ERROR_REASONS.QUARANTINE_ZONE_REQUIRED,
          "Held batches and defect/quarantine inflows must target a Quarantine zone bin.",
        ),
      );
    }
    if (targetBin.storageMode === "static") {
      const hasStaticRule = await ports.putawayRules.hasActiveStaticRuleForBinAndSkuInTx(
        input.transaction,
        input.warehouseId,
        targetBin.id,
        sku.id,
      );
      if (!hasStaticRule) {
        return err(
          createInventoryConflictError(
            INVENTORY_ERROR_REASONS.STATIC_BIN_RULE_MISMATCH,
            `Target bin ${targetBin.canonicalAddress} is static and has no active primary-SKU rule for ${sku.skuCode}.`,
          ),
        );
      }
    }

    const binLoad = await ports.stockQuants.getBinLoadTotalsInTx(
      input.transaction,
      input.warehouseId,
      targetBin.id,
    );
    if (targetBin.maxWeightKg !== null && binLoad.hasUnweighedStock) {
      return err(
        createInventoryConflictError(
          INVENTORY_ERROR_REASONS.SKU_WEIGHT_REQUIRED_FOR_BIN,
          "Target bin enforces a weight limit and holds existing unweighed stock.",
        ),
      );
    }

    let expectedCreditWeightKg = 0;
    let activeCommitmentBinId: string | null = null;
    if (
      (input.movementKind === "receipt" || input.movementKind === "putback") &&
      input.expectedCommitmentId
    ) {
      const commitment = await ports.expectedCommitments.findByIdInTxForUpdate(
        input.transaction,
        input.warehouseId,
        input.expectedCommitmentId,
      );
      if (commitment?.status !== "active") {
        return err(
          createInventoryConflictError(
            INVENTORY_ERROR_REASONS.EXPECTED_COMMITMENT_NOT_ACTIVE,
            "Expected commitment is missing or no longer active.",
          ),
        );
      }
      if (
        commitment.skuId !== sku.id ||
        commitment.batchId !== input.batchId ||
        commitment.qualityStatus !== input.qualityStatus
      ) {
        return err(
          createInventoryConflictError(
            INVENTORY_ERROR_REASONS.EXPECTED_COMMITMENT_NOT_ACTIVE,
            "Expected commitment does not match the receipt SKU, batch, or quality status.",
          ),
        );
      }
      putawayRuleId = commitment.putawayRuleId;
      activeCommitmentBinId = commitment.binId;
      if (commitment.binId === targetBin.id && sku.weightKg !== null) {
        expectedCreditWeightKg = sku.weightKg * Math.min(commitment.quantity, input.quantity);
      }
    }

    const capacityCheck = checkBinCapacity({
      bin: targetBin,
      sku,
      existingWeightKg: Math.max(0, binLoad.existingWeightKg - expectedCreditWeightKg),
      incomingQuantity: input.quantity,
    });
    if (!capacityCheck.ok) {
      return capacityCheck;
    }

    lockKeys.push({
      locationId: targetBin.id,
      locationType: "bin",
      skuId: sku.id,
      batchId: input.batchId,
      qualityStatus: input.qualityStatus,
    });
    if (activeCommitmentBinId && activeCommitmentBinId !== targetBin.id) {
      lockKeys.push({
        locationId: activeCommitmentBinId,
        locationType: "bin",
        skuId: sku.id,
        batchId: input.batchId,
        qualityStatus: input.qualityStatus,
      });
    }
    if (input.movementKind === "putback" && input.fromLocationId) {
      lockKeys.push({
        locationId: input.fromLocationId,
        locationType: "cart_user",
        skuId: sku.id,
        batchId: input.batchId,
        qualityStatus: input.qualityStatus,
      });
    }
  } else if (input.movementKind === "pick") {
    const sourceBinId = input.fromLocationId;
    const cartUserId = input.toLocationId;
    if (!sourceBinId || !cartUserId) {
      return err(createInventoryNotFoundError("Pick location"));
    }
    const sourceBin = await ports.topology.findBinByIdInTxForUpdate(
      input.transaction,
      input.warehouseId,
      sourceBinId,
    );
    if (!sourceBin) {
      return err(createInventoryNotFoundError("Source bin"));
    }
    if (!sourceBin.isActive) {
      return err(
        createInventoryConflictError(
          INVENTORY_ERROR_REASONS.LOCATION_INACTIVE,
          `Bin ${sourceBin.canonicalAddress} is inactive.`,
        ),
      );
    }
    if (sourceBin.isFrozen) {
      return err(
        createInventoryFrozenError(`Bin ${sourceBin.canonicalAddress} is under Soft Freeze.`, {
          binId: sourceBin.id,
        }),
      );
    }
    if (batch?.isHeld) {
      return err(
        createInventoryConflictError(
          INVENTORY_ERROR_REASONS.BATCH_HELD,
          "Cannot pick stock from a batch under Batch Hold.",
        ),
      );
    }

    lockKeys.push(
      {
        locationId: sourceBin.id,
        locationType: "bin",
        skuId: sku.id,
        batchId: input.batchId,
        qualityStatus: input.qualityStatus,
      },
      {
        locationId: cartUserId,
        locationType: "cart_user",
        skuId: sku.id,
        batchId: input.batchId,
        qualityStatus: input.qualityStatus,
      },
    );
  } else if (input.fromLocationId) {
    lockKeys.push({
      locationId: input.fromLocationId,
      locationType: "cart_user",
      skuId: sku.id,
      batchId: input.batchId,
      qualityStatus: input.qualityStatus,
    });
  }

  const orderedLockKeys = sortAndDeduplicateLockKeys(lockKeys);
  const lockedExistingQuants = (
    await Promise.all(
      orderedLockKeys.map((key) =>
        ports.stockQuants.lockQuantByNaturalKeyIfExistsInTx(
          input.transaction,
          input.warehouseId,
          key,
        ),
      ),
    )
  ).filter((quant): quant is StockQuantRecord => quant !== null);

  const findQuant = (locationType: "bin" | "cart_user", locationId: string | null) =>
    lockedExistingQuants.find(
      (q) => q.locationType === locationType && q.locationId === locationId,
    );

  const updatedQuants: StockQuantRecord[] = [];
  const now = ports.now();

  if (input.movementKind === "receipt") {
    const existingBinQuant = findQuant("bin", input.toLocationId);
    const int4Check = validateQuantBalanceWithinInt4(
      (existingBinQuant?.quantityOnHand ?? 0) + input.quantity,
      "quantity",
    );
    if (!int4Check.ok) {
      return int4Check;
    }

    let nextExpected = existingBinQuant?.quantityExpected ?? 0;
    let commitmentToConsumeId: string | null = null;
    let commitmentQuantToDecrement: StockQuantRecord | null = null;
    let nextCommitmentExpected = 0;

    if (input.expectedCommitmentId) {
      const commitment = await ports.expectedCommitments.findByIdInTxForUpdate(
        input.transaction,
        input.warehouseId,
        input.expectedCommitmentId,
      );
      if (commitment && commitment.status === "active") {
        commitmentToConsumeId = commitment.id;
        if (commitment.binId === input.toLocationId) {
          nextExpected = Math.max(0, nextExpected - commitment.quantity);
        } else {
          const commitmentQuant = findQuant("bin", commitment.binId);
          if (commitmentQuant) {
            commitmentQuantToDecrement = commitmentQuant;
            nextCommitmentExpected = Math.max(
              0,
              commitmentQuant.quantityExpected - commitment.quantity,
            );
          }
        }
      }
    }

    if (!input.toLocationId) {
      return err(createInventoryNotFoundError("Target bin"));
    }
    const binQuantKey: StockQuantLockKey = {
      locationId: input.toLocationId,
      locationType: "bin",
      skuId: sku.id,
      batchId: input.batchId,
      qualityStatus: input.qualityStatus,
    };
    const binQuant =
      existingBinQuant ??
      (
        await ports.stockQuants.ensureAndLockQuantsInTx(input.transaction, input.warehouseId, [
          binQuantKey,
        ])
      )[0];
    if (!binQuant) {
      return err(createInventoryNotFoundError("Stock quant"));
    }

    if (commitmentQuantToDecrement) {
      updatedQuants.push(
        await ports.stockQuants.updateQuantBalancesInTx(
          input.transaction,
          input.warehouseId,
          commitmentQuantToDecrement.id,
          {
            quantityOnHand: commitmentQuantToDecrement.quantityOnHand,
            quantityAllocated: commitmentQuantToDecrement.quantityAllocated,
            quantityExpected: nextCommitmentExpected,
            earliestReceiptAt: commitmentQuantToDecrement.earliestReceiptAt,
          },
        ),
      );
    }
    if (commitmentToConsumeId) {
      await ports.expectedCommitments.updateCommitmentStatusInTx(
        input.transaction,
        input.warehouseId,
        commitmentToConsumeId,
        "consumed",
        false,
      );
    }

    updatedQuants.push(
      await ports.stockQuants.updateQuantBalancesInTx(
        input.transaction,
        input.warehouseId,
        binQuant.id,
        {
          quantityOnHand: binQuant.quantityOnHand + input.quantity,
          quantityAllocated: binQuant.quantityAllocated,
          quantityExpected: nextExpected,
          earliestReceiptAt: computeEarliestReceiptOnInflow({
            currentOnHand: binQuant.quantityOnHand,
            currentEarliestReceiptAt: binQuant.earliestReceiptAt,
            incomingEarliestReceiptAt: now,
          }),
        },
      ),
    );
  } else if (input.movementKind === "pick") {
    const binQuant = findQuant("bin", input.fromLocationId);
    const currentBinOnHand = binQuant?.quantityOnHand ?? 0;
    if (!binQuant || currentBinOnHand < input.quantity) {
      return err(
        createInventoryInsufficientStockError(
          INVENTORY_ERROR_REASONS.INSUFFICIENT_ON_HAND,
          `Requested pick quantity (${input.quantity}) exceeds bin on-hand (${currentBinOnHand}).`,
        ),
      );
    }

    const existingCartQuant = findQuant("cart_user", input.toLocationId);
    const int4Check = validateQuantBalanceWithinInt4(
      (existingCartQuant?.quantityOnHand ?? 0) + input.quantity,
      "quantity",
    );
    if (!int4Check.ok) {
      return int4Check;
    }

    if (!input.toLocationId) {
      return err(createInventoryNotFoundError("Pick location"));
    }
    const cartQuant =
      existingCartQuant ??
      (
        await ports.stockQuants.ensureAndLockQuantsInTx(input.transaction, input.warehouseId, [
          {
            locationId: input.toLocationId,
            locationType: "cart_user",
            skuId: sku.id,
            batchId: input.batchId,
            qualityStatus: input.qualityStatus,
          },
        ])
      )[0];
    if (!cartQuant) {
      return err(createInventoryNotFoundError("Stock quant"));
    }

    const allocatedConsumed = Math.min(binQuant.quantityAllocated, input.quantity);
    const nextBinOnHand = binQuant.quantityOnHand - input.quantity;
    const nextBinAllocated = binQuant.quantityAllocated - allocatedConsumed;

    updatedQuants.push(
      await ports.stockQuants.updateQuantBalancesInTx(
        input.transaction,
        input.warehouseId,
        binQuant.id,
        {
          quantityOnHand: nextBinOnHand,
          quantityAllocated: nextBinAllocated,
          quantityExpected: binQuant.quantityExpected,
          earliestReceiptAt: computeEarliestReceiptAfterOutflow({
            nextOnHand: nextBinOnHand,
            currentEarliestReceiptAt: binQuant.earliestReceiptAt,
          }),
        },
      ),
      await ports.stockQuants.updateQuantBalancesInTx(
        input.transaction,
        input.warehouseId,
        cartQuant.id,
        {
          quantityOnHand: cartQuant.quantityOnHand + input.quantity,
          quantityAllocated: 0,
          quantityExpected: 0,
          earliestReceiptAt: computeEarliestReceiptOnInflow({
            currentOnHand: cartQuant.quantityOnHand,
            currentEarliestReceiptAt: cartQuant.earliestReceiptAt,
            incomingEarliestReceiptAt: binQuant.earliestReceiptAt ?? now,
          }),
        },
      ),
    );
  } else if (input.movementKind === "putback") {
    const cartQuant = findQuant("cart_user", input.fromLocationId);
    const currentCartOnHand = cartQuant?.quantityOnHand ?? 0;
    if (!cartQuant || currentCartOnHand < input.quantity) {
      return err(
        createInventoryInsufficientStockError(
          INVENTORY_ERROR_REASONS.INSUFFICIENT_ON_HAND,
          `Requested putback quantity (${input.quantity}) exceeds cart balance (${currentCartOnHand}).`,
        ),
      );
    }

    const existingBinQuant = findQuant("bin", input.toLocationId);
    const int4Check = validateQuantBalanceWithinInt4(
      (existingBinQuant?.quantityOnHand ?? 0) + input.quantity,
      "quantity",
    );
    if (!int4Check.ok) {
      return int4Check;
    }

    if (!input.toLocationId) {
      return err(createInventoryNotFoundError("Target bin"));
    }

    let nextExpected = existingBinQuant?.quantityExpected ?? 0;
    let commitmentToConsumeId: string | null = null;
    let commitmentQuantToDecrement: StockQuantRecord | null = null;
    let nextCommitmentExpected = 0;

    if (input.expectedCommitmentId) {
      const commitment = await ports.expectedCommitments.findByIdInTxForUpdate(
        input.transaction,
        input.warehouseId,
        input.expectedCommitmentId,
      );
      if (commitment && commitment.status === "active") {
        commitmentToConsumeId = commitment.id;
        if (commitment.binId === input.toLocationId) {
          nextExpected = Math.max(0, nextExpected - commitment.quantity);
        } else {
          const commitmentQuant = findQuant("bin", commitment.binId);
          if (commitmentQuant) {
            commitmentQuantToDecrement = commitmentQuant;
            nextCommitmentExpected = Math.max(
              0,
              commitmentQuant.quantityExpected - commitment.quantity,
            );
          }
        }
      }
    }

    const binQuant =
      existingBinQuant ??
      (
        await ports.stockQuants.ensureAndLockQuantsInTx(input.transaction, input.warehouseId, [
          {
            locationId: input.toLocationId,
            locationType: "bin",
            skuId: sku.id,
            batchId: input.batchId,
            qualityStatus: input.qualityStatus,
          },
        ])
      )[0];
    if (!binQuant) {
      return err(createInventoryNotFoundError("Stock quant"));
    }

    if (commitmentQuantToDecrement) {
      updatedQuants.push(
        await ports.stockQuants.updateQuantBalancesInTx(
          input.transaction,
          input.warehouseId,
          commitmentQuantToDecrement.id,
          {
            quantityOnHand: commitmentQuantToDecrement.quantityOnHand,
            quantityAllocated: commitmentQuantToDecrement.quantityAllocated,
            quantityExpected: nextCommitmentExpected,
            earliestReceiptAt: commitmentQuantToDecrement.earliestReceiptAt,
          },
        ),
      );
    }
    if (commitmentToConsumeId) {
      await ports.expectedCommitments.updateCommitmentStatusInTx(
        input.transaction,
        input.warehouseId,
        commitmentToConsumeId,
        "consumed",
        false,
      );
    }

    const nextCartOnHand = cartQuant.quantityOnHand - input.quantity;
    updatedQuants.push(
      await ports.stockQuants.updateQuantBalancesInTx(
        input.transaction,
        input.warehouseId,
        cartQuant.id,
        {
          quantityOnHand: nextCartOnHand,
          quantityAllocated: 0,
          quantityExpected: 0,
          earliestReceiptAt: computeEarliestReceiptAfterOutflow({
            nextOnHand: nextCartOnHand,
            currentEarliestReceiptAt: cartQuant.earliestReceiptAt,
          }),
        },
      ),
      await ports.stockQuants.updateQuantBalancesInTx(
        input.transaction,
        input.warehouseId,
        binQuant.id,
        {
          quantityOnHand: binQuant.quantityOnHand + input.quantity,
          quantityAllocated: binQuant.quantityAllocated,
          quantityExpected: nextExpected,
          earliestReceiptAt: computeEarliestReceiptOnInflow({
            currentOnHand: binQuant.quantityOnHand,
            currentEarliestReceiptAt: binQuant.earliestReceiptAt,
            incomingEarliestReceiptAt: cartQuant.earliestReceiptAt ?? now,
          }),
        },
      ),
    );
  } else {
    const cartQuant = findQuant("cart_user", input.fromLocationId);
    const currentCartOnHand = cartQuant?.quantityOnHand ?? 0;
    if (!cartQuant || currentCartOnHand < input.quantity) {
      return err(
        createInventoryInsufficientStockError(
          INVENTORY_ERROR_REASONS.INSUFFICIENT_ON_HAND,
          `Requested dispatch quantity (${input.quantity}) exceeds cart balance (${currentCartOnHand}).`,
        ),
      );
    }

    const nextCartOnHand = cartQuant.quantityOnHand - input.quantity;
    updatedQuants.push(
      await ports.stockQuants.updateQuantBalancesInTx(
        input.transaction,
        input.warehouseId,
        cartQuant.id,
        {
          quantityOnHand: nextCartOnHand,
          quantityAllocated: 0,
          quantityExpected: 0,
          earliestReceiptAt: computeEarliestReceiptAfterOutflow({
            nextOnHand: nextCartOnHand,
            currentEarliestReceiptAt: cartQuant.earliestReceiptAt,
          }),
        },
      ),
    );
  }

  const ledgerEntry = await ports.stockLedger.insertEntryInTx(input.transaction, {
    id: ports.generateId(),
    warehouseId: input.warehouseId,
    skuId: sku.id,
    batchId: input.batchId,
    qualityStatus: input.qualityStatus,
    quantity: input.quantity,
    fromLocationType: input.fromLocationType,
    fromLocationId: input.fromLocationId,
    toLocationType: input.toLocationType,
    toLocationId: input.toLocationId,
    movementKind: input.movementKind,
    reasonCode: input.reasonCode ?? null,
    reasonExplanation: input.reasonExplanation ?? null,
    putawayRuleId,
    operationReference:
      operationReference && operationReference.length > 0 ? operationReference : null,
    actorUserId: input.actorUserId,
  });

  return ok({
    updatedQuants,
    ledgerEntryId: ledgerEntry.id,
    ledgerEntry,
  });
}

export async function postVirtualLocationTransferUseCase(
  ports: InventoryAppPorts,
  input: PostVirtualLocationTransferInput,
): Promise<Result<StockMutationOutcome, AppError>> {
  const requiredRole = requiredRoleForMovement(input.movementKind);
  const guard = await requireRoleOnly({
    ports,
    warehouseId: input.warehouseId,
    actorUserId: input.actorUserId,
    allowedRoles: [requiredRole],
    roleErrorMessage: `Role ${requiredRole} is required for ${input.movementKind} transfers.`,
  });
  if (!guard.ok) {
    return guard;
  }

  return ports.runInTransaction((transaction) =>
    postVirtualLocationTransferInTx(ports, {
      ...input,
      transaction,
    }),
  );
}
