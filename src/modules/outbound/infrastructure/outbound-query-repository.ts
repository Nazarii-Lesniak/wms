import { and, asc, desc, eq, gt, ilike, inArray, isNotNull, lt, or, sql } from "drizzle-orm";
import { getDatabase } from "@/shared/db/client";
import {
  batches,
  bins,
  outboundDiscrepancies,
  outboundOrderAllocations,
  outboundOrderLines,
  outboundOrders,
  outboundShippingParcelItems,
  outboundShippingParcels,
  partners,
  skus,
  warehouseTasks,
} from "@/shared/db/schema";
import { isValidUuid } from "@/shared/ids";
import type {
  OutboundOrderDetailAllocation,
  OutboundOrderDetailDto,
  OutboundOrderDetailLine,
  OutboundOrderDetailParcel,
  OutboundOrderDirectoryItem,
} from "../application/types";
import type { OutboundAllocationStage, OutboundHoldKind, OutboundOrderStatus } from "../domain";
import {
  clampOutboundCursorLimit,
  type OutboundCursorPage,
  type OutboundOrderEntity,
} from "./types";

export type {
  OutboundOrderDetailAllocation,
  OutboundOrderDetailDto,
  OutboundOrderDetailLine,
  OutboundOrderDetailParcel,
  OutboundOrderDirectoryItem,
};

