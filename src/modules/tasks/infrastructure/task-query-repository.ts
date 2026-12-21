import { and, asc, eq, gt, ilike, inArray, or } from "drizzle-orm";
import { getDatabase } from "@/shared/db/client";
import { batches, bins, skus, users, warehouseTasks } from "@/shared/db/schema";
import { isValidUuid } from "@/shared/ids";
import type { WarehouseTaskStatus } from "../domain";
import { clampTaskCursorLimit, type TaskCursorPage } from "./types";

export interface WarehouseTaskDirectoryItem {
  readonly id: string;
  readonly warehouseId: string;
  readonly taskType: "putaway";
  readonly status: WarehouseTaskStatus;
  readonly needsTargetBin: boolean;
  readonly sourceOrigin: string;
  readonly sourceBinId: string;
  readonly sourceBinAddress: string;
  readonly targetBinId: string | null;
  readonly targetBinAddress: string | null;
  readonly skuId: string;
  readonly skuCode: string;
  readonly skuName: string;
  readonly batchId: string | null;
  readonly batchNumber: string | null;
  readonly quantity: number;
  readonly assignedToUserId: string | null;
  readonly assignedToDisplayName: string | null;
  readonly pickedUpAt: Date | null;
  readonly createdAt: Date;
}

export class TaskQueryRepository {
  async listTasks(
    warehouseId: string,
    filters: {
      readonly status?: WarehouseTaskStatus;
      readonly skuId?: string;
      readonly assignedToUserId?: string;
      readonly needsTargetBin?: boolean;
      readonly search?: string;
      readonly cursor?: string;
      readonly limit?: number;
    },
  ): Promise<TaskCursorPage<WarehouseTaskDirectoryItem>> {
    const database = getDatabase();
    const limit = clampTaskCursorLimit(filters.limit);
    const conditions = [eq(warehouseTasks.warehouseId, warehouseId)];

    if (filters.status) {
      conditions.push(eq(warehouseTasks.status, filters.status));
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
    if (filters.search?.trim()) {
      const term = `%${filters.search.trim()}%`;
      const searchCond = or(ilike(skus.skuCode, term), ilike(skus.name, term));
      if (searchCond) {
        conditions.push(searchCond);
      }
    }
    if (filters.cursor) {
      const [createdIso, cursorId] = filters.cursor.split("|");
      if (createdIso && cursorId && isValidUuid(cursorId)) {
        const cursorDate = new Date(createdIso);
        if (!Number.isNaN(cursorDate.getTime())) {
          const cursorCondition = or(
            gt(warehouseTasks.createdAt, cursorDate),
            and(eq(warehouseTasks.createdAt, cursorDate), gt(warehouseTasks.id, cursorId)),
          );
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
      .innerJoin(
        skus,
        and(eq(skus.warehouseId, warehouseTasks.warehouseId), eq(skus.id, warehouseTasks.skuId)),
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
      .orderBy(asc(warehouseTasks.createdAt), asc(warehouseTasks.id))
      .limit(limit + 1);

    const hasNext = rows.length > limit;
    const sliced = hasNext ? rows.slice(0, limit) : rows;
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
        quantity: row.quantity ?? 0,
        taskType: "putaway" as const,
        status: row.status as WarehouseTaskStatus,
        sourceBinAddress: row.sourceBinId
          ? (binAddressMap.get(row.sourceBinId) ?? row.sourceBinId)
          : "",
        targetBinAddress: row.targetBinId
          ? (binAddressMap.get(row.targetBinId) ?? row.targetBinId)
          : null,
      })),
      hasNext,
      nextCursor: hasNext && last ? `${last.createdAt.toISOString()}|${last.id}` : null,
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
      .innerJoin(
        skus,
        and(eq(skus.warehouseId, warehouseTasks.warehouseId), eq(skus.id, warehouseTasks.skuId)),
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
      quantity: row.quantity ?? 0,
      taskType: "putaway" as const,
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
