import { type AppError, err, ok, type Result } from "@/shared/errors";
import { createInventoryForbiddenError, createInventoryRateLimitError } from "../domain";
import type { InventoryAppPorts, InventoryWarehouseMemberContext } from "./ports";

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