export class OutboundQueryRepository {
  async listOutboundOrders(
    warehouseId: string,
    filters: {
      readonly status?: OutboundOrderStatus;
      readonly partnerId?: string;
      readonly skuId?: string;
      readonly isVip?: boolean;
      readonly isShortShipped?: boolean;
      readonly hasHold?: boolean;
      readonly holdKind?: OutboundHoldKind;
      readonly assigneeUserId?: string;
      readonly search?: string;
      readonly cursor?: string;
      readonly before?: string;
      readonly limit?: number;
    },
  ): Promise<OutboundCursorPage<OutboundOrderDirectoryItem>> {
    const database = getDatabase();
    const limit = clampOutboundCursorLimit(filters.limit);
    const conditions = [eq(outboundOrders.warehouseId, warehouseId)];

    if (filters.status) {
      conditions.push(eq(outboundOrders.status, filters.status));
    }
    if (filters.partnerId && isValidUuid(filters.partnerId)) {
      conditions.push(eq(outboundOrders.partnerId, filters.partnerId));
    }
    if (filters.isVip !== undefined) {
      conditions.push(eq(outboundOrders.isVip, filters.isVip));
    }
    if (filters.isShortShipped !== undefined) {
      conditions.push(eq(outboundOrders.isShortShipped, filters.isShortShipped));
    }
    if (filters.hasHold === true) {
      conditions.push(isNotNull(outboundOrders.holdKind));
    }
    if (filters.holdKind) {
      conditions.push(eq(outboundOrders.holdKind, filters.holdKind));
    }
    if (filters.assigneeUserId && isValidUuid(filters.assigneeUserId)) {
      const assignedRows = await database
        .select({ outboundOrderId: warehouseTasks.outboundOrderId })
        .from(warehouseTasks)
        .where(
          and(
            eq(warehouseTasks.warehouseId, warehouseId),
            eq(warehouseTasks.assignedToUserId, filters.assigneeUserId),
            isNotNull(warehouseTasks.outboundOrderId),
          ),
        );
      const assignedOrderIds = assignedRows
        .map((r) => r.outboundOrderId)
        .filter((id): id is string => Boolean(id));
      if (assignedOrderIds.length === 0) {
        return { items: [], hasNext: false, nextCursor: null };
      }
      conditions.push(inArray(outboundOrders.id, assignedOrderIds));
    }
    if (filters.skuId && isValidUuid(filters.skuId)) {
      const orderIdsWithSku = await database
        .select({ outboundOrderId: outboundOrderLines.outboundOrderId })
        .from(outboundOrderLines)
        .where(
          and(
            eq(outboundOrderLines.warehouseId, warehouseId),
            eq(outboundOrderLines.skuId, filters.skuId),
          ),
        );
      const ids = orderIdsWithSku.map((r) => r.outboundOrderId);
      if (ids.length === 0) {
        return { items: [], hasNext: false, nextCursor: null };
      }
      conditions.push(inArray(outboundOrders.id, ids));
    }
    if (filters.search?.trim()) {
      const term = `%${filters.search.trim()}%`;
      const cond = or(ilike(outboundOrders.orderNumber, term), ilike(partners.name, term));
      if (cond) {
        conditions.push(cond);
      }
    }
    const isBackward = !filters.cursor && Boolean(filters.before);
    const rawCursor = filters.cursor ?? filters.before;
    if (rawCursor) {
      const parts = rawCursor.split("|");
      const hasVipPrefix = parts.length === 3 && (parts[0] === "0" || parts[0] === "1");
      const cursorIsVip = hasVipPrefix ? parts[0] === "1" : null;
      const createdIso = hasVipPrefix ? parts[1] : parts[0];
      const cursorId = hasVipPrefix ? parts[2] : parts[1];
      if (createdIso && cursorId && isValidUuid(cursorId)) {
        const cursorDate = new Date(createdIso);
        if (!Number.isNaN(cursorDate.getTime())) {
          const sameVipTail = isBackward
            ? or(
                gt(outboundOrders.createdAt, cursorDate),
                and(eq(outboundOrders.createdAt, cursorDate), gt(outboundOrders.id, cursorId)),
              )
            : or(
                lt(outboundOrders.createdAt, cursorDate),
                and(eq(outboundOrders.createdAt, cursorDate), lt(outboundOrders.id, cursorId)),
              );
          const cond =
            cursorIsVip !== null
              ? isBackward
                ? or(
                    ...(!cursorIsVip ? [eq(outboundOrders.isVip, true)] : []),
                    and(eq(outboundOrders.isVip, cursorIsVip), sameVipTail),
                  )
                : or(
                    ...(cursorIsVip ? [eq(outboundOrders.isVip, false)] : []),
                    and(eq(outboundOrders.isVip, cursorIsVip), sameVipTail),
                  )
              : sameVipTail;
          if (cond) {
            conditions.push(cond);
          }
        }
      }
    }

    const rows = await database
      .select({
        id: outboundOrders.id,
        warehouseId: outboundOrders.warehouseId,
        orderNumber: outboundOrders.orderNumber,
        partnerId: outboundOrders.partnerId,
        partnerName: partners.name,
        status: outboundOrders.status,
        isVip: outboundOrders.isVip,
        isShortShipped: outboundOrders.isShortShipped,
        holdKind: outboundOrders.holdKind,
        createdAt: outboundOrders.createdAt,
        updatedAt: outboundOrders.updatedAt,
      })
      .from(outboundOrders)
      .innerJoin(
        partners,
        and(
          eq(partners.warehouseId, outboundOrders.warehouseId),
          eq(partners.id, outboundOrders.partnerId),
        ),
      )
      .where(and(...conditions))
      .orderBy(
        ...(isBackward
          ? [asc(outboundOrders.isVip), asc(outboundOrders.createdAt), asc(outboundOrders.id)]
          : [desc(outboundOrders.isVip), desc(outboundOrders.createdAt), desc(outboundOrders.id)]),
      )
      .limit(limit + 1);

    const hasMoreInDirection = rows.length > limit;
    const rawSliced = hasMoreInDirection ? rows.slice(0, limit) : rows;
    const sliced = isBackward ? [...rawSliced].reverse() : rawSliced;
    const hasNext = isBackward ? sliced.length > 0 : hasMoreInDirection;
    const hasPrev = isBackward ? hasMoreInDirection : Boolean(filters.cursor);
    const last = sliced[sliced.length - 1];

    const orderIds = sliced.map((row) => row.id);
    const lineAggMap = new Map<string, { lineCount: number; totalRequestedQuantity: number }>();
    const parcelCountMap = new Map<string, number>();

    if (orderIds.length > 0) {
      const lineAggs = await database
        .select({
          outboundOrderId: outboundOrderLines.outboundOrderId,
          lineCount: sql<number>`count(*)::int`,
          totalRequestedQuantity: sql<number>`coalesce(sum(${outboundOrderLines.requestedQuantity}), 0)::int`,
        })
        .from(outboundOrderLines)
        .where(
          and(
            eq(outboundOrderLines.warehouseId, warehouseId),
            inArray(outboundOrderLines.outboundOrderId, orderIds),
          ),
        )
        .groupBy(outboundOrderLines.outboundOrderId);
      for (const agg of lineAggs) {
        lineAggMap.set(agg.outboundOrderId, {
          lineCount: agg.lineCount,
          totalRequestedQuantity: agg.totalRequestedQuantity,
        });
      }

      const parcelAggs = await database
        .select({
          outboundOrderId: outboundShippingParcels.outboundOrderId,
          parcelCount: sql<number>`count(*)::int`,
        })
        .from(outboundShippingParcels)
        .where(
          and(
            eq(outboundShippingParcels.warehouseId, warehouseId),
            inArray(outboundShippingParcels.outboundOrderId, orderIds),
            inArray(outboundShippingParcels.status, ["active", "shipped"]),
          ),
        )
        .groupBy(outboundShippingParcels.outboundOrderId);
      for (const agg of parcelAggs) {
        parcelCountMap.set(agg.outboundOrderId, agg.parcelCount);
      }
    }

    return {
      items: sliced.map((row) => {
        const lineAgg = lineAggMap.get(row.id);
        return {
          ...row,
          status: row.status as OutboundOrderStatus,
          holdKind: (row.holdKind as OutboundHoldKind | null) ?? null,
          lineCount: lineAgg?.lineCount ?? 0,
          totalRequestedQuantity: lineAgg?.totalRequestedQuantity ?? 0,
          parcelCount: parcelCountMap.get(row.id) ?? 0,
        };
      }),
      hasNext,
      hasPrev,
      nextCursor:
        hasNext && last
          ? `${last.isVip ? "1" : "0"}|${last.createdAt.toISOString()}|${last.id}`
          : null,
    };
  }

