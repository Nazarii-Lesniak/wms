import { type AppError, createAppError, err, ok, type Result } from "@/shared/errors";
import {
  assertOrderCanVerifyByChecker,
  type OutboundHoldKind,
  validateOutboundReasonCode,
} from "../domain";
import type { OutboundAppPorts } from "./ports";
import type { checkerFlagDiscrepancySchema, checkerVerifySchema } from "./schemas";
import type {
  OutboundDiscrepancyEntity,
  OutboundOrderAllocationEntity,
  OutboundOrderEntity,
} from "./types";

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
  input: ReturnType<typeof checkerFlagDiscrepancySchema.parse>,
): Promise<
  Result<
    {
      readonly order: OutboundOrderEntity;
      readonly discrepancy: OutboundDiscrepancyEntity;
      readonly discrepancies: readonly OutboundDiscrepancyEntity[];
    },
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

  const items = "items" in input ? input.items : [input];
  if (items.length === 0) {
    return err(createAppError("VALIDATION_ERROR", "At least one discrepancy item is required."));
  }

  const validatedItems: Array<{
    readonly item: (typeof items)[number];
    readonly reasonCode: string;
    readonly reasonExplanation: string | null;
  }> = [];
  for (const item of items) {
    if (!Number.isInteger(item.quantity) || item.quantity <= 0) {
      return err(
        createAppError("VALIDATION_ERROR", "Discrepancy quantity must be a positive integer."),
      );
    }
    const reasonResult = validateOutboundReasonCode({
      catalog: "checker_discrepancy",
      reasonCode: item.reasonCode,
      reasonExplanation: item.reasonExplanation ?? null,
    });
    if (!reasonResult.ok) return reasonResult;
    validatedItems.push({
      item,
      reasonCode: reasonResult.value.reasonCode,
      reasonExplanation: reasonResult.value.reasonExplanation,
    });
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
    const openDiscrepancies = await ports.discrepancies.listOpenByOrderInTxForUpdate(
      transaction,
      warehouseId,
      order.id,
    );

    const stagedByLot = new Map<
      string,
      { quantity: number; sourcePackingBinId: string; packingBinIds: Set<string> }
    >();
    for (const allocation of stagedAllocations) {
      const key = buildLotKey(allocation.outboundOrderLineId, allocation.skuId, allocation.batchId);
      const existing = stagedByLot.get(key);
      if (existing) {
        existing.quantity += allocation.quantity;
        existing.packingBinIds.add(allocation.locationId);
      } else {
        stagedByLot.set(key, {
          quantity: allocation.quantity,
          sourcePackingBinId: allocation.locationId,
          packingBinIds: new Set([allocation.locationId]),
        });
      }
    }

    const discrepantByLot = new Map<string, number>();
    for (const existing of openDiscrepancies) {
      const key = buildLotKey(existing.outboundOrderLineId, existing.skuId, existing.batchId);
      discrepantByLot.set(key, (discrepantByLot.get(key) ?? 0) + existing.quantity);
    }

    // Validate all items up front so an invalid later item never inserts earlier rows.
    const plannedInserts: Array<{
      readonly item: (typeof items)[number];
      readonly sourcePackingBinId: string;
      readonly reasonCode: string;
      readonly reasonExplanation: string | null;
    }> = [];
    for (const entry of validatedItems) {
      const key = buildLotKey(entry.item.outboundOrderLineId, entry.item.skuId, entry.item.batchId);
      const staged = stagedByLot.get(key);
      const alreadyDiscrepant = discrepantByLot.get(key) ?? 0;
      const remainingEligibleQuantity = (staged?.quantity ?? 0) - alreadyDiscrepant;
      if (!staged?.sourcePackingBinId || remainingEligibleQuantity < entry.item.quantity) {
        return err(
          createAppError(
            "VALIDATION_ERROR",
            `Discrepancy quantity (${entry.item.quantity}) exceeds remaining staged Packing quantity (${remainingEligibleQuantity}).`,
          ),
        );
      }
      if (
        entry.item.sourcePackingBinId &&
        !staged.packingBinIds.has(entry.item.sourcePackingBinId)
      ) {
        return err(
          createAppError(
            "VALIDATION_ERROR",
            "Supplied source Packing bin does not hold staged stock for this order lot.",
          ),
        );
      }
      discrepantByLot.set(key, alreadyDiscrepant + entry.item.quantity);
      plannedInserts.push({
        item: entry.item,
        sourcePackingBinId: entry.item.sourcePackingBinId ?? staged.sourcePackingBinId,
        reasonCode: entry.reasonCode,
        reasonExplanation: entry.reasonExplanation,
      });
    }

    const insertedDiscrepancies: OutboundDiscrepancyEntity[] = [];
    for (const planned of plannedInserts) {
      const inserted = await ports.discrepancies.insertDiscrepancyInTx(transaction, {
        id: ports.generateId(),
        warehouseId,
        outboundOrderId: order.id,
        outboundOrderLineId: planned.item.outboundOrderLineId,
        skuId: planned.item.skuId,
        batchId: planned.item.batchId,
        sourcePackingBinId: planned.sourcePackingBinId,
        discrepancyKind: planned.item.discrepancyKind,
        quantity: planned.item.quantity,
        reasonCode: planned.reasonCode,
        reasonExplanation: planned.reasonExplanation,
        reportedByUserId: actorUserId,
      });
      insertedDiscrepancies.push(inserted);
    }

    const lastInserted = insertedDiscrepancies[insertedDiscrepancies.length - 1];
    const lastPlanned = plannedInserts[plannedInserts.length - 1];
    if (!lastInserted || !lastPlanned) {
      return err(createAppError("VALIDATION_ERROR", "At least one discrepancy item is required."));
    }

    const updated = await ports.orders.updateOrderInTx(transaction, warehouseId, order.id, {
      holdKind: "checker_discrepancy",
      holdReasonCode: lastPlanned.reasonCode,
      holdReasonExplanation: lastPlanned.reasonExplanation,
      holdSetByUserId: actorUserId,
      holdSetAt: ports.now(),
    });
    if (!updated) return err(createAppError("NOT_FOUND", "Outbound order not found."));

    return ok({
      order: updated,
      discrepancy: lastInserted,
      discrepancies: insertedDiscrepancies,
    });
  });
}
