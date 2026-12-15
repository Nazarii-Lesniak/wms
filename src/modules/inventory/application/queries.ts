import { type AppError, err, type Result } from "@/shared/errors";
import {
  type AllocationMode,
  createInventoryConflictError,
  createInventoryNotFoundError,
  type FefoFifoSelectionOutcome,
  INVENTORY_ERROR_REASONS,
  resolveWarehouseLocalDate,
  selectFefoFifoSlices,
  validatePositiveIntegerQuantity,
} from "../domain";
import type { InventoryAppPorts } from "./ports";

export interface PreviewFefoFifoInput {
  readonly warehouseId: string;
  readonly actorUserId: string;
  readonly skuId: string;
  readonly quantity: number;
  readonly mode: AllocationMode;
}

export async function previewFefoFifoAllocationQuery(
  ports: InventoryAppPorts,
  input: PreviewFefoFifoInput,
): Promise<Result<FefoFifoSelectionOutcome, AppError>> {
  const quantityResult = validatePositiveIntegerQuantity(input.quantity, "quantity");
  if (!quantityResult.ok) {
    return quantityResult;
  }

  const memberResult = await ports.requireWarehouseMember(input.actorUserId, input.warehouseId);
  if (!memberResult.ok) {
    return memberResult;
  }

  return ports.runInTransaction(async (transaction) => {
    const sku = await ports.catalog.findSkuByIdInTx(transaction, input.warehouseId, input.skuId);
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

    const warehouseLocalToday = resolveWarehouseLocalDate(memberResult.value.timezone, ports.now());
    const candidates = await ports.stockQuants.listFefoCandidatesReadOnly(
      transaction,
      input.warehouseId,
      sku.id,
    );

    return selectFefoFifoSlices({
      skuId: sku.id,
      requestedQuantity: input.quantity,
      mode: input.mode,
      skuRequiresExpiry: sku.requiresExpiry,
      warehouseLocalToday,
      candidates,
    });
  });
}

export async function executeAuthorizedWarehouseReadQuery<TFilter, TResult>(params: {
  readonly ports: InventoryAppPorts;
  readonly warehouseId: string;
  readonly actorUserId: string;
  readonly runQuery: (warehouseId: string, filters: TFilter) => Promise<TResult>;
  readonly filters: TFilter;
}): Promise<Result<TResult, AppError>> {
  const memberResult = await params.ports.requireWarehouseMember(
    params.actorUserId,
    params.warehouseId,
  );
  if (!memberResult.ok) {
    return memberResult;
  }
  const value = await params.runQuery(params.warehouseId, params.filters);
  return { ok: true, value };
}
