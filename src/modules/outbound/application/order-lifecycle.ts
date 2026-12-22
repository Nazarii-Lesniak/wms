import { type AppError, createAppError, err, ok, type Result } from "@/shared/errors";
import {
  assertOrderCanAllocate,
  assertOrderCanCancel,
  assertOrderCanEditOrDelete,
  assertOrderCanToggleVip,
  validateOutboundReasonCode,
} from "../domain";
import type { OutboundOrderEntity, OutboundOrderLineEntity } from "./types";
import type { OutboundAppPorts } from "./ports";
import {
  type cancelOutboundOrderSchema,
  type createOutboundOrderSchema,
  setOutboundVipSchema,
  type updateNewOutboundOrderSchema,
} from "./schemas";

async function requireRoleAndRateLimit(
  ports: OutboundAppPorts,
  warehouseId: string,
  userId: string,
  allowedRoles: readonly string[],
  forbiddenMessage: string,
): Promise<Result<{ readonly activeRole: string; readonly timezone: string }, AppError>> {
  const member = await ports.requireWarehouseMember(userId, warehouseId);
  if (!member.ok) return member;
  if (!allowedRoles.includes(member.value.activeRole)) {
    return err(
      createAppError("FORBIDDEN", forbiddenMessage, { activeRole: member.value.activeRole }),
    );
  }
  const rate = await ports.consumeWriteRateLimit(warehouseId, userId);
  if (!rate.allowed) {
    return err(
      createAppError("RATE_LIMITED", "Too many outbound write attempts. Please wait and retry.", {
        retryAfterSeconds: rate.retryAfterSeconds,
      }),
    );
  }
  return ok({ activeRole: member.value.activeRole, timezone: member.value.timezone });
}

async function validateOrderLinesInTx(
  ports: OutboundAppPorts,
  transaction: unknown,
  warehouseId: string,
  linesInput: readonly {
    readonly skuId: string;
    readonly skuPackagingId?: string | null;
    readonly quantity: number;
  }[],
): Promise<
  Result<
    readonly {
      readonly id: string;
      readonly skuId: string;
      readonly skuPackagingId: string | null;
      readonly requestedQuantity: number;
    }[],
    AppError
  >
> {
  if (linesInput.length === 0) {
    return err(createAppError("VALIDATION_ERROR", "At least one SKU line is required."));
  }
  const seenSkus = new Set<string>();
  const resolved: Array<{
    id: string;
    skuId: string;
    skuPackagingId: string | null;
    requestedQuantity: number;
  }> = [];

  for (const line of linesInput) {
    if (!Number.isInteger(line.quantity) || line.quantity <= 0) {
      return err(createAppError("VALIDATION_ERROR", "Line quantity must be a positive integer."));
    }
    if (seenSkus.has(line.skuId)) {
      return err(
        createAppError(
          "VALIDATION_ERROR",
          "Duplicate SKU lines are not allowed in one outbound order.",
          {
            skuId: line.skuId,
          },
        ),
      );
    }
    seenSkus.add(line.skuId);

    const sku = await ports.catalog.findSkuByIdInTx(transaction, warehouseId, line.skuId);
    if (!sku?.isActive) {
      return err(
        createAppError(
          "VALIDATION_ERROR",
          "Selected SKU must exist and be active in this warehouse.",
          {
            skuId: line.skuId,
          },
        ),
      );
    }

    let requestedQuantity = line.quantity;
    const packagingId = line.skuPackagingId ?? null;
    if (packagingId) {
      const pkg = await ports.catalog.findPackagingByIdInTx(transaction, warehouseId, packagingId);
      if (!pkg?.isActive || pkg.skuId !== sku.id) {
        return err(
          createAppError(
            "VALIDATION_ERROR",
            "Selected SKU packaging must be active and belong to the line SKU.",
            { skuId: line.skuId, skuPackagingId: packagingId },
          ),
        );
      }
      requestedQuantity = line.quantity * pkg.baseUomMultiplier;
    }

    resolved.push({
      id: ports.generateId(),
      skuId: sku.id,
      skuPackagingId: packagingId,
      requestedQuantity,
    });
  }

  return ok(resolved);
}

