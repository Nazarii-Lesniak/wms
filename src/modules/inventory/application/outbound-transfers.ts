import { type AppError, err, ok, type Result } from "@/shared/errors";
import {
  computeEarliestReceiptAfterOutflow,
  computeEarliestReceiptOnInflow,
  createInventoryConflictError,
  createInventoryFrozenError,
  createInventoryInsufficientStockError,
  createInventoryNotFoundError,
  INVENTORY_ERROR_REASONS,
  type ReasonCode,
  type StockQuantLockKey,
  sortAndDeduplicateLockKeys,
  validateAdjustmentReason,
  validatePositiveIntegerQuantity,
  validateQuantBalanceWithinInt4,
} from "../domain";
import { validateActiveSkuAndBatchInTx } from "./guards";
import type { StockMutationOutcome } from "./lost-and-found-use-cases";
import type { InventoryAppPorts } from "./ports";

export interface TransferAllocatedToCartInTxInput {
  readonly transaction: unknown;
  readonly warehouseId: string;
  readonly actorUserId: string;
  readonly sourceBinId: string;
  readonly skuId: string;
  readonly batchId: string | null;
  readonly quantity: number;
  readonly operationReference?: string | null;
  readonly allowedSourceZoneTypes?: readonly ("storage" | "packing" | "expedition")[];
}

export interface TransferCartToStagingBinInTxInput {
  readonly transaction: unknown;
  readonly warehouseId: string;
  readonly actorUserId: string;
  readonly cartUserId: string;
  readonly destinationBinId: string;
  readonly skuId: string;
  readonly batchId: string | null;
  readonly quantity: number;
  readonly operationReference?: string | null;
}

export interface TransferStagingBinToStagingBinInTxInput {
  readonly transaction: unknown;
  readonly warehouseId: string;
  readonly actorUserId: string;
  readonly sourceBinId: string;
  readonly destinationBinId: string;
  readonly skuId: string;
  readonly batchId: string | null;
  readonly quantity: number;
  readonly operationReference?: string | null;
}

export interface DispatchFromExpeditionBinInTxInput {
  readonly transaction: unknown;
  readonly warehouseId: string;
  readonly actorUserId: string;
  readonly expeditionBinId: string;
  readonly skuId: string;
  readonly batchId: string | null;
  readonly quantity: number;
  readonly operationReference?: string | null;
}

export interface TransferBetweenVirtualCartsInTxInput {
  readonly transaction: unknown;
  readonly warehouseId: string;
  readonly actorUserId: string;
  readonly fromCartUserId: string;
  readonly toCartUserId: string;
  readonly skuId: string;
  readonly batchId: string | null;
  readonly quantity: number;
  readonly reasonCode: "outbound_cart_handoff" | "outbound_pick_reclaim" | "other";
  readonly reasonExplanation?: string | null;
  readonly operationReference?: string | null;
}

export interface WriteOffAllocatedShortageInTxInput {
  readonly transaction: unknown;
  readonly warehouseId: string;
  readonly actorUserId: string;
  readonly binId: string;
  readonly skuId: string;
  readonly batchId: string | null;
  readonly quantity: number;
  readonly reasonCode: ReasonCode;
  readonly reasonExplanation: string | null;
  readonly operationReference?: string | null;
}

export interface MoveAllocatedToQuarantineInTxInput {
  readonly transaction: unknown;
  readonly warehouseId: string;
  readonly actorUserId: string;
  readonly sourceLocationType: "bin" | "cart_user";
  readonly sourceLocationId: string;
  readonly quarantineBinId: string;
  readonly skuId: string;
  readonly batchId: string | null;
  readonly qualityStatus: "defect" | "quarantine";
  readonly quantity: number;
  readonly reasonCode: ReasonCode;
  readonly reasonExplanation: string | null;
  readonly operationReference?: string | null;
}

async function lockActiveUnfrozenBinInTx(
  ports: InventoryAppPorts,
  transaction: unknown,
  warehouseId: string,
  binId: string,
  expectedZoneTypes?: readonly string[],
) {
  const bin = await ports.topology.findBinByIdInTxForUpdate(transaction, warehouseId, binId);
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
      createInventoryFrozenError(`Bin ${bin.canonicalAddress} is under Soft Freeze.`, {
        binId: bin.id,
      }),
    );
  }
  if (expectedZoneTypes && !expectedZoneTypes.includes(bin.zoneType)) {
    return err(
      createInventoryConflictError(
        INVENTORY_ERROR_REASONS.DESTINATION_ZONE_FORBIDDEN,
        `Bin ${bin.canonicalAddress} has zone type '${bin.zoneType}' (expected ${expectedZoneTypes.join(" or ")}).`,
      ),
    );
  }
  return ok(bin);
}

