import { type AppError, createAppError, err, ok, type Result } from "@/shared/errors";
import {
  assertOrderCanVerifyByChecker,
  type OutboundHoldKind,
  validateOutboundReasonCode,
} from "../domain";
import type {
  OutboundDiscrepancyEntity,
  OutboundOrderAllocationEntity,
  OutboundOrderEntity,
} from "./types";
import type { OutboundAppPorts } from "./ports";
import type { checkerDiscrepancyItemSchema, checkerVerifySchema } from "./schemas";

function resolveWarehouseLocalDate(timezone: string, now: Date): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(now);
  } catch {
    return now.toISOString().slice(0, 10);
  }
}

export async function detectBatchHoldOrExpiryInTx(
  ports: OutboundAppPorts,
  transaction: unknown,
  warehouseId: string,
  timezone: string,
  allocations: readonly OutboundOrderAllocationEntity[],
): Promise<{ readonly holdKind: OutboundHoldKind; readonly reasonCode: string } | null> {
  const todayLocal = resolveWarehouseLocalDate(timezone, ports.now());
  const seenBatches = new Set<string>();

  for (const allocation of allocations) {
    if (!allocation.batchId || seenBatches.has(allocation.batchId)) {
      continue;
    }
    seenBatches.add(allocation.batchId);
    const batch = await ports.catalog.findBatchByIdInTx(
      transaction,
      warehouseId,
      allocation.batchId,
    );
    if (!batch) continue;
    if (batch.isHeld) {
      return { holdKind: "batch_hold", reasonCode: "batch_on_hold" };
    }
    if (batch.expiryDate && batch.expiryDate < todayLocal) {
      return { holdKind: "expired_batch", reasonCode: "batch_expired" };
    }
  }
  return null;
}

function buildLotKey(lineId: string, skuId: string, batchId: string | null): string {
  return `${lineId}:${skuId}:${batchId ?? "__null__"}`;
}

export async function verifyPickedOrderUseCase(
  ports: OutboundAppPorts,
  actorUserId: string,
  warehouseId: string,
  orderId: string,
  input: ReturnType<typeof checkerVerifySchema.parse>,
): Promise<Result<OutboundOrderEntity, AppError>> {
  const member = await ports.requireWarehouseMember(actorUserId, warehouseId);
  if (!member.ok) return member;
  if (member.value.activeRole !== "checker") {
    return err(
      createAppError("FORBIDDEN", "Active role Checker is required to verify picked orders."),
    );
  }

  const rate = await ports.consumeWriteRateLimit(warehouseId, actorUserId);
  if (!rate.allowed) {
    return err(
      createAppError("RATE_LIMITED", "Too many outbound write attempts. Please wait and retry.", {
        retryAfterSeconds: rate.retryAfterSeconds,
      }),
    );
  }

  return ports.runInTransaction(async (transaction) => {
    const warehouse = await ports.lockWarehouseForUpdate(transaction, warehouseId);
    if (!warehouse) return err(createAppError("NOT_FOUND", "Warehouse not found."));

    const order = await ports.orders.findByIdInTxForUpdate(transaction, warehouseId, orderId);
    if (!order) return err(createAppError("NOT_FOUND", "Outbound order not found."));

    const canVerify = assertOrderCanVerifyByChecker(order.status, order.holdKind);
    if (!canVerify.ok) return canVerify;

    const stagedAllocations = await ports.allocations.listByOrderInTxForUpdate(
      transaction,
      warehouseId,
      order.id,
      ["staged_packing"],
    );
    if (stagedAllocations.length === 0) {
      return err(
        createAppError("CONFLICT", "No staged Packing allocations found for verification."),
      );
    }

    const expectedTotals = new Map<string, number>();
    for (const allocation of stagedAllocations) {
      const key = buildLotKey(allocation.outboundOrderLineId, allocation.skuId, allocation.batchId);
      expectedTotals.set(key, (expectedTotals.get(key) ?? 0) + allocation.quantity);
    }

    const verifiedTotals = new Map<string, number>();
    for (const item of input.verifiedItems) {
      if (!Number.isInteger(item.quantity) || item.quantity <= 0) {
        return err(
          createAppError("VALIDATION_ERROR", "Verified item quantities must be positive integers."),
        );
      }
      const key = buildLotKey(item.outboundOrderLineId, item.skuId, item.batchId);
      if (!expectedTotals.has(key)) {
        return err(
          createAppError("VALIDATION_ERROR", "Verified item does not match picked Packing stock."),
        );
      }
      verifiedTotals.set(key, (verifiedTotals.get(key) ?? 0) + item.quantity);
    }

    for (const [key, expected] of expectedTotals.entries()) {
      if ((verifiedTotals.get(key) ?? 0) !== expected) {
        return err(
          createAppError(
            "VALIDATION_ERROR",
            "Verified quantities must match picked quantities exactly (flag a discrepancy if units are missing or damaged).",
          ),
        );
      }
    }

    const lotTripped = await detectBatchHoldOrExpiryInTx(
      ports,
      transaction,
      warehouseId,
      warehouse.timezone,
      stagedAllocations,
    );
    const now = ports.now();
    if (lotTripped) {
      const held = await ports.orders.updateOrderInTx(transaction, warehouseId, order.id, {
        holdKind: lotTripped.holdKind,
        holdReasonCode: lotTripped.reasonCode,
        holdSetByUserId: actorUserId,
        holdSetAt: now,
      });
      return ok(held ?? order);
    }

    const updated = await ports.orders.updateOrderInTx(transaction, warehouseId, order.id, {
      status: "checked",
      checkedByUserId: actorUserId,
      checkedAt: now,
    });
    if (!updated) return err(createAppError("NOT_FOUND", "Outbound order not found."));
    return ok(updated);
  });
}

