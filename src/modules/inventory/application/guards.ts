import { type AppError, err, ok, type Result } from "@/shared/errors";
import {
  createInventoryConflictError,
  createInventoryForbiddenError,
  createInventoryNotFoundError,
  createInventoryRateLimitError,
  INVENTORY_ERROR_REASONS,
  validationFieldError,
} from "../domain";
import type {
  InventoryAppPorts,
  InventoryBatchRef,
  InventorySkuRef,
  InventoryWarehouseMemberContext,
} from "./ports";

export async function requireRoleAndRateLimit(params: {
  readonly ports: InventoryAppPorts;
  readonly warehouseId: string;
  readonly actorUserId: string;
  readonly allowedRoles: readonly string[];
  readonly roleErrorMessage: string;
}): Promise<Result<InventoryWarehouseMemberContext, AppError>> {
  const memberResult = await params.ports.requireWarehouseMember(
    params.actorUserId,
    params.warehouseId,
  );
  if (!memberResult.ok) {
    return memberResult;
  }
  if (!params.allowedRoles.includes(memberResult.value.activeRole)) {
    return err(createInventoryForbiddenError(params.roleErrorMessage));
  }
  const rateDecision = await params.ports.writeRateLimit.consumeWriteAttempt(
    params.warehouseId,
    params.actorUserId,
    params.ports.now(),
  );
  if (!rateDecision.allowed) {
    return err(createInventoryRateLimitError(rateDecision.retryAfterSeconds));
  }
  return ok(memberResult.value);
}

export async function requireRoleOnly(params: {
  readonly ports: InventoryAppPorts;
  readonly warehouseId: string;
  readonly actorUserId: string;
  readonly allowedRoles: readonly string[];
  readonly roleErrorMessage: string;
}): Promise<Result<InventoryWarehouseMemberContext, AppError>> {
  const memberResult = await params.ports.requireWarehouseMember(
    params.actorUserId,
    params.warehouseId,
  );
  if (!memberResult.ok) {
    return memberResult;
  }
  if (!params.allowedRoles.includes(memberResult.value.activeRole)) {
    return err(createInventoryForbiddenError(params.roleErrorMessage));
  }
  return ok(memberResult.value);
}

export async function validateActiveSkuAndBatchInTx(params: {
  readonly ports: InventoryAppPorts;
  readonly transaction: unknown;
  readonly warehouseId: string;
  readonly skuId: string;
  readonly batchId: string | null;
}): Promise<
  Result<{ readonly sku: InventorySkuRef; readonly batch: InventoryBatchRef | null }, AppError>
> {
  const sku = await params.ports.catalog.findSkuByIdInTx(
    params.transaction,
    params.warehouseId,
    params.skuId,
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

  if (sku.trackBatches) {
    if (!params.batchId) {
      return validationFieldError(
        "batchId",
        `SKU ${sku.skuCode} tracks batches and requires a batch reference.`,
        INVENTORY_ERROR_REASONS.BATCH_REQUIRED,
      );
    }
    const batch = await params.ports.catalog.findBatchByIdInTx(
      params.transaction,
      params.warehouseId,
      params.batchId,
    );
    if (!batch || batch.skuId !== sku.id) {
      return err(createInventoryNotFoundError("Batch"));
    }
    return ok({ sku, batch });
  }

  if (params.batchId !== null) {
    return validationFieldError(
      "batchId",
      `SKU ${sku.skuCode} does not track batches and cannot accept a batch reference.`,
      INVENTORY_ERROR_REASONS.BATCH_FORBIDDEN,
    );
  }

  return ok({ sku, batch: null });
}
