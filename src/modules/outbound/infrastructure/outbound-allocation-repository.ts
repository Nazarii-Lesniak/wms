import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { outboundOrderAllocations, outboundOrders } from "@/shared/db/schema";
import type { OutboundAllocationStage } from "../domain";
import { type OutboundOrderAllocationEntity, toDrizzleTransaction } from "./types";

function mapAllocation(
  record: typeof outboundOrderAllocations.$inferSelect,
): OutboundOrderAllocationEntity {
  return {
    id: record.id,
    warehouseId: record.warehouseId,
    outboundOrderId: record.outboundOrderId,
    outboundOrderLineId: record.outboundOrderLineId,
    skuId: record.skuId,
    batchId: record.batchId,
    stage: record.stage as OutboundAllocationStage,
    locationType: record.locationType as "bin" | "cart_user",
    locationId: record.locationId,
    quantity: record.quantity,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

export class OutboundAllocationRepository {
  async insertAllocationsBatchInTx(
    transaction: unknown,
    inputs: readonly {
      readonly id: string;
      readonly warehouseId: string;
      readonly outboundOrderId: string;
      readonly outboundOrderLineId: string;
      readonly skuId: string;
      readonly batchId: string | null;
      readonly stage: OutboundAllocationStage;
      readonly locationType: "bin" | "cart_user";
      readonly locationId: string;
      readonly quantity: number;
    }[],
  ): Promise<readonly OutboundOrderAllocationEntity[]> {
    if (inputs.length === 0) {
      return [];
    }
    const tx = toDrizzleTransaction(transaction);
    const rows = await tx
      .insert(outboundOrderAllocations)
      .values([...inputs])
      .returning();
    return rows.map(mapAllocation);
  }

  async listByOrderInTxForUpdate(
    transaction: unknown,
    warehouseId: string,
    orderId: string,
    stages?: readonly OutboundAllocationStage[],
  ): Promise<readonly OutboundOrderAllocationEntity[]> {
    const tx = toDrizzleTransaction(transaction);
    const conditions = [
      eq(outboundOrderAllocations.warehouseId, warehouseId),
      eq(outboundOrderAllocations.outboundOrderId, orderId),
    ];
    if (stages && stages.length > 0) {
      conditions.push(inArray(outboundOrderAllocations.stage, [...stages]));
    }
    const rows = await tx
      .select()
      .from(outboundOrderAllocations)
      .where(and(...conditions))
      .orderBy(asc(outboundOrderAllocations.createdAt), asc(outboundOrderAllocations.id))
      .for("update");
    return rows.map(mapAllocation);
  }

  async updateAllocationInTx(
    transaction: unknown,
    warehouseId: string,
    allocationId: string,
    patch: Partial<{
      readonly stage: OutboundAllocationStage;
      readonly locationType: "bin" | "cart_user";
      readonly locationId: string;
      readonly quantity: number;
    }>,
  ): Promise<OutboundOrderAllocationEntity | null> {
    const tx = toDrizzleTransaction(transaction);
    const rows = await tx
      .update(outboundOrderAllocations)
      .set({
        ...patch,
        updatedAt: sql`NOW()`,
      })
      .where(
        and(
          eq(outboundOrderAllocations.warehouseId, warehouseId),
          eq(outboundOrderAllocations.id, allocationId),
        ),
      )
      .returning();
    return rows[0] ? mapAllocation(rows[0]) : null;
  }

  async listActiveStorageAllocationsOldestFirstInTxForUpdate(
    transaction: unknown,
    warehouseId: string,
    sourceBinId: string,
    skuId: string,
    batchId: string | null,
  ): Promise<readonly (OutboundOrderAllocationEntity & { readonly orderStatus: string })[]> {
    const tx = toDrizzleTransaction(transaction);
    const rows = await tx
      .select({
        allocation: outboundOrderAllocations,
        orderStatus: outboundOrders.status,
      })
      .from(outboundOrderAllocations)
      .innerJoin(
        outboundOrders,
        and(
          eq(outboundOrders.warehouseId, outboundOrderAllocations.warehouseId),
          eq(outboundOrders.id, outboundOrderAllocations.outboundOrderId),
        ),
      )
      .where(
        and(
          eq(outboundOrderAllocations.warehouseId, warehouseId),
          eq(outboundOrderAllocations.locationType, "bin"),
          eq(outboundOrderAllocations.locationId, sourceBinId),
          eq(outboundOrderAllocations.stage, "allocated_storage"),
          eq(outboundOrderAllocations.skuId, skuId),
          batchId === null
            ? sql`${outboundOrderAllocations.batchId} IS NULL`
            : eq(outboundOrderAllocations.batchId, batchId),
        ),
      )
      .orderBy(asc(outboundOrderAllocations.createdAt), asc(outboundOrderAllocations.id))
      .for("update");

    return rows.map((row) => ({
      ...mapAllocation(row.allocation),
      orderStatus: row.orderStatus,
    }));
  }

  async countActiveReferencesInTx(
    transaction: unknown,
    warehouseId: string,
    locationType: "bin" | "cart_user",
    locationId: string,
  ): Promise<number> {
    const tx = toDrizzleTransaction(transaction);
    const rows = await tx
      .select({ count: sql<number>`count(*)::int` })
      .from(outboundOrderAllocations)
      .where(
        and(
          eq(outboundOrderAllocations.warehouseId, warehouseId),
          eq(outboundOrderAllocations.locationType, locationType),
          eq(outboundOrderAllocations.locationId, locationId),
          inArray(outboundOrderAllocations.stage, [
            "allocated_storage",
            "in_cart",
            "staged_packing",
            "staged_expedition",
            "putback_pending",
          ]),
        ),
      );
    return rows[0]?.count ?? 0;
  }

  async countInFlightOrdersForStagingZoneTypeInTx(
    transaction: unknown,
    warehouseId: string,
  ): Promise<number> {
    const tx = toDrizzleTransaction(transaction);
    const rows = await tx
      .select({ count: sql<number>`count(*)::int` })
      .from(outboundOrders)
      .where(
        and(
          eq(outboundOrders.warehouseId, warehouseId),
          inArray(outboundOrders.status, [
            "allocated",
            "in_picking",
            "picked",
            "checked",
            "packed",
          ]),
        ),
      );
    return rows[0]?.count ?? 0;
  }
}