export async function transferAllocatedToCartInTxUseCase(
  ports: InventoryAppPorts,
  input: TransferAllocatedToCartInTxInput,
): Promise<Result<StockMutationOutcome, AppError>> {
  const quantityCheck = validatePositiveIntegerQuantity(input.quantity, "quantity");
  if (!quantityCheck.ok) return quantityCheck;

  const warehouse = await ports.lockWarehouseForUpdate(input.transaction, input.warehouseId);
  if (!warehouse) return err(createInventoryNotFoundError("Warehouse"));

  const sourceBinResult = await lockActiveUnfrozenBinInTx(
    ports,
    input.transaction,
    input.warehouseId,
    input.sourceBinId,
    input.allowedSourceZoneTypes ?? ["storage"],
  );
  if (!sourceBinResult.ok) return sourceBinResult;

  const skuBatch = await validateActiveSkuAndBatchInTx({
    ports,
    transaction: input.transaction,
    warehouseId: input.warehouseId,
    skuId: input.skuId,
    batchId: input.batchId,
  });
  if (!skuBatch.ok) return skuBatch;

  const keys: StockQuantLockKey[] = sortAndDeduplicateLockKeys([
    {
      locationType: "bin",
      locationId: input.sourceBinId,
      skuId: input.skuId,
      batchId: input.batchId,
      qualityStatus: "good",
    },
    {
      locationType: "cart_user",
      locationId: input.actorUserId,
      skuId: input.skuId,
      batchId: input.batchId,
      qualityStatus: "good",
    },
  ]);

  const lockedQuants = await ports.stockQuants.ensureAndLockQuantsInTx(
    input.transaction,
    input.warehouseId,
    keys,
  );
  const sourceQuant = lockedQuants.find((q) => q.locationType === "bin");
  const cartQuant = lockedQuants.find((q) => q.locationType === "cart_user");
  if (!sourceQuant || !cartQuant) {
    return err(
      createInventoryInsufficientStockError(
        INVENTORY_ERROR_REASONS.INSUFFICIENT_ELIGIBLE_STOCK,
        "Required stock quant missing.",
      ),
    );
  }
  if (
    sourceQuant.quantityAllocated < input.quantity ||
    sourceQuant.quantityOnHand < input.quantity
  ) {
    return err(
      createInventoryInsufficientStockError(
        INVENTORY_ERROR_REASONS.INSUFFICIENT_ELIGIBLE_STOCK,
        `Source bin holds ${sourceQuant.quantityAllocated} allocated units; cannot pick ${input.quantity}.`,
      ),
    );
  }

  const nextSourceOnHand = sourceQuant.quantityOnHand - input.quantity;
  const nextSourceAllocated = sourceQuant.quantityAllocated - input.quantity;
  const nextCartOnHand = cartQuant.quantityOnHand + input.quantity;
  const int4Check = validateQuantBalanceWithinInt4(nextCartOnHand, "quantity_on_hand");
  if (!int4Check.ok) return int4Check;

  const incomingReceiptAt = sourceQuant.earliestReceiptAt ?? ports.now();
  const updatedSource = await ports.stockQuants.updateQuantBalancesInTx(
    input.transaction,
    input.warehouseId,
    sourceQuant.id,
    {
      quantityOnHand: nextSourceOnHand,
      quantityAllocated: nextSourceAllocated,
      quantityExpected: sourceQuant.quantityExpected,
      earliestReceiptAt: computeEarliestReceiptAfterOutflow({
        nextOnHand: nextSourceOnHand,
        currentEarliestReceiptAt: sourceQuant.earliestReceiptAt,
      }),
    },
  );
  const updatedCart = await ports.stockQuants.updateQuantBalancesInTx(
    input.transaction,
    input.warehouseId,
    cartQuant.id,
    {
      quantityOnHand: nextCartOnHand,
      quantityAllocated: 0,
      quantityExpected: 0,
      earliestReceiptAt: computeEarliestReceiptOnInflow({
        currentOnHand: cartQuant.quantityOnHand,
        currentEarliestReceiptAt: cartQuant.earliestReceiptAt,
        incomingEarliestReceiptAt: incomingReceiptAt,
      }),
    },
  );

  const ledgerEntry = await ports.stockLedger.insertEntryInTx(input.transaction, {
    id: ports.generateId(),
    warehouseId: input.warehouseId,
    skuId: input.skuId,
    batchId: input.batchId,
    qualityStatus: "good",
    quantity: input.quantity,
    fromLocationType: "bin",
    fromLocationId: input.sourceBinId,
    toLocationType: "cart_user",
    toLocationId: input.actorUserId,
    movementKind: "pick",
    reasonCode: null,
    reasonExplanation: null,
    putawayRuleId: null,
    operationReference: input.operationReference ?? null,
    actorUserId: input.actorUserId,
  });

  return ok({
    updatedQuants: [updatedSource, updatedCart],
    ledgerEntryId: ledgerEntry.id,
    ledgerEntry,
  });
}