export async function createOutboundOrderUseCase(
  ports: OutboundAppPorts,
  actorUserId: string,
  warehouseId: string,
  input:
    | ReturnType<typeof createOutboundOrderSchema.parse>
    | {
        readonly orderNumber: string;
        readonly partnerId: string;
        readonly isVip?: boolean;
        readonly notes?: string | null;
        readonly lines: readonly {
          readonly skuId: string;
          readonly skuPackagingId?: string | null;
          readonly quantity: number;
        }[];
      },
): Promise<
  Result<
    { readonly order: OutboundOrderEntity; readonly lines: readonly OutboundOrderLineEntity[] },
    AppError
  >
> {
  const guard = await requireRoleAndRateLimit(
    ports,
    warehouseId,
    actorUserId,
    ["wms_operator"],
    "Active role WMS Operator / Dispatcher is required to create outbound orders.",
  );
  if (!guard.ok) return guard;

  return ports.runInTransaction(async (transaction) => {
    const warehouse = await ports.lockWarehouseForUpdate(transaction, warehouseId);
    if (!warehouse) return err(createAppError("NOT_FOUND", "Warehouse not found."));

    const partner = await ports.catalog.findPartnerByIdInTx(
      transaction,
      warehouseId,
      input.partnerId,
    );
    if (
      !partner?.isActive ||
      (partner.partnerKind !== "customer" && partner.partnerKind !== "both")
    ) {
      return err(
        createAppError(
          "VALIDATION_ERROR",
          "Outbound orders require an active customer Partner (tagged 'customer' or 'both').",
          { partnerId: input.partnerId },
        ),
      );
    }

    const linesResult = await validateOrderLinesInTx(ports, transaction, warehouseId, input.lines);
    if (!linesResult.ok) return linesResult;

    const created = await ports.orders.insertOrderWithLinesInTx(transaction, {
      order: {
        id: ports.generateId(),
        warehouseId,
        orderNumber: input.orderNumber.trim().toUpperCase(),
        partnerId: partner.id,
        isVip: input.isVip ?? false,
        notes: input.notes?.trim() || null,
        createdByUserId: actorUserId,
      },
      lines: linesResult.value,
    });
    return ok(created);
  });
}

export async function updateNewOutboundOrderUseCase(
  ports: OutboundAppPorts,
  actorUserId: string,
  warehouseId: string,
  orderId: string,
  input: ReturnType<typeof updateNewOutboundOrderSchema.parse>,
): Promise<
  Result<
    { readonly order: OutboundOrderEntity; readonly lines: readonly OutboundOrderLineEntity[] },
    AppError
  >
> {
  const guard = await requireRoleAndRateLimit(
    ports,
    warehouseId,
    actorUserId,
    ["wms_operator"],
    "Active role WMS Operator / Dispatcher is required to edit New outbound orders.",
  );
  if (!guard.ok) return guard;

  return ports.runInTransaction(async (transaction) => {
    const warehouse = await ports.lockWarehouseForUpdate(transaction, warehouseId);
    if (!warehouse) return err(createAppError("NOT_FOUND", "Warehouse not found."));

    const order = await ports.orders.findByIdInTxForUpdate(transaction, warehouseId, orderId);
    if (!order) return err(createAppError("NOT_FOUND", "Outbound order not found."));

    const canEdit = assertOrderCanEditOrDelete(order.status);
    if (!canEdit.ok) return canEdit;

    const partner = await ports.catalog.findPartnerByIdInTx(
      transaction,
      warehouseId,
      input.partnerId,
    );
    if (
      !partner?.isActive ||
      (partner.partnerKind !== "customer" && partner.partnerKind !== "both")
    ) {
      return err(
        createAppError(
          "VALIDATION_ERROR",
          "Outbound orders require an active customer Partner (tagged 'customer' or 'both').",
          { partnerId: input.partnerId },
        ),
      );
    }

    const linesResult = await validateOrderLinesInTx(ports, transaction, warehouseId, input.lines);
    if (!linesResult.ok) return linesResult;

    const updated = await ports.orders.replaceOrderLinesInTx(
      transaction,
      warehouseId,
      order.id,
      {
        partnerId: partner.id,
        isVip: input.isVip ?? false,
        notes: input.notes?.trim() || null,
      },
      linesResult.value,
    );
    return ok(updated);
  });
}

