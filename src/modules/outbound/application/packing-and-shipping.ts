import { type AppError, createAppError, err, ok, type Result } from "@/shared/errors";
import {
  assertAllParcelsScanned,
  assertOrderCanPack,
  assertOrderCanShip,
  validateParcelPlan,
} from "../domain";
import type { OutboundOrderEntity, OutboundShippingParcelEntity } from "./types";
import { detectBatchHoldOrExpiryInTx } from "./checking";
import type { OutboundAppPorts } from "./ports";
import type { confirmShipmentSchema, packAndStageOrderSchema } from "./schemas";

export async function packAndStageOrderUseCase(
  ports: OutboundAppPorts,
  actorUserId: string,
  warehouseId: string,
  orderId: string,
  input: ReturnType<typeof packAndStageOrderSchema.parse>,
): Promise<
  Result<
    {
      readonly order: OutboundOrderEntity;
      readonly parcels: readonly OutboundShippingParcelEntity[];
    },
    AppError
  >
> {
  const member = await ports.requireWarehouseMember(actorUserId, warehouseId);
  if (!member.ok) return member;
  if (member.value.activeRole !== "packer") {
    return err(
      createAppError("FORBIDDEN", "Active role Packer is required to pack and stage orders."),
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

    const canPack = assertOrderCanPack(order.status, order.holdKind);
    if (!canPack.ok) return canPack;

    const expeditionBin = await ports.topology.findBinByIdInTxForUpdate(
      transaction,
      warehouseId,
      input.expeditionBinId,
    );
    if (
      !expeditionBin?.isActive ||
      expeditionBin.isFrozen ||
      expeditionBin.zoneType !== "expedition"
    ) {
      return err(
        createAppError(
          "VALIDATION_ERROR",
          "Destination bin must be an active unfrozen Expedition Zone Bin.",
          { expeditionBinId: input.expeditionBinId },
        ),
      );
    }

    const packingAllocations = await ports.allocations.listByOrderInTxForUpdate(
      transaction,
      warehouseId,
      order.id,
      ["staged_packing"],
    );
    if (packingAllocations.length === 0) {
      return err(createAppError("CONFLICT", "No staged Packing allocations found for packing."));
    }

    const planCheck = validateParcelPlan({
      verifiedRequirements: packingAllocations.map((a) => ({
        outboundOrderLineId: a.outboundOrderLineId,
        skuId: a.skuId,
        batchId: a.batchId,
        quantity: a.quantity,
      })),
      parcels: input.parcels,
    });
    if (!planCheck.ok) return planCheck;

    const lotTripped = await detectBatchHoldOrExpiryInTx(
      ports,
      transaction,
      warehouseId,
      warehouse.timezone,
      packingAllocations,
    );
    const now = ports.now();
    if (lotTripped) {
      const held = await ports.orders.updateOrderInTx(transaction, warehouseId, order.id, {
        holdKind: lotTripped.holdKind,
        holdReasonCode: lotTripped.reasonCode,
        holdSetByUserId: actorUserId,
        holdSetAt: now,
      });
      return ok({ order: held ?? order, parcels: [] });
    }

    for (const allocation of packingAllocations) {
      const moved = await ports.inventory.transferStagingBinToStagingBinInTx(transaction, {
        warehouseId,
        actorUserId,
        sourceBinId: allocation.locationId,
        destinationBinId: expeditionBin.id,
        skuId: allocation.skuId,
        batchId: allocation.batchId,
        quantity: allocation.quantity,
        operationReference: `outbound_order:${order.id}`,
      });
      if (!moved.ok) return moved;

      await ports.allocations.updateAllocationInTx(transaction, warehouseId, allocation.id, {
        stage: "staged_expedition",
        locationType: "bin",
        locationId: expeditionBin.id,
      });
    }

    const totalParcels = input.parcels.length;
    const parcelInputs: Array<{
      id: string;
      warehouseId: string;
      outboundOrderId: string;
      parcelSequence: number;
      totalParcels: number;
      parcelBarcode: string;
      expeditionBinId: string;
      packedByUserId: string;
    }> = [];
    const parcelItemInputs: Array<{
      id: string;
      warehouseId: string;
      parcelId: string;
      outboundOrderLineId: string;
      skuId: string;
      batchId: string | null;
      quantity: number;
    }> = [];

    for (let index = 0; index < input.parcels.length; index += 1) {
      const parcelDef = input.parcels[index];
      if (!parcelDef) continue;
      const parcelId = ports.generateId();
      const parcelSeq = index + 1;
      parcelInputs.push({
        id: parcelId,
        warehouseId,
        outboundOrderId: order.id,
        parcelSequence: parcelSeq,
        totalParcels,
        parcelBarcode: `${order.orderNumber}-P${parcelSeq}`,
        expeditionBinId: expeditionBin.id,
        packedByUserId: actorUserId,
      });
      for (const item of parcelDef.items) {
        parcelItemInputs.push({
          id: ports.generateId(),
          warehouseId,
          parcelId,
          outboundOrderLineId: item.outboundOrderLineId,
          skuId: item.skuId,
          batchId: item.batchId,
          quantity: item.quantity,
        });
      }
    }

    const inserted = await ports.parcels.insertParcelsBatchInTx(
      transaction,
      parcelInputs,
      parcelItemInputs,
    );

    const updatedOrder = await ports.orders.updateOrderInTx(transaction, warehouseId, order.id, {
      status: "packed",
      packedByUserId: actorUserId,
      packedAt: now,
    });
    if (!updatedOrder) return err(createAppError("NOT_FOUND", "Outbound order not found."));

    return ok({ order: updatedOrder, parcels: inserted.parcels });
  });
}

