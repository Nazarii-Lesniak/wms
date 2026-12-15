import { type AppError, err, ok, type Result } from "@/shared/errors";
import {
  type AllocationMode,
  type AllocationSlice,
  createInventoryConflictError,
  createInventoryInsufficientStockError,
  createInventoryNotFoundError,
  type FefoFifoSelectionOutcome,
  INVENTORY_ERROR_REASONS,
  resolveWarehouseLocalDate,
  type StockQuantLockKey,
  selectFefoFifoSlices,
  sortAndDeduplicateLockKeys,
  validatePositiveIntegerQuantity,
  validationFieldError,
} from "../domain";
import { requireRoleOnly } from "./guards";
import type { InventoryAppPorts, StockQuantRecord } from "./ports";

export interface AllocateStockFefoFifoInTxInput {
  readonly transaction: unknown;
  readonly warehouseId: string;
  readonly skuId: string;
  readonly quantity: number;
  readonly mode: AllocationMode;
}

export interface AllocateStockFefoFifoInput {
  readonly warehouseId: string;
  readonly actorUserId: string;
  readonly skuId: string;
  readonly quantity: number;
  readonly mode: AllocationMode;
}

export interface ReleaseStockAllocationInTxInput {
  readonly transaction: unknown;
  readonly warehouseId: string;
  readonly slices: readonly AllocationSlice[];
}

export interface ReleaseStockAllocationInput {
  readonly warehouseId: string;
  readonly actorUserId: string;
  readonly slices: readonly AllocationSlice[];
}

function quantNaturalKey(key: StockQuantLockKey): string {
  return `${key.locationType}:${key.locationId}:${key.skuId}:${key.batchId ?? "null"}:${key.qualityStatus}`;
}

export async function allocateStockFefoFifoInTx(
  ports: InventoryAppPorts,
  input: AllocateStockFefoFifoInTxInput,
): Promise<Result<FefoFifoSelectionOutcome, AppError>> {
  const quantityResult = validatePositiveIntegerQuantity(input.quantity, "quantity");
  if (!quantityResult.ok) {
    return quantityResult;
  }

  const warehouse = await ports.lockWarehouseForUpdate(input.transaction, input.warehouseId);
  if (!warehouse) {
    return err(createInventoryNotFoundError("Warehouse"));
  }

  const sku = await ports.catalog.findSkuByIdInTx(
    input.transaction,
    input.warehouseId,
    input.skuId,
  );
  if (!sku) {
    return err(createInventoryNotFoundError("SKU"));
  }
  if (!sku.isActive) {
    return err(
      createInventoryConflictError(
        INVENTORY_ERROR_REASONS.SKU_INACTIVE,
        `SKU ${sku.skuCode} is inactive.`,
      ),
    );
  }

  const warehouseLocalToday = resolveWarehouseLocalDate(warehouse.timezone, ports.now());
  const candidates = await ports.stockQuants.listFefoCandidatesInTxForUpdate(
    input.transaction,
    input.warehouseId,
    sku.id,
  );

  const selection = selectFefoFifoSlices({
    skuId: sku.id,
    requestedQuantity: input.quantity,
    mode: input.mode,
    skuRequiresExpiry: sku.requiresExpiry,
    warehouseLocalToday,
    candidates,
  });
  if (!selection.ok) {
    return selection;
  }

  if (selection.value.slices.length > 0) {
    const keys: StockQuantLockKey[] = sortAndDeduplicateLockKeys(
      selection.value.slices.map((slice) => ({
        locationId: slice.binId,
        locationType: "bin",
        skuId: slice.skuId,
        batchId: slice.batchId,
        qualityStatus: slice.qualityStatus,
      })),
    );

    const quantByKey = new Map<string, StockQuantRecord>();
    for (const key of keys) {
      const quant = await ports.stockQuants.lockQuantByNaturalKeyIfExistsInTx(
        input.transaction,
        input.warehouseId,
        key,
      );
      if (quant) {
        quantByKey.set(quantNaturalKey(key), quant);
      }
    }

    const projectedAllocatedByKey = new Map<string, number>();
    const pendingUpdates: Array<{
      readonly naturalKey: string;
      readonly quant: StockQuantRecord;
      readonly nextAllocated: number;
    }> = [];

    for (const slice of selection.value.slices) {
      const naturalKeyString = quantNaturalKey({
        locationId: slice.binId,
        locationType: "bin",
        skuId: slice.skuId,
        batchId: slice.batchId,
        qualityStatus: slice.qualityStatus,
      });
      const quant = quantByKey.get(naturalKeyString);
      if (!quant) {
        return err(createInventoryNotFoundError("Stock quant"));
      }
      const currentAllocated =
        projectedAllocatedByKey.get(naturalKeyString) ?? quant.quantityAllocated;
      const nextAllocated = currentAllocated + slice.quantity;
      if (nextAllocated > quant.quantityOnHand) {
        return err(
          createInventoryInsufficientStockError(
            INVENTORY_ERROR_REASONS.INSUFFICIENT_ELIGIBLE_STOCK,
            "Concurrent allocation exhausted available stock.",
          ),
        );
      }
      projectedAllocatedByKey.set(naturalKeyString, nextAllocated);
      pendingUpdates.push({ naturalKey: naturalKeyString, quant, nextAllocated });
    }

    for (const update of pendingUpdates) {
      const latestQuant = quantByKey.get(update.naturalKey) ?? update.quant;
      const updated = await ports.stockQuants.updateQuantBalancesInTx(
        input.transaction,
        input.warehouseId,
        latestQuant.id,
        {
          quantityOnHand: latestQuant.quantityOnHand,
          quantityAllocated: update.nextAllocated,
          quantityExpected: latestQuant.quantityExpected,
          earliestReceiptAt: latestQuant.earliestReceiptAt,
        },
      );
      quantByKey.set(update.naturalKey, updated);
    }
  }

  return ok(selection.value);
}