  async getOutboundOrderDetail(
    warehouseId: string,
    orderId: string,
  ): Promise<OutboundOrderDetailDto | null> {
    if (!isValidUuid(warehouseId) || !isValidUuid(orderId)) {
      return null;
    }
    const database = getDatabase();
    const orderRows = await database
      .select({
        order: outboundOrders,
        partnerName: partners.name,
      })
      .from(outboundOrders)
      .innerJoin(
        partners,
        and(
          eq(partners.warehouseId, outboundOrders.warehouseId),
          eq(partners.id, outboundOrders.partnerId),
        ),
      )
      .where(and(eq(outboundOrders.warehouseId, warehouseId), eq(outboundOrders.id, orderId)))
      .limit(1);

    const header = orderRows[0];
    if (!header) {
      return null;
    }

    const [lineRows, allocationRows, parcelRows, discrepancyRows, taskRows] = await Promise.all([
      database
        .select({
          id: outboundOrderLines.id,
          skuId: outboundOrderLines.skuId,
          skuCode: skus.skuCode,
          skuName: skus.name,
          baseUom: skus.baseUom,
          trackBatches: skus.trackBatches,
          skuPackagingId: outboundOrderLines.skuPackagingId,
          requestedQuantity: outboundOrderLines.requestedQuantity,
        })
        .from(outboundOrderLines)
        .innerJoin(
          skus,
          and(
            eq(skus.warehouseId, outboundOrderLines.warehouseId),
            eq(skus.id, outboundOrderLines.skuId),
          ),
        )
        .where(
          and(
            eq(outboundOrderLines.warehouseId, warehouseId),
            eq(outboundOrderLines.outboundOrderId, orderId),
          ),
        )
        .orderBy(asc(outboundOrderLines.createdAt), asc(outboundOrderLines.id)),
      database
        .select({
          id: outboundOrderAllocations.id,
          outboundOrderLineId: outboundOrderAllocations.outboundOrderLineId,
          skuId: outboundOrderAllocations.skuId,
          skuCode: skus.skuCode,
          batchId: outboundOrderAllocations.batchId,
          batchNumber: batches.batchNumber,
          expiryDate: batches.expiryDate,
          isBatchHeld: batches.isHeld,
          stage: outboundOrderAllocations.stage,
          locationType: outboundOrderAllocations.locationType,
          locationId: outboundOrderAllocations.locationId,
          canonicalAddress: bins.canonicalAddress,
          pickSequence: bins.pickSequence,
          isBinFrozen: bins.isFrozen,
          quantity: outboundOrderAllocations.quantity,
        })
        .from(outboundOrderAllocations)
        .innerJoin(
          skus,
          and(
            eq(skus.warehouseId, outboundOrderAllocations.warehouseId),
            eq(skus.id, outboundOrderAllocations.skuId),
          ),
        )
        .leftJoin(
          batches,
          and(
            eq(batches.warehouseId, outboundOrderAllocations.warehouseId),
            eq(batches.id, outboundOrderAllocations.batchId),
          ),
        )
        .leftJoin(
          bins,
          and(
            eq(bins.warehouseId, outboundOrderAllocations.warehouseId),
            eq(bins.id, outboundOrderAllocations.locationId),
          ),
        )
        .where(
          and(
            eq(outboundOrderAllocations.warehouseId, warehouseId),
            eq(outboundOrderAllocations.outboundOrderId, orderId),
          ),
        )
        .orderBy(asc(outboundOrderAllocations.createdAt), asc(outboundOrderAllocations.id)),
      database
        .select({
          id: outboundShippingParcels.id,
          parcelSequence: outboundShippingParcels.parcelSequence,
          totalParcels: outboundShippingParcels.totalParcels,
          parcelBarcode: outboundShippingParcels.parcelBarcode,
          expeditionBinId: outboundShippingParcels.expeditionBinId,
          expeditionBinCode: bins.canonicalAddress,
          status: outboundShippingParcels.status,
        })
        .from(outboundShippingParcels)
        .innerJoin(
          bins,
          and(
            eq(bins.warehouseId, outboundShippingParcels.warehouseId),
            eq(bins.id, outboundShippingParcels.expeditionBinId),
          ),
        )
        .where(
          and(
            eq(outboundShippingParcels.warehouseId, warehouseId),
            eq(outboundShippingParcels.outboundOrderId, orderId),
          ),
        )
        .orderBy(asc(outboundShippingParcels.parcelSequence)),
      database
        .select()
        .from(outboundDiscrepancies)
        .where(
          and(
            eq(outboundDiscrepancies.warehouseId, warehouseId),
            eq(outboundDiscrepancies.outboundOrderId, orderId),
          ),
        )
        .orderBy(asc(outboundDiscrepancies.createdAt)),
      database
        .select({
          id: warehouseTasks.id,
          taskType: warehouseTasks.taskType,
          status: warehouseTasks.status,
          sourceOrigin: warehouseTasks.sourceOrigin,
          needsTargetBin: warehouseTasks.needsTargetBin,
          isVip: warehouseTasks.isVip,
          sourceBinId: warehouseTasks.sourceBinId,
          targetBinId: warehouseTasks.targetBinId,
          skuId: warehouseTasks.skuId,
          batchId: warehouseTasks.batchId,
          quantity: warehouseTasks.quantity,
          assignedToUserId: warehouseTasks.assignedToUserId,
          pickedUpAt: warehouseTasks.pickedUpAt,
          createdAt: warehouseTasks.createdAt,
        })
        .from(warehouseTasks)
        .where(
          and(
            eq(warehouseTasks.warehouseId, warehouseId),
            eq(warehouseTasks.outboundOrderId, orderId),
          ),
        )
        .orderBy(asc(warehouseTasks.createdAt), asc(warehouseTasks.id)),
    ]);

    const parcelIds = parcelRows.map((p) => p.id);
    const parcelItemsByParcelId = new Map<string, OutboundOrderDetailParcel["items"][number][]>();
    if (parcelIds.length > 0) {
      const itemRows = await database
        .select({
          id: outboundShippingParcelItems.id,
          parcelId: outboundShippingParcelItems.parcelId,
          outboundOrderLineId: outboundShippingParcelItems.outboundOrderLineId,
          skuId: outboundShippingParcelItems.skuId,
          skuCode: skus.skuCode,
          batchId: outboundShippingParcelItems.batchId,
          batchNumber: batches.batchNumber,
          quantity: outboundShippingParcelItems.quantity,
        })
        .from(outboundShippingParcelItems)
        .innerJoin(
          skus,
          and(
            eq(skus.warehouseId, outboundShippingParcelItems.warehouseId),
            eq(skus.id, outboundShippingParcelItems.skuId),
          ),
        )
        .leftJoin(
          batches,
          and(
            eq(batches.warehouseId, outboundShippingParcelItems.warehouseId),
            eq(batches.id, outboundShippingParcelItems.batchId),
          ),
        )
        .where(
          and(
            eq(outboundShippingParcelItems.warehouseId, warehouseId),
            inArray(outboundShippingParcelItems.parcelId, parcelIds),
          ),
        );
      for (const item of itemRows) {
        const list = parcelItemsByParcelId.get(item.parcelId) ?? [];
        list.push({
          id: item.id,
          outboundOrderLineId: item.outboundOrderLineId,
          skuId: item.skuId,
          skuCode: item.skuCode,
          batchId: item.batchId,
          batchNumber: item.batchNumber,
          quantity: item.quantity,
        });
        parcelItemsByParcelId.set(item.parcelId, list);
      }
    }

    return {
      order: {
        ...header.order,
        status: header.order.status as OutboundOrderStatus,
        holdKind: (header.order.holdKind as OutboundHoldKind | null) ?? null,
        holdResolutionAction:
          (header.order.holdResolutionAction as OutboundOrderEntity["holdResolutionAction"]) ??
          null,
      },
      partnerName: header.partnerName,
      lines: lineRows,
      allocations: allocationRows.map((row) => ({
        ...row,
        stage: row.stage as OutboundAllocationStage,
        locationType: row.locationType as "bin" | "cart_user",
        isBatchHeld: row.isBatchHeld ?? false,
        isBinFrozen: row.isBinFrozen ?? false,
      })),
      parcels: parcelRows.map((p) => ({
        ...p,
        status: p.status as "active" | "shipped" | "voided",
        items: parcelItemsByParcelId.get(p.id) ?? [],
      })),
      discrepancies: discrepancyRows.map((d) => ({
        ...d,
        discrepancyKind: d.discrepancyKind as "shortage" | "damaged",
        resolutionStatus: d.resolutionStatus as
          | "open"
          | "resolved_short_ship"
          | "resolved_cancelled",
      })),
      tasks: taskRows,
    };
  }
}