export async function getOrderParcelLabelMetadataUseCase(
  ports: OutboundAppPorts,
  actorUserId: string,
  warehouseId: string,
  orderId: string,
): Promise<
  Result<
    {
      readonly orderId: string;
      readonly orderNumber: string;
      readonly partnerName: string;
      readonly expeditionBinCode: string;
      readonly parcels: readonly {
        readonly parcelId: string;
        readonly parcelSequence: number;
        readonly totalParcels: number;
        readonly parcelBarcode: string;
        readonly totalUnits: number;
      }[];
    },
    AppError
  >
> {
  const member = await ports.requireWarehouseMember(actorUserId, warehouseId);
  if (!member.ok) {
    return err(createAppError("NOT_FOUND", "Warehouse not found."));
  }
  if (member.value.activeRole !== "packer" && member.value.activeRole !== "loader") {
    return err(
      createAppError(
        "FORBIDDEN",
        "Active role Packer or Loader / Shipper is required to access shipping parcel label metadata.",
      ),
    );
  }

  const detail = await ports.queries.getOutboundOrderDetail(warehouseId, orderId);
  if (!detail) {
    return err(createAppError("NOT_FOUND", "Outbound order not found."));
  }

  const activeParcels = detail.parcels.filter((p) => p.status !== "voided");
  return ok({
    orderId: detail.order.id,
    orderNumber: detail.order.orderNumber,
    partnerName: detail.partnerName,
    expeditionBinCode: activeParcels[0]?.expeditionBinCode ?? "",
    parcels: activeParcels.map((p) => ({
      parcelId: p.id,
      parcelSequence: p.parcelSequence,
      totalParcels: p.totalParcels,
      parcelBarcode: p.parcelBarcode,
      totalUnits: p.items.reduce((sum, item) => sum + item.quantity, 0),
    })),
  });
}

export async function confirmOrderShipmentUseCase(
  ports: OutboundAppPorts,
  actorUserId: string,
  warehouseId: string,
  orderId: string,
  input: ReturnType<typeof confirmShipmentSchema.parse>,
): Promise<Result<OutboundOrderEntity, AppError>> {
  const member = await ports.requireWarehouseMember(actorUserId, warehouseId);
  if (!member.ok) return member;
  if (member.value.activeRole !== "loader") {
    return err(
      createAppError(
        "FORBIDDEN",
        "Active role Loader / Shipper is required to confirm shipment loading.",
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

  return ports.runInTransaction(async (transaction) => {
    const warehouse = await ports.lockWarehouseForUpdate(transaction, warehouseId);
    if (!warehouse) return err(createAppError("NOT_FOUND", "Warehouse not found."));

    const order = await ports.orders.findByIdInTxForUpdate(transaction, warehouseId, orderId);
    if (!order) return err(createAppError("NOT_FOUND", "Outbound order not found."));

    const canShip = assertOrderCanShip(order.status, order.holdKind);
    if (!canShip.ok) return canShip;

    const parcels = await ports.parcels.listParcelsByOrderInTxForUpdate(
      transaction,
      warehouseId,
      order.id,
    );
    const activeParcels = parcels.filter((p) => p.status === "active");
    const scanCheck = assertAllParcelsScanned({
      expectedParcelBarcodes: activeParcels.map((p) => p.parcelBarcode),
      scannedParcelBarcodes: input.scannedParcelBarcodes,
    });
    if (!scanCheck.ok) return scanCheck;

    const expeditionAllocations = await ports.allocations.listByOrderInTxForUpdate(
      transaction,
      warehouseId,
      order.id,
      ["staged_expedition"],
    );
    const lotTripped = await detectBatchHoldOrExpiryInTx(
      ports,
      transaction,
      warehouseId,
      warehouse.timezone,
      expeditionAllocations,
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

    // Single-winner atomic Packed -> Shipped guard (ADR-0006)
    const shippedOrder = await ports.orders.transitionPackedToShippedSingleWinnerInTx(
      transaction,
      warehouseId,
      order.id,
      actorUserId,
      now,
    );
    if (!shippedOrder) {
      return err(
        createAppError(
          "CONFLICT",
          "Outbound order has already been shipped or is no longer eligible for dispatch.",
        ),
      );
    }

    for (const allocation of expeditionAllocations) {
      const dispatched = await ports.inventory.dispatchFromExpeditionBinInTx(transaction, {
        warehouseId,
        actorUserId,
        expeditionBinId: allocation.locationId,
        skuId: allocation.skuId,
        batchId: allocation.batchId,
        quantity: allocation.quantity,
        operationReference: `outbound_order:${order.id}`,
      });
      if (!dispatched.ok) return dispatched;

      await ports.allocations.updateAllocationInTx(transaction, warehouseId, allocation.id, {
        stage: "shipped",
      });
    }

    await ports.parcels.updateParcelsStatusByOrderInTx(
      transaction,
      warehouseId,
      order.id,
      "shipped",
    );
    return ok(shippedOrder);
  });
}