export async function transferCartToStagingBinInTxUseCase(
  ports: InventoryAppPorts,
  input: TransferCartToStagingBinInTxInput,
): Promise<Result<StockMutationOutcome, AppError>> {
  const quantityCheck = validatePositiveIntegerQuantity(input.quantity, "quantity");
  if (!quantityCheck.ok) return quantityCheck;

  const warehouse = await ports.lockWarehouseForUpdate(input.transaction, input.warehouseId);
  if (!warehouse) return err(createInventoryNotFoundError("Warehouse"));

  const destinationBinResult = await lockActiveUnfrozenBinInTx(
    ports,
    input.transaction,
    input.warehouseId,
    input.destinationBinId,
    ["packing", "expedition"],
  );
  if (!destinationBinResult.ok) return destinationBinResult;

  const keys: StockQuantLockKey[] = sortAndDeduplicateLockKeys([
    {
      locationType: "cart_user",
      locationId: input.cartUserId,
      skuId: input.skuId,
      batchId: input.batchId,
      qualityStatus: "good",
    },
    {
      locationType: "bin",
      locationId: input.destinationBinId,
      skuId: input.skuId,
      batchId: input.batchId,
      qualityStatus: "good",
    },
  ]);

  const lockedQuants = await ports.stockQuants.ensureAndLockQuantsInTx(
    input.transaction,
    input.warehouseId,
    keys,
  );
  const cartQuant = lockedQuants.find((q) => q.locationType === "cart_user");
  const destQuant = lockedQuants.find((q) => q.locationType === "bin");
  if (!cartQuant || !destQuant) {
    return err(
      createInventoryInsufficientStockError(
        INVENTORY_ERROR_REASONS.INSUFFICIENT_ELIGIBLE_STOCK,
        "Cart stock quant missing.",
      ),
    );
  }
  if (cartQuant.quantityOnHand < input.quantity) {
    return err(
      createInventoryInsufficientStockError(
        INVENTORY_ERROR_REASONS.INSUFFICIENT_ON_HAND,
        `Worker cart holds ${cartQuant.quantityOnHand} units; cannot stage ${input.quantity}.`,
      ),
    );
  }

  const nextCartOnHand = cartQuant.quantityOnHand - input.quantity;
  const nextDestOnHand = destQuant.quantityOnHand + input.quantity;
  const nextDestAllocated = destQuant.quantityAllocated + input.quantity;
  const int4Check = validateQuantBalanceWithinInt4(nextDestOnHand, "quantity_on_hand");
  if (!int4Check.ok) return int4Check;

  const incomingReceiptAt = cartQuant.earliestReceiptAt ?? ports.now();
  const updatedCart = await ports.stockQuants.updateQuantBalancesInTx(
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
  );
  const updatedDest = await ports.stockQuants.updateQuantBalancesInTx(
    input.transaction,
    input.warehouseId,
    destQuant.id,
    {
      quantityOnHand: nextDestOnHand,
      quantityAllocated: nextDestAllocated,
      quantityExpected: destQuant.quantityExpected,
      earliestReceiptAt: computeEarliestReceiptOnInflow({
        currentOnHand: destQuant.quantityOnHand,
        currentEarliestReceiptAt: destQuant.earliestReceiptAt,
        incomingEarliestReceiptAt: incomingReceiptAt,
      }),
    },
  );

  const ledgerEntry = await ports.stockLedger.insertEntryInTx(input.transaction, {
    id: ports.generateId(),
    warehouseId: input.warehouseId,
    skuId: input.skuId,
    batchId: input.batchId,
    qualityStatus: "good",
    quantity: input.quantity,
    fromLocationType: "cart_user",
    fromLocationId: input.cartUserId,
    toLocationType: "bin",
    toLocationId: input.destinationBinId,
    movementKind: "pick",
    reasonCode: null,
    reasonExplanation: null,
    putawayRuleId: null,
    operationReference: input.operationReference ?? null,
    actorUserId: input.actorUserId,
  });

  return ok({
    updatedQuants: [updatedCart, updatedDest],
    ledgerEntryId: ledgerEntry.id,
    ledgerEntry,
  });
}

