import { and, asc, desc, eq, gt, ilike, inArray, lt, or } from "drizzle-orm";
import { getDatabase } from "@/shared/db/client";
import { batches, bins, outboundOrders, skus, users, warehouseTasks } from "@/shared/db/schema";
import { isValidUuid } from "@/shared/ids";
import type { WarehouseTaskDirectoryItem } from "../application/ports";
import type { WarehouseTaskStatus, WarehouseTaskType } from "../domain";
import { clampTaskCursorLimit, type TaskCursorPage } from "./types";

export type { WarehouseTaskDirectoryItem };

export class TaskQueryRepository {
  async listTasks(
    warehouseId: string,
    filters: {
      readonly status?: WarehouseTaskStatus;
      readonly taskType?: WarehouseTaskType;
      readonly skuId?: string;
      readonly assignedToUserId?: string;
      readonly needsTargetBin?: boolean;
      readonly isVip?: boolean;
      readonly outboundOrderId?: string;
      readonly search?: string;
      readonly cursor?: string;
      readonly before?: string;
      readonly limit?: number;
    },
  ): Promise<TaskCursorPage<WarehouseTaskDirectoryItem>> {
    const database = getDatabase();
    const limit = clampTaskCursorLimit(filters.limit);
    const conditions = [eq(warehouseTasks.warehouseId, warehouseId)];

    if (filters.status) {
      conditions.push(eq(warehouseTasks.status, filters.status));
    }
    if (filters.taskType) {
      conditions.push(eq(warehouseTasks.taskType, filters.taskType));
    }
    if (filters.skuId && isValidUuid(filters.skuId)) {
      conditions.push(eq(warehouseTasks.skuId, filters.skuId));
    }
    if (filters.assignedToUserId && isValidUuid(filters.assignedToUserId)) {
      conditions.push(eq(warehouseTasks.assignedToUserId, filters.assignedToUserId));
    }
    if (filters.needsTargetBin !== undefined) {
      conditions.push(eq(warehouseTasks.needsTargetBin, filters.needsTargetBin));
    }
    if (filters.isVip !== undefined) {
      conditions.push(eq(warehouseTasks.isVip, filters.isVip));
    }
    if (filters.outboundOrderId && isValidUuid(filters.outboundOrderId)) {
      conditions.push(eq(warehouseTasks.outboundOrderId, filters.outboundOrderId));
    }
    if (filters.search?.trim()) {
      const term = `%${filters.search.trim()}%`;
      const searchCond = or(
        ilike(skus.skuCode, term),
        ilike(skus.name, term),
        ilike(outboundOrders.orderNumber, term),
      );
      if (searchCond) {
        conditions.push(searchCond);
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
                lt(warehouseTasks.createdAt, cursorDate),
                and(eq(warehouseTasks.createdAt, cursorDate), lt(warehouseTasks.id, cursorId)),
              )
            : or(
                gt(warehouseTasks.createdAt, cursorDate),
                and(eq(warehouseTasks.createdAt, cursorDate), gt(warehouseTasks.id, cursorId)),
              );
          const cursorCondition =
            cursorIsVip !== null
              ? isBackward
                ? or(
                    ...(!cursorIsVip ? [eq(warehouseTasks.isVip, true)] : []),
                    and(eq(warehouseTasks.isVip, cursorIsVip), sameVipTail),
                  )
                : or(
                    ...(cursorIsVip ? [eq(warehouseTasks.isVip, false)] : []),
                    and(eq(warehouseTasks.isVip, cursorIsVip), sameVipTail),
                  )
              : sameVipTail;
          if (cursorCondition) {
            conditions.push(cursorCondition);
          }
        }
      }
    }

    const rows = await database
      .select({
        id: warehouseTasks.id,
        warehouseId: warehouseTasks.warehouseId,
        taskType: warehouseTasks.taskType,
        status: warehouseTasks.status,
        needsTargetBin: warehouseTasks.needsTargetBin,
        sourceOrigin: warehouseTasks.sourceOrigin,
        outboundOrderId: warehouseTasks.outboundOrderId,
        outboundOrderNumber: outboundOrders.orderNumber,
        isVip: warehouseTasks.isVip,
        sourceBinId: warehouseTasks.sourceBinId,
        targetBinId: warehouseTasks.targetBinId,
        skuId: warehouseTasks.skuId,
        skuCode: skus.skuCode,
        skuName: skus.name,
        batchId: warehouseTasks.batchId,
        batchNumber: batches.batchNumber,
        quantity: warehouseTasks.quantity,
        assignedToUserId: warehouseTasks.assignedToUserId,
        assignedToDisplayName: users.displayName,
        pickedUpAt: warehouseTasks.pickedUpAt,
        createdAt: warehouseTasks.createdAt,
      })
      .from(warehouseTasks)
      .leftJoin(
        skus,
        and(eq(skus.warehouseId, warehouseTasks.warehouseId), eq(skus.id, warehouseTasks.skuId)),
      )
      .leftJoin(
        outboundOrders,
        and(
          eq(outboundOrders.warehouseId, warehouseTasks.warehouseId),
          eq(outboundOrders.id, warehouseTasks.outboundOrderId),
        ),
      )
      .leftJoin(
        batches,
        and(
          eq(batches.warehouseId, warehouseTasks.warehouseId),
          eq(batches.id, warehouseTasks.batchId),
        ),
      )
      .leftJoin(users, eq(users.id, warehouseTasks.assignedToUserId))
      .where(and(...conditions))
      .orderBy(
        ...(isBackward
          ? [asc(warehouseTasks.isVip), desc(warehouseTasks.createdAt), desc(warehouseTasks.id)]
          : [desc(warehouseTasks.isVip), asc(warehouseTasks.createdAt), asc(warehouseTasks.id)]),
      )
      .limit(limit + 1);

    const hasMoreInDirection = rows.length > limit;
    const rawSliced = hasMoreInDirection ? rows.slice(0, limit) : rows;
    const sliced = isBackward ? [...rawSliced].reverse() : rawSliced;
    const hasNext = isBackward ? sliced.length > 0 : hasMoreInDirection;
    const hasPrev = isBackward ? hasMoreInDirection : Boolean(filters.cursor);
    const last = sliced[sliced.length - 1];

    const binRows = await database
      .select({ id: bins.id, canonicalAddress: bins.canonicalAddress })
      .from(bins)
      .where(eq(bins.warehouseId, warehouseId));
    const binAddressMap = new Map(binRows.map((row) => [row.id, row.canonicalAddress]));

    return {
      items: sliced.map((row) => ({
        ...row,
        sourceBinId: row.sourceBinId ?? "",
        skuId: row.skuId ?? "",
        skuCode: row.skuCode ?? "",
        skuName: row.skuName ?? "",
        quantity: row.quantity ?? 0,
        taskType: row.taskType as WarehouseTaskType,
        status: row.status as WarehouseTaskStatus,
        sourceBinAddress: row.sourceBinId
          ? (binAddressMap.get(row.sourceBinId) ?? row.sourceBinId)
          : "",
        targetBinAddress: row.targetBinId
          ? (binAddressMap.get(row.targetBinId) ?? row.targetBinId)
          : null,
      })),
      hasNext,
      hasPrev,
      nextCursor:
        hasNext && last
          ? `${last.isVip ? "1" : "0"}|${last.createdAt.toISOString()}|${last.id}`
          : null,
    };
  }

  async getTaskDetail(
    warehouseId: string,
    taskId: string,
  ): Promise<WarehouseTaskDirectoryItem | null> {
    const database = getDatabase();
    const rows = await database
      .select({
        id: warehouseTasks.id,
        warehouseId: warehouseTasks.warehouseId,
        taskType: warehouseTasks.taskType,
        status: warehouseTasks.status,
        needsTargetBin: warehouseTasks.needsTargetBin,
        sourceOrigin: warehouseTasks.sourceOrigin,
        outboundOrderId: warehouseTasks.outboundOrderId,
        outboundOrderNumber: outboundOrders.orderNumber,
        isVip: warehouseTasks.isVip,
        sourceBinId: warehouseTasks.sourceBinId,
        targetBinId: warehouseTasks.targetBinId,
        skuId: warehouseTasks.skuId,
        skuCode: skus.skuCode,
        skuName: skus.name,
        batchId: warehouseTasks.batchId,
        batchNumber: batches.batchNumber,
        quantity: warehouseTasks.quantity,
        assignedToUserId: warehouseTasks.assignedToUserId,
        assignedToDisplayName: users.displayName,
        pickedUpAt: warehouseTasks.pickedUpAt,
        createdAt: warehouseTasks.createdAt,
      })
      .from(warehouseTasks)
      .leftJoin(
        skus,
        and(eq(skus.warehouseId, warehouseTasks.warehouseId), eq(skus.id, warehouseTasks.skuId)),
      )
      .leftJoin(
        outboundOrders,
        and(
          eq(outboundOrders.warehouseId, warehouseTasks.warehouseId),
          eq(outboundOrders.id, warehouseTasks.outboundOrderId),
        ),
      )
      .leftJoin(
        batches,
        and(
          eq(batches.warehouseId, warehouseTasks.warehouseId),
          eq(batches.id, warehouseTasks.batchId),
        ),
      )
      .leftJoin(users, eq(users.id, warehouseTasks.assignedToUserId))
      .where(and(eq(warehouseTasks.warehouseId, warehouseId), eq(warehouseTasks.id, taskId)))
      .limit(1);

    const row = rows[0];
    if (!row) {
      return null;
    }

    const binIds = [
      ...(row.sourceBinId ? [row.sourceBinId] : []),
      ...(row.targetBinId ? [row.targetBinId] : []),
    ];
    const binRows =
      binIds.length > 0
        ? await database
            .select({ id: bins.id, canonicalAddress: bins.canonicalAddress })
            .from(bins)
            .where(and(eq(bins.warehouseId, warehouseId), inArray(bins.id, binIds)))
        : [];
    const binAddressMap = new Map(binRows.map((item) => [item.id, item.canonicalAddress]));

    return {
      ...row,
      sourceBinId: row.sourceBinId ?? "",
      skuId: row.skuId ?? "",
      skuCode: row.skuCode ?? "",
      skuName: row.skuName ?? "",
      quantity: row.quantity ?? 0,
      taskType: row.taskType as WarehouseTaskType,
      status: row.status as WarehouseTaskStatus,
      sourceBinAddress: row.sourceBinId
        ? (binAddressMap.get(row.sourceBinId) ?? row.sourceBinId)
        : "",
      targetBinAddress: row.targetBinId
        ? (binAddressMap.get(row.targetBinId) ?? row.targetBinId)
        : null,
    };
  }
}