export async function deleteNewOutboundOrderUseCase(
  ports: OutboundAppPorts,
  actorUserId: string,
  warehouseId: string,
  orderId: string,
): Promise<Result<{ readonly deleted: true }, AppError>> {
  const guard = await requireRoleAndRateLimit(
    ports,
    warehouseId,
    actorUserId,
    ["wms_operator"],
    "Active role WMS Operator / Dispatcher is required to delete New outbound orders.",
  );
  if (!guard.ok) return guard;

  return ports.runInTransaction(async (transaction) => {
    const warehouse = await ports.lockWarehouseForUpdate(transaction, warehouseId);
    if (!warehouse) return err(createAppError("NOT_FOUND", "Warehouse not found."));

    const order = await ports.orders.findByIdInTxForUpdate(transaction, warehouseId, orderId);
    if (!order) return err(createAppError("NOT_FOUND", "Outbound order not found."));

    const canDelete = assertOrderCanEditOrDelete(order.status);
    if (!canDelete.ok) return canDelete;

    await ports.orders.deleteNewOrderInTx(transaction, warehouseId, order.id);
    return ok({ deleted: true });
  });
}

export async function allocateOutboundOrderUseCase(
  ports: OutboundAppPorts,
  actorUserId: string,
  warehouseId: string,
  orderId: string,
): Promise<Result<OutboundOrderEntity, AppError>> {
  const guard = await requireRoleAndRateLimit(
    ports,
    warehouseId,
    actorUserId,
    ["wms_operator"],
    "Active role WMS Operator / Dispatcher is required to allocate outbound orders.",
  );
  if (!guard.ok) return guard;

  return ports.runInTransaction(async (transaction) => {
    const warehouse = await ports.lockWarehouseForUpdate(transaction, warehouseId);
    if (!warehouse) return err(createAppError("NOT_FOUND", "Warehouse not found."));

    const order = await ports.orders.findByIdInTxForUpdate(transaction, warehouseId, orderId);
    if (!order) return err(createAppError("NOT_FOUND", "Outbound order not found."));

    const canAllocate = assertOrderCanAllocate(order.status);
    if (!canAllocate.ok) return canAllocate;

    const lines = await ports.orders.listLinesByOrderInTxForUpdate(
      transaction,
      warehouseId,
      order.id,
    );
    const allocationRows: Array<{
      id: string;
      warehouseId: string;
      outboundOrderId: string;
      outboundOrderLineId: string;
      skuId: string;
      batchId: string | null;
      stage: "allocated_storage";
      locationType: "bin";
      locationId: string;
      quantity: number;
    }> = [];

    for (const line of lines) {
      const fefoResult = await ports.inventory.allocateStockFefoFifoInTx(transaction, {
        warehouseId,
        actorUserId,
        skuId: line.skuId,
        requestedQuantity: line.requestedQuantity,
        mode: "all_or_nothing",
      });
      if (!fefoResult.ok) {
        // Throw or return error inside tx? Returning err works only if we haven't mutated prior lines,
        // or we can release already-allocated slices on error so even non-PG mock transactions roll back!
        for (const allocated of allocationRows) {
          const released = await ports.inventory.releaseStockAllocationInTx(transaction, {
            warehouseId,
            actorUserId,
            binId: allocated.locationId,
            skuId: allocated.skuId,
            batchId: allocated.batchId,
            quantity: allocated.quantity,
          });
          if (!released.ok) return released;
        }
        return fefoResult;
      }
      for (const slice of fefoResult.value.slices) {
        allocationRows.push({
          id: ports.generateId(),
          warehouseId,
          outboundOrderId: order.id,
          outboundOrderLineId: line.id,
          skuId: line.skuId,
          batchId: slice.batchId,
          stage: "allocated_storage",
          locationType: "bin",
          locationId: slice.binId,
          quantity: slice.allocatedQuantity,
        });
      }
    }

    await ports.allocations.insertAllocationsBatchInTx(transaction, allocationRows);
    const updatedOrder = await ports.orders.updateOrderInTx(transaction, warehouseId, order.id, {
      status: "allocated",
      allocatedByUserId: actorUserId,
      allocatedAt: ports.now(),
    });
    if (!updatedOrder) return err(createAppError("NOT_FOUND", "Outbound order not found."));

    await ports.tasks.insertOutboundTaskInTx(transaction, {
      id: ports.generateId(),
      warehouseId,
      taskType: "pick",
      status: "open",
      sourceOrigin: "outbound_order",
      outboundOrderId: order.id,
      isVip: order.isVip,
      sourceBinId: null,
      targetBinId: null,
      expectedCommitmentId: null,
      needsTargetBin: false,
      skuId: null,
      batchId: null,
      quantity: null,
      assignedToUserId: null,
      claimedAt: null,
      pickedUpAt: null,
      createdByUserId: actorUserId,
    });

    return ok(updatedOrder);
  });
}