export async function transferStagingBinToStagingBinInTxUseCase(
  ports: InventoryAppPorts,
  input: TransferStagingBinToStagingBinInTxInput,
): Promise<Result<StockMutationOutcome, AppError>> {
  const quantityCheck = validatePositiveIntegerQuantity(input.quantity, "quantity");
  if (!quantityCheck.ok) return quantityCheck;
  if (input.sourceBinId === input.destinationBinId) {
    return err(
      createInventoryConflictError(
        INVENTORY_ERROR_REASONS.SAME_SOURCE_AND_DESTINATION,
        "Source and destination staging bins must differ.",
      ),
    );
  }

  const warehouse = await ports.lockWarehouseForUpdate(input.transaction, input.warehouseId);
  if (!warehouse) return err(createInventoryNotFoundError("Warehouse"));

  // Lock both bins in ascending UUID order to prevent AB-BA deadlocks (ADR-0003).
  const orderedBinIds = [input.sourceBinId, input.destinationBinId].sort();
  for (const binId of orderedBinIds) {
    const binResult = await lockActiveUnfrozenBinInTx(
      ports,
      input.transaction,
      input.warehouseId,
      binId,
      ["packing", "expedition"],
    );
    if (!binResult.ok) return binResult;
  }

  const keys = sortAndDeduplicateLockKeys([
    {
      locationType: "bin",
      locationId: input.sourceBinId,
      skuId: input.skuId,
      batchId: input.batchId,
      qualityStatus: "good",
    },
    {
      locationType: "bin",
      locationId: input.destinationBinId,
      skuId: input.skuId,
      batchId: input.batchId,
      qualityStatus: "good",
    },
  ]);

  const lockedQuants = await ports.stockQuants.ensureAndLockQuantsInTx(
    input.transaction,
    input.warehouseId,
    keys,
  );
  const sourceQuant = lockedQuants.find((q) => q.locationId === input.sourceBinId);
  const destQuant = lockedQuants.find((q) => q.locationId === input.destinationBinId);
  if (!sourceQuant || !destQuant) {
    return err(
      createInventoryInsufficientStockError(
        INVENTORY_ERROR_REASONS.INSUFFICIENT_ELIGIBLE_STOCK,
        "Staging bin quant missing.",
      ),
    );
  }
  if (
    sourceQuant.quantityAllocated < input.quantity ||
    sourceQuant.quantityOnHand < input.quantity
  ) {
    return err(
      createInventoryInsufficientStockError(
        INVENTORY_ERROR_REASONS.INSUFFICIENT_ELIGIBLE_STOCK,
        `Source staging bin has ${sourceQuant.quantityAllocated} allocated units; cannot move ${input.quantity}.`,
      ),
    );
  }

  const nextSourceOnHand = sourceQuant.quantityOnHand - input.quantity;
  const nextSourceAllocated = sourceQuant.quantityAllocated - input.quantity;
  const nextDestOnHand = destQuant.quantityOnHand + input.quantity;
  const nextDestAllocated = destQuant.quantityAllocated + input.quantity;
  const int4Check = validateQuantBalanceWithinInt4(nextDestOnHand, "quantity_on_hand");
  if (!int4Check.ok) return int4Check;

  const incomingReceiptAt = sourceQuant.earliestReceiptAt ?? ports.now();
  const updatedSource = await ports.stockQuants.updateQuantBalancesInTx(
    input.transaction,
    input.warehouseId,
    sourceQuant.id,
    {
      quantityOnHand: nextSourceOnHand,
      quantityAllocated: nextSourceAllocated,
      quantityExpected: sourceQuant.quantityExpected,
      earliestReceiptAt: computeEarliestReceiptAfterOutflow({
        nextOnHand: nextSourceOnHand,
        currentEarliestReceiptAt: sourceQuant.earliestReceiptAt,
      }),
    },
  );
  const updatedDest = await ports.stockQuants.updateQuantBalancesInTx(
    input.transaction,
    input.warehouseId,
    destQuant.id,
    {
      quantityOnHand: nextDestOnHand,
      quantityAllocated: nextDestAllocated,
      quantityExpected: destQuant.quantityExpected,
      earliestReceiptAt: computeEarliestReceiptOnInflow({
        currentOnHand: destQuant.quantityOnHand,
        currentEarliestReceiptAt: destQuant.earliestReceiptAt,
        incomingEarliestReceiptAt: incomingReceiptAt,
      }),
    },
  );

  const ledgerEntry = await ports.stockLedger.insertEntryInTx(input.transaction, {
    id: ports.generateId(),
    warehouseId: input.warehouseId,
    skuId: input.skuId,
    batchId: input.batchId,
    qualityStatus: "good",
    quantity: input.quantity,
    fromLocationType: "bin",
    fromLocationId: input.sourceBinId,
    toLocationType: "bin",
    toLocationId: input.destinationBinId,
    movementKind: "pick",
    reasonCode: null,
    reasonExplanation: null,
    putawayRuleId: null,
    operationReference: input.operationReference ?? null,
    actorUserId: input.actorUserId,
  });

  return ok({
    updatedQuants: [updatedSource, updatedDest],
    ledgerEntryId: ledgerEntry.id,
    ledgerEntry,
  });
}