export async function reportCheckerDiscrepancyUseCase(
  ports: OutboundAppPorts,
  actorUserId: string,
  warehouseId: string,
  orderId: string,
  input: ReturnType<typeof checkerDiscrepancyItemSchema.parse>,
): Promise<
  Result<
    { readonly order: OutboundOrderEntity; readonly discrepancy: OutboundDiscrepancyEntity },
    AppError
  >
> {
  const member = await ports.requireWarehouseMember(actorUserId, warehouseId);
  if (!member.ok) return member;
  if (member.value.activeRole !== "checker") {
    return err(
      createAppError(
        "FORBIDDEN",
        "Active role Checker is required to report Checker discrepancies.",
      ),
    );
  }

  const rate = await ports.consumeWriteRateLimit(warehouseId, actorUserId);
  if (!rate.allowed) {
    return err(
      createAppError("RATE_LIMITED", "Too many outbound write attempts. Please wait and retry.", {
        retryAfterSeconds: rate.retryAfterSeconds,
      }),
    );
  }

  const reasonResult = validateOutboundReasonCode({
    catalog: "checker_discrepancy",
    reasonCode: input.reasonCode,
    reasonExplanation: input.reasonExplanation ?? null,
  });
  if (!reasonResult.ok) return reasonResult;

  return ports.runInTransaction(async (transaction) => {
    const warehouse = await ports.lockWarehouseForUpdate(transaction, warehouseId);
    if (!warehouse) return err(createAppError("NOT_FOUND", "Warehouse not found."));

    const order = await ports.orders.findByIdInTxForUpdate(transaction, warehouseId, orderId);
    if (!order) return err(createAppError("NOT_FOUND", "Outbound order not found."));

    if (order.status !== "picked") {
      return err(
        createAppError(
          "CONFLICT",
          `Checker discrepancies can only be reported while the order is 'picked' (current: '${order.status}').`,
        ),
      );
    }

    const stagedAllocations = await ports.allocations.listByOrderInTxForUpdate(
      transaction,
      warehouseId,
      order.id,
      ["staged_packing"],
    );
    const matching = stagedAllocations.filter(
      (a) =>
        a.outboundOrderLineId === input.outboundOrderLineId &&
        a.skuId === input.skuId &&
        (a.batchId ?? null) === (input.batchId ?? null),
    );
    const openDiscrepancies = await ports.discrepancies.listOpenByOrderInTxForUpdate(
      transaction,
      warehouseId,
      order.id,
    );
    const alreadyDiscrepantQuantity = openDiscrepancies
      .filter(
        (d) =>
          d.outboundOrderLineId === input.outboundOrderLineId &&
          d.skuId === input.skuId &&
          (d.batchId ?? null) === (input.batchId ?? null),
      )
      .reduce((sum, d) => sum + d.quantity, 0);
    const stagedQuantity = matching.reduce((sum, a) => sum + a.quantity, 0);
    const remainingEligibleQuantity = stagedQuantity - alreadyDiscrepantQuantity;
    const sourcePackingBinId = matching[0]?.locationId;
    if (!sourcePackingBinId || remainingEligibleQuantity < input.quantity) {
      return err(
        createAppError(
          "VALIDATION_ERROR",
          `Discrepancy quantity (${input.quantity}) exceeds remaining staged Packing quantity (${remainingEligibleQuantity}).`,
        ),
      );
    }

    const discrepancy = await ports.discrepancies.insertDiscrepancyInTx(transaction, {
      id: ports.generateId(),
      warehouseId,
      outboundOrderId: order.id,
      outboundOrderLineId: input.outboundOrderLineId,
      skuId: input.skuId,
      batchId: input.batchId,
      sourcePackingBinId,
      discrepancyKind: input.discrepancyKind,
      quantity: input.quantity,
      reasonCode: reasonResult.value.reasonCode,
      reasonExplanation: reasonResult.value.reasonExplanation,
      reportedByUserId: actorUserId,
    });

    const updated = await ports.orders.updateOrderInTx(transaction, warehouseId, order.id, {
      holdKind: "checker_discrepancy",
      holdReasonCode: reasonResult.value.reasonCode,
      holdReasonExplanation: reasonResult.value.reasonExplanation,
      holdSetByUserId: actorUserId,
      holdSetAt: ports.now(),
    });
    if (!updated) return err(createAppError("NOT_FOUND", "Outbound order not found."));

    return ok({ order: updated, discrepancy });
  });
}