export async function allocateStockFefoFifoUseCase(
  ports: InventoryAppPorts,
  input: AllocateStockFefoFifoInput,
): Promise<Result<FefoFifoSelectionOutcome, AppError>> {
  const guard = await requireRoleOnly({
    ports,
    warehouseId: input.warehouseId,
    actorUserId: input.actorUserId,
    allowedRoles: ["wms_operator"],
    roleErrorMessage: "Only WMS Operator / Dispatcher can invoke FEFO/FIFO allocation.",
  });
  if (!guard.ok) {
    return guard;
  }

  return ports.runInTransaction((transaction) =>
    allocateStockFefoFifoInTx(ports, {
      transaction,
      warehouseId: input.warehouseId,
      skuId: input.skuId,
      quantity: input.quantity,
      mode: input.mode,
    }),
  );
}

export async function releaseStockAllocationInTx(
  ports: InventoryAppPorts,
  input: ReleaseStockAllocationInTxInput,
): Promise<
  Result<
    { readonly releasedCount: number; readonly releasedSlices: readonly AllocationSlice[] },
    AppError
  >
> {
  if (input.slices.length === 0) {
    return validationFieldError("slices", "At least one allocation slice is required to release.");
  }

  const aggregated = new Map<string, { readonly key: StockQuantLockKey; quantity: number }>();
  for (const slice of input.slices) {
    const quantityResult = validatePositiveIntegerQuantity(slice.quantity, "slice.quantity");
    if (!quantityResult.ok) {
      return quantityResult;
    }
    const key: StockQuantLockKey = {
      locationId: slice.binId,
      locationType: "bin",
      skuId: slice.skuId,
      batchId: slice.batchId,
      qualityStatus: slice.qualityStatus,
    };
    const k = quantNaturalKey(key);
    const existing = aggregated.get(k);
    if (existing) {
      existing.quantity += slice.quantity;
    } else {
      aggregated.set(k, { key, quantity: slice.quantity });
    }
  }

  const sortedKeys = sortAndDeduplicateLockKeys([...aggregated.values()].map((item) => item.key));
  const quantByKey = new Map<string, StockQuantRecord>();
  for (const key of sortedKeys) {
    const quant = await ports.stockQuants.lockQuantByNaturalKeyIfExistsInTx(
      input.transaction,
      input.warehouseId,
      key,
    );
    if (quant) {
      quantByKey.set(quantNaturalKey(key), quant);
    }
  }

  // Validate all release slices before mutating any Stock Quant to guarantee atomicity.
  for (const [k, item] of aggregated.entries()) {
    const quant = quantByKey.get(k);
    if (!quant || item.quantity > quant.quantityAllocated) {
      return err(
        createInventoryInsufficientStockError(
          INVENTORY_ERROR_REASONS.INSUFFICIENT_ALLOCATED_FOR_RELEASE,
          `Release quantity (${item.quantity}) exceeds allocated stock (${quant?.quantityAllocated ?? 0}) for bin ${item.key.locationId}.`,
          {
            binId: item.key.locationId,
            skuId: item.key.skuId,
            requestedRelease: item.quantity,
            allocatedQuantity: quant?.quantityAllocated ?? 0,
          },
        ),
      );
    }
  }

  for (const [k, item] of aggregated.entries()) {
    const quant = quantByKey.get(k);
    if (!quant) {
      continue;
    }
    await ports.stockQuants.updateQuantBalancesInTx(
      input.transaction,
      input.warehouseId,
      quant.id,
      {
        quantityOnHand: quant.quantityOnHand,
        quantityAllocated: quant.quantityAllocated - item.quantity,
        quantityExpected: quant.quantityExpected,
        earliestReceiptAt: quant.earliestReceiptAt,
      },
    );
  }

  return ok({ releasedCount: input.slices.length, releasedSlices: input.slices });
}

export async function releaseStockAllocationUseCase(
  ports: InventoryAppPorts,
  input: ReleaseStockAllocationInput,
): Promise<
  Result<
    { readonly releasedCount: number; readonly releasedSlices: readonly AllocationSlice[] },
    AppError
  >
> {
  const guard = await requireRoleOnly({
    ports,
    warehouseId: input.warehouseId,
    actorUserId: input.actorUserId,
    allowedRoles: ["wms_operator"],
    roleErrorMessage: "Only WMS Operator / Dispatcher can release FEFO/FIFO allocations.",
  });
  if (!guard.ok) {
    return guard;
  }

  return ports.runInTransaction((transaction) =>
    releaseStockAllocationInTx(ports, {
      transaction,
      warehouseId: input.warehouseId,
      slices: input.slices,
    }),
  );
}