export async function dispatchFromExpeditionBinInTxUseCase(
  ports: InventoryAppPorts,
  input: DispatchFromExpeditionBinInTxInput,
): Promise<Result<StockMutationOutcome, AppError>> {
  const quantityCheck = validatePositiveIntegerQuantity(input.quantity, "quantity");
  if (!quantityCheck.ok) return quantityCheck;

  const warehouse = await ports.lockWarehouseForUpdate(input.transaction, input.warehouseId);
  if (!warehouse) return err(createInventoryNotFoundError("Warehouse"));

  const expBinResult = await lockActiveUnfrozenBinInTx(
    ports,
    input.transaction,
    input.warehouseId,
    input.expeditionBinId,
    ["expedition"],
  );
  if (!expBinResult.ok) return expBinResult;

  const [expQuant] = await ports.stockQuants.ensureAndLockQuantsInTx(
    input.transaction,
    input.warehouseId,
    [
      {
        locationType: "bin",
        locationId: input.expeditionBinId,
        skuId: input.skuId,
        batchId: input.batchId,
        qualityStatus: "good",
      },
    ],
  );
  if (!expQuant) {
    return err(
      createInventoryInsufficientStockError(
        INVENTORY_ERROR_REASONS.INSUFFICIENT_ELIGIBLE_STOCK,
        "Expedition bin quant missing.",
      ),
    );
  }
  if (expQuant.quantityAllocated < input.quantity || expQuant.quantityOnHand < input.quantity) {
    return err(
      createInventoryInsufficientStockError(
        INVENTORY_ERROR_REASONS.INSUFFICIENT_ELIGIBLE_STOCK,
        `Expedition bin holds ${expQuant.quantityAllocated} allocated units; cannot dispatch ${input.quantity}.`,
      ),
    );
  }

  const nextOnHand = expQuant.quantityOnHand - input.quantity;
  const nextAllocated = expQuant.quantityAllocated - input.quantity;
  const updatedQuant = await ports.stockQuants.updateQuantBalancesInTx(
    input.transaction,
    input.warehouseId,
    expQuant.id,
    {
      quantityOnHand: nextOnHand,
      quantityAllocated: nextAllocated,
      quantityExpected: expQuant.quantityExpected,
      earliestReceiptAt: computeEarliestReceiptAfterOutflow({
        nextOnHand,
        currentEarliestReceiptAt: expQuant.earliestReceiptAt,
      }),
    },
  );

  const ledgerEntry = await ports.stockLedger.insertEntryInTx(input.transaction, {
    id: ports.generateId(),
    warehouseId: input.warehouseId,
    skuId: input.skuId,
    batchId: input.batchId,
    qualityStatus: "good",
    quantity: input.quantity,
    fromLocationType: "bin",
    fromLocationId: input.expeditionBinId,
    toLocationType: "shipped",
    toLocationId: null,
    movementKind: "dispatch",
    reasonCode: null,
    reasonExplanation: null,
    putawayRuleId: null,
    operationReference: input.operationReference ?? null,
    actorUserId: input.actorUserId,
  });

  return ok({ updatedQuants: [updatedQuant], ledgerEntryId: ledgerEntry.id, ledgerEntry });
}