export async function setOutboundOrderVipUseCase(
  ports: OutboundAppPorts,
  actorUserId: string,
  warehouseId: string,
  orderId: string,
  rawInput: unknown,
): Promise<Result<OutboundOrderEntity, AppError>> {
  const parsed = setOutboundVipSchema.safeParse(rawInput);
  if (!parsed.success) {
    return err(
      createAppError("VALIDATION_ERROR", parsed.error.issues[0]?.message ?? "Invalid VIP payload."),
    );
  }
  const guard = await requireRoleAndRateLimit(
    ports,
    warehouseId,
    actorUserId,
    ["warehouse_manager"],
    "Active role Warehouse Manager / Supervisor is required to toggle VIP priority.",
  );
  if (!guard.ok) return guard;

  return ports.runInTransaction(async (transaction) => {
    const warehouse = await ports.lockWarehouseForUpdate(transaction, warehouseId);
    if (!warehouse) return err(createAppError("NOT_FOUND", "Warehouse not found."));

    const order = await ports.orders.findByIdInTxForUpdate(transaction, warehouseId, orderId);
    if (!order) return err(createAppError("NOT_FOUND", "Outbound order not found."));

    const canToggle = assertOrderCanToggleVip(order.status, order.holdKind);
    if (!canToggle.ok) return canToggle;

    const updated = await ports.orders.updateOrderInTx(transaction, warehouseId, order.id, {
      isVip: parsed.data.isVip,
    });
    if (!updated) return err(createAppError("NOT_FOUND", "Outbound order not found."));

    await ports.tasks.updateVipByOutboundOrderInTx(
      transaction,
      warehouseId,
      order.id,
      parsed.data.isVip,
    );
    return ok(updated);
  });
}