export async function transferBetweenVirtualCartsInTxUseCase(
  ports: InventoryAppPorts,
  input: TransferBetweenVirtualCartsInTxInput,
): Promise<Result<StockMutationOutcome, AppError>> {
  const quantityCheck = validatePositiveIntegerQuantity(input.quantity, "quantity");
  if (!quantityCheck.ok) return quantityCheck;
  if (input.fromCartUserId === input.toCartUserId) {
    return err(
      createInventoryConflictError(
        INVENTORY_ERROR_REASONS.SAME_SOURCE_AND_DESTINATION,
        "Source and destination worker carts must differ.",
      ),
    );
  }
  const reasonCheck = validateAdjustmentReason(input.reasonCode, input.reasonExplanation ?? null);
  if (!reasonCheck.ok) return reasonCheck;

  const warehouse = await ports.lockWarehouseForUpdate(input.transaction, input.warehouseId);
  if (!warehouse) return err(createInventoryNotFoundError("Warehouse"));

  const keys = sortAndDeduplicateLockKeys([
    {
      locationType: "cart_user",
      locationId: input.fromCartUserId,
      skuId: input.skuId,
      batchId: input.batchId,
      qualityStatus: "good",
    },
    {
      locationType: "cart_user",
      locationId: input.toCartUserId,
      skuId: input.skuId,
      batchId: input.batchId,
      qualityStatus: "good",
    },
  ]);
  const lockedQuants = await ports.stockQuants.ensureAndLockQuantsInTx(
    input.transaction,
    input.warehouseId,
    keys,
  );
  const fromQuant = lockedQuants.find((q) => q.locationId === input.fromCartUserId);
  const toQuant = lockedQuants.find((q) => q.locationId === input.toCartUserId);
  if (!fromQuant || !toQuant || fromQuant.quantityOnHand < input.quantity) {
    return err(
      createInventoryInsufficientStockError(
        INVENTORY_ERROR_REASONS.INSUFFICIENT_ON_HAND,
        "Source cart lacks sufficient stock for handoff.",
      ),
    );
  }

  const nextFromOnHand = fromQuant.quantityOnHand - input.quantity;
  const nextToOnHand = toQuant.quantityOnHand + input.quantity;
  const int4Check = validateQuantBalanceWithinInt4(nextToOnHand, "quantity_on_hand");
  if (!int4Check.ok) return int4Check;

  const incomingReceiptAt = fromQuant.earliestReceiptAt ?? ports.now();
  const updatedFrom = await ports.stockQuants.updateQuantBalancesInTx(
    input.transaction,
    input.warehouseId,
    fromQuant.id,
    {
      quantityOnHand: nextFromOnHand,
      quantityAllocated: 0,
      quantityExpected: 0,
      earliestReceiptAt: computeEarliestReceiptAfterOutflow({
        nextOnHand: nextFromOnHand,
        currentEarliestReceiptAt: fromQuant.earliestReceiptAt,
      }),
    },
  );
  const updatedTo = await ports.stockQuants.updateQuantBalancesInTx(
    input.transaction,
    input.warehouseId,
    toQuant.id,
    {
      quantityOnHand: nextToOnHand,
      quantityAllocated: 0,
      quantityExpected: 0,
      earliestReceiptAt: computeEarliestReceiptOnInflow({
        currentOnHand: toQuant.quantityOnHand,
        currentEarliestReceiptAt: toQuant.earliestReceiptAt,
        incomingEarliestReceiptAt: incomingReceiptAt,
      }),
    },
  );

  const ledgerEntry = await ports.stockLedger.insertEntryInTx(input.transaction, {
    id: ports.generateId(),
    warehouseId: input.warehouseId,
    skuId: input.skuId,
    batchId: input.batchId,
    qualityStatus: "good",
    quantity: input.quantity,
    fromLocationType: "cart_user",
    fromLocationId: input.fromCartUserId,
    toLocationType: "cart_user",
    toLocationId: input.toCartUserId,
    movementKind: "pick",
    reasonCode: reasonCheck.value.reasonCode,
    reasonExplanation: reasonCheck.value.reasonExplanation,
    putawayRuleId: null,
    operationReference: input.operationReference ?? null,
    actorUserId: input.actorUserId,
  });

  return ok({
    updatedQuants: [updatedFrom, updatedTo],
    ledgerEntryId: ledgerEntry.id,
    ledgerEntry,
  });
}

export async function writeOffAllocatedShortageInTxUseCase(
  ports: InventoryAppPorts,
  input: WriteOffAllocatedShortageInTxInput,
): Promise<Result<StockMutationOutcome, AppError>> {
  const quantityCheck = validatePositiveIntegerQuantity(input.quantity, "quantity");
  if (!quantityCheck.ok) return quantityCheck;
  const reasonCheck = validateAdjustmentReason(input.reasonCode, input.reasonExplanation);
  if (!reasonCheck.ok) return reasonCheck;

  const warehouse = await ports.lockWarehouseForUpdate(input.transaction, input.warehouseId);
  if (!warehouse) return err(createInventoryNotFoundError("Warehouse"));

  const [binQuant] = await ports.stockQuants.ensureAndLockQuantsInTx(
    input.transaction,
    input.warehouseId,
    [
      {
        locationType: "bin",
        locationId: input.binId,
        skuId: input.skuId,
        batchId: input.batchId,
        qualityStatus: "good",
      },
    ],
  );
  if (
    !binQuant ||
    binQuant.quantityAllocated < input.quantity ||
    binQuant.quantityOnHand < input.quantity
  ) {
    return err(
      createInventoryInsufficientStockError(
        INVENTORY_ERROR_REASONS.INSUFFICIENT_ELIGIBLE_STOCK,
        "Bin lacks sufficient allocated stock for shortage write-off.",
      ),
    );
  }

  const nextOnHand = binQuant.quantityOnHand - input.quantity;
  const nextAllocated = binQuant.quantityAllocated - input.quantity;
  const updatedQuant = await ports.stockQuants.updateQuantBalancesInTx(
    input.transaction,
    input.warehouseId,
    binQuant.id,
    {
      quantityOnHand: nextOnHand,
      quantityAllocated: nextAllocated,
      quantityExpected: binQuant.quantityExpected,
      earliestReceiptAt: computeEarliestReceiptAfterOutflow({
        nextOnHand,
        currentEarliestReceiptAt: binQuant.earliestReceiptAt,
      }),
    },
  );

  const ledgerEntry = await ports.stockLedger.insertEntryInTx(input.transaction, {
    id: ports.generateId(),
    warehouseId: input.warehouseId,
    skuId: input.skuId,
    batchId: input.batchId,
    qualityStatus: "good",
    quantity: input.quantity,
    fromLocationType: "bin",
    fromLocationId: input.binId,
    toLocationType: "lost_and_found",
    toLocationId: null,
    movementKind: "adjustment",
    reasonCode: reasonCheck.value.reasonCode,
    reasonExplanation: reasonCheck.value.reasonExplanation,
    putawayRuleId: null,
    operationReference: input.operationReference ?? null,
    actorUserId: input.actorUserId,
  });

  return ok({ updatedQuants: [updatedQuant], ledgerEntryId: ledgerEntry.id, ledgerEntry });
}