export async function cancelOutboundOrderUseCase(
  ports: OutboundAppPorts,
  actorUserId: string,
  warehouseId: string,
  orderId: string,
  input:
    | ReturnType<typeof cancelOutboundOrderSchema.parse>
    | {
        readonly reasonCode?: string;
        readonly reasonExplanation?: string | null;
      },
): Promise<Result<OutboundOrderEntity, AppError>> {
  const guard = await requireRoleAndRateLimit(
    ports,
    warehouseId,
    actorUserId,
    ["wms_operator", "warehouse_manager"],
    "Only WMS Operator / Dispatcher or Warehouse Manager / Supervisor can cancel outbound orders.",
  );
  if (!guard.ok) return guard;

  const isSupervisor = guard.value.activeRole === "warehouse_manager";

  return ports.runInTransaction(async (transaction) => {
    const warehouse = await ports.lockWarehouseForUpdate(transaction, warehouseId);
    if (!warehouse) return err(createAppError("NOT_FOUND", "Warehouse not found."));

    const order = await ports.orders.findByIdInTxForUpdate(transaction, warehouseId, orderId);
    if (!order) return err(createAppError("NOT_FOUND", "Outbound order not found."));

    const canCancel = assertOrderCanCancel(order.status, isSupervisor);
    if (!canCancel.ok) return canCancel;

    const isPrePick = order.status === "new" || order.status === "allocated";
    let cancelReasonCode: string | null = null;
    let cancelReasonExplanation: string | null = null;

    if (!isPrePick || input.reasonCode) {
      const reasonResult = validateOutboundReasonCode({
        catalog: "cancel",
        reasonCode: input.reasonCode ?? "",
        reasonExplanation: input.reasonExplanation ?? null,
      });
      if (!reasonResult.ok) return reasonResult;
      cancelReasonCode = reasonResult.value.reasonCode;
      cancelReasonExplanation = reasonResult.value.reasonExplanation;
    }

    await ports.tasks.cancelOpenPickTasksByOutboundOrderInTx(transaction, warehouseId, order.id);
    await ports.parcels.updateParcelsStatusByOrderInTx(
      transaction,
      warehouseId,
      order.id,
      "voided",
    );

    const activeAllocations = await ports.allocations.listByOrderInTxForUpdate(
      transaction,
      warehouseId,
      order.id,
      ["allocated_storage", "in_cart", "staged_packing", "staged_expedition"],
    );

    // Group transit allocations by (locationType, locationId, skuId, batchId) so incremental picks spawn 1 Putback Task per tuple (AC-13).
    const activeCartTaskSpawnedByWorker = new Set<string>();
    const transitGroups = new Map<
      string,
      {
        readonly locationType: "bin" | "cart_user";
        readonly locationId: string;
        readonly skuId: string;
        readonly batchId: string | null;
        quantity: number;
        readonly allocationIds: string[];
      }
    >();
    const now = ports.now();

    for (const allocation of activeAllocations) {
      if (allocation.stage === "allocated_storage") {
        const released = await ports.inventory.releaseStockAllocationInTx(transaction, {
          warehouseId,
          actorUserId,
          binId: allocation.locationId,
          skuId: allocation.skuId,
          batchId: allocation.batchId,
          quantity: allocation.quantity,
        });
        if (!released.ok) return released;
        await ports.allocations.updateAllocationInTx(transaction, warehouseId, allocation.id, {
          stage: "released",
        });
        continue;
      }

      const key = `${allocation.locationType}:${allocation.locationId}:${allocation.skuId}:${allocation.batchId ?? "null"}`;
      const existing = transitGroups.get(key);
      if (existing) {
        existing.quantity += allocation.quantity;
        existing.allocationIds.push(allocation.id);
      } else {
        transitGroups.set(key, {
          locationType: allocation.locationType,
          locationId: allocation.locationId,
          skuId: allocation.skuId,
          batchId: allocation.batchId,
          quantity: allocation.quantity,
          allocationIds: [allocation.id],
        });
      }
    }

    for (const group of transitGroups.values()) {
      const suggestion = await ports.inventory.suggestAndCommitPutawayInTx(transaction, {
        warehouseId,
        actorUserId,
        skuId: group.skuId,
        batchId: group.batchId,
        qualityStatus: "good",
        quantity: group.quantity,
        sourceReference: `outbound_cancel:${order.id}:${group.skuId}`,
      });
      if (!suggestion.ok) return suggestion;

      const isCartOrigin = group.locationType === "cart_user";
      let taskStatus: "open" | "in_progress" | "bound_pending" = "open";
      let assignedToUserId: string | null = null;
      let claimedAt: Date | null = null;
      let pickedUpAt: Date | null = null;

      if (isCartOrigin) {
        assignedToUserId = group.locationId;
        if (!activeCartTaskSpawnedByWorker.has(group.locationId)) {
          taskStatus = "in_progress";
          claimedAt = now;
          pickedUpAt = now;
          activeCartTaskSpawnedByWorker.add(group.locationId);
        } else {
          taskStatus = "bound_pending";
        }
      }

      await ports.tasks.insertOutboundTaskInTx(transaction, {
        id: ports.generateId(),
        warehouseId,
        taskType: "putback",
        status: taskStatus,
        sourceOrigin: isCartOrigin ? "outbound_cancel_cart" : "outbound_cancel_staging",
        outboundOrderId: order.id,
        isVip: order.isVip,
        sourceBinId: isCartOrigin ? null : group.locationId,
        targetBinId: suggestion.value.targetBinId,
        expectedCommitmentId: suggestion.value.expectedCommitmentId,
        needsTargetBin: suggestion.value.needsTargetBin,
        skuId: group.skuId,
        batchId: group.batchId,
        quantity: group.quantity,
        assignedToUserId,
        claimedAt,
        pickedUpAt,
        createdByUserId: actorUserId,
      });

      for (const allocationId of group.allocationIds) {
        await ports.allocations.updateAllocationInTx(transaction, warehouseId, allocationId, {
          stage: "putback_pending",
        });
      }
    }

    const updated = await ports.orders.updateOrderInTx(transaction, warehouseId, order.id, {
      status: "cancelled",
      holdKind: null,
      cancelReasonCode,
      cancelReasonExplanation,
      cancelledByUserId: actorUserId,
      cancelledAt: now,
    });
    if (!updated) return err(createAppError("NOT_FOUND", "Outbound order not found."));

    return ok(updated);
  });
}