export async function moveAllocatedToQuarantineInTxUseCase(
  ports: InventoryAppPorts,
  input: MoveAllocatedToQuarantineInTxInput,
): Promise<Result<StockMutationOutcome, AppError>> {
  const quantityCheck = validatePositiveIntegerQuantity(input.quantity, "quantity");
  if (!quantityCheck.ok) return quantityCheck;
  const reasonCheck = validateAdjustmentReason(input.reasonCode, input.reasonExplanation);
  if (!reasonCheck.ok) return reasonCheck;

  const warehouse = await ports.lockWarehouseForUpdate(input.transaction, input.warehouseId);
  if (!warehouse) return err(createInventoryNotFoundError("Warehouse"));

  const quarBinResult = await lockActiveUnfrozenBinInTx(
    ports,
    input.transaction,
    input.warehouseId,
    input.quarantineBinId,
    ["quarantine"],
  );
  if (!quarBinResult.ok) return quarBinResult;

  const keys = sortAndDeduplicateLockKeys([
    {
      locationType: input.sourceLocationType,
      locationId: input.sourceLocationId,
      skuId: input.skuId,
      batchId: input.batchId,
      qualityStatus: "good",
    },
    {
      locationType: "bin",
      locationId: input.quarantineBinId,
      skuId: input.skuId,
      batchId: input.batchId,
      qualityStatus: input.qualityStatus,
    },
  ]);

  const lockedQuants = await ports.stockQuants.ensureAndLockQuantsInTx(
    input.transaction,
    input.warehouseId,
    keys,
  );
  const sourceQuant = lockedQuants.find(
    (q) =>
      q.locationType === input.sourceLocationType &&
      q.locationId === input.sourceLocationId &&
      q.qualityStatus === "good",
  );
  const quarQuant = lockedQuants.find(
    (q) =>
      q.locationType === "bin" &&
      q.locationId === input.quarantineBinId &&
      q.qualityStatus === input.qualityStatus,
  );

  if (!sourceQuant || !quarQuant || sourceQuant.quantityOnHand < input.quantity) {
    return err(
      createInventoryInsufficientStockError(
        INVENTORY_ERROR_REASONS.INSUFFICIENT_ON_HAND,
        "Source location lacks sufficient stock to move to Quarantine.",
      ),
    );
  }
  if (input.sourceLocationType === "bin" && sourceQuant.quantityAllocated < input.quantity) {
    return err(
      createInventoryInsufficientStockError(
        INVENTORY_ERROR_REASONS.INSUFFICIENT_ELIGIBLE_STOCK,
        "Source staging bin lacks sufficient allocated stock to move to Quarantine.",
      ),
    );
  }

  const nextSourceOnHand = sourceQuant.quantityOnHand - input.quantity;
  const nextSourceAllocated =
    input.sourceLocationType === "bin" ? sourceQuant.quantityAllocated - input.quantity : 0;
  const nextQuarOnHand = quarQuant.quantityOnHand + input.quantity;
  const int4Check = validateQuantBalanceWithinInt4(nextQuarOnHand, "quantity_on_hand");
  if (!int4Check.ok) return int4Check;

  const incomingReceiptAt = sourceQuant.earliestReceiptAt ?? ports.now();
  const updatedSource = await ports.stockQuants.updateQuantBalancesInTx(
    input.transaction,
    input.warehouseId,
    sourceQuant.id,
    {
      quantityOnHand: nextSourceOnHand,
      quantityAllocated: nextSourceAllocated,
      quantityExpected: sourceQuant.quantityExpected,
      earliestReceiptAt: computeEarliestReceiptAfterOutflow({
        nextOnHand: nextSourceOnHand,
        currentEarliestReceiptAt: sourceQuant.earliestReceiptAt,
      }),
    },
  );
  const updatedQuar = await ports.stockQuants.updateQuantBalancesInTx(
    input.transaction,
    input.warehouseId,
    quarQuant.id,
    {
      quantityOnHand: nextQuarOnHand,
      quantityAllocated: 0,
      quantityExpected: quarQuant.quantityExpected,
      earliestReceiptAt: computeEarliestReceiptOnInflow({
        currentOnHand: quarQuant.quantityOnHand,
        currentEarliestReceiptAt: quarQuant.earliestReceiptAt,
        incomingEarliestReceiptAt: incomingReceiptAt,
      }),
    },
  );

  const ledgerEntry = await ports.stockLedger.insertEntryInTx(input.transaction, {
    id: ports.generateId(),
    warehouseId: input.warehouseId,
    skuId: input.skuId,
    batchId: input.batchId,
    qualityStatus: input.qualityStatus,
    quantity: input.quantity,
    fromLocationType: input.sourceLocationType,
    fromLocationId: input.sourceLocationId,
    toLocationType: "bin",
    toLocationId: input.quarantineBinId,
    movementKind: "manual_move",
    reasonCode: reasonCheck.value.reasonCode,
    reasonExplanation: reasonCheck.value.reasonExplanation,
    putawayRuleId: null,
    operationReference: input.operationReference ?? null,
    actorUserId: input.actorUserId,
  });

  return ok({
    updatedQuants: [updatedSource, updatedQuar],
    ledgerEntryId: ledgerEntry.id,
    ledgerEntry,
  });
}
