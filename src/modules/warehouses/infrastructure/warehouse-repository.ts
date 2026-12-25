import { and, asc, count, eq, gt, sql } from "drizzle-orm";
import { getDatabase } from "@/shared/db/client";
import {
  asnLines,
  asns,
  auditBalanceViewLogs,
  batches,
  batchHoldEvents,
  binFreezeEvents,
  binFreezeHolds,
  bins,
  catalogBarcodes,
  cycleCountCampaignBins,
  cycleCountCampaigns,
  discrepancyAdjustmentLines,
  discrepancyAdjustments,
  expectedCommitments,
  inboundReceiptBatches,
  outboundDiscrepancies,
  outboundOrderAllocations,
  outboundOrderLines,
  outboundOrders,
  outboundShippingParcelItems,
  outboundShippingParcels,
  partners,
  putawayRules,
  quarantineDispositions,
  skuCategories,
  skuPackaging,
  skus,
  stockLedgerEntries,
  stockQuants,
  unmatchedFindings,
  users,
  type WarehouseMembershipRecord,
  type WarehouseRecord,
  warehouseInvitations,
  warehouseMemberships,
  warehouses,
  warehouseTasks,
  zones,
} from "@/shared/db/schema";
import type { DatabaseTransaction } from "@/shared/db/transaction";
import { generateUuidV7 } from "@/shared/ids";
import type { OperationalRole } from "../domain";

export interface CursorPage<TItem> {
  readonly items: readonly TItem[];
  readonly nextCursor: string | null;
}

export interface AccessibleWarehouseSummary {
  readonly warehouse: WarehouseRecord;
  readonly membership: {
    readonly id: string;
    readonly isOwner: boolean;
    readonly grantedRoles: readonly OperationalRole[];
    readonly activeRole: OperationalRole;
  };
}

export class WarehouseRepository {
  async findWarehouseIsSandboxInTx(
    transaction: DatabaseTransaction,
    warehouseId: string,
  ): Promise<{ readonly id: string; readonly isSandbox: boolean } | null> {
    const rows = await transaction
      .select({ id: warehouses.id, isSandbox: warehouses.isSandbox })
      .from(warehouses)
      .where(eq(warehouses.id, warehouseId))
      .limit(1);
    return rows[0] ?? null;
  }

  async lockUserRowForUpdate(transaction: DatabaseTransaction, userId: string): Promise<void> {
    await transaction
      .select({ id: users.id })
      .from(users)
      .where(eq(users.id, userId))
      .for("update");
  }

  async lockWarehouseRowForUpdate(
    transaction: DatabaseTransaction,
    warehouseId: string,
  ): Promise<WarehouseRecord | null> {
    const rows = await transaction
      .select()
      .from(warehouses)
      .where(eq(warehouses.id, warehouseId))
      .for("update");
    return rows[0] ?? null;
  }

  async findById(warehouseId: string): Promise<WarehouseRecord | null> {
    const database = getDatabase();
    const rows = await database
      .select()
      .from(warehouses)
      .where(eq(warehouses.id, warehouseId))
      .limit(1);
    return rows[0] ?? null;
  }

  async countOwnedCustomWarehouses(
    transaction: DatabaseTransaction,
    ownerId: string,
  ): Promise<number> {
    const rows = await transaction
      .select({ total: count() })
      .from(warehouses)
      .where(and(eq(warehouses.ownerId, ownerId), eq(warehouses.isSandbox, false)));
    return Number(rows[0]?.total ?? 0);
  }

  async countOwnedCustomWarehousesReadOnly(ownerId: string): Promise<number> {
    const database = getDatabase();
    const rows = await database
      .select({ total: count() })
      .from(warehouses)
      .where(and(eq(warehouses.ownerId, ownerId), eq(warehouses.isSandbox, false)));
    return Number(rows[0]?.total ?? 0);
  }

  async listAccessibleWarehouses(
    userId: string,
    pagination: { readonly after?: string; readonly limit: number },
  ): Promise<CursorPage<AccessibleWarehouseSummary>> {
    const database = getDatabase();
    const limit = Math.max(1, Math.min(pagination.limit, 100));
    const conditions = [eq(warehouseMemberships.userId, userId)];
    if (pagination.after) {
      conditions.push(gt(warehouses.id, pagination.after));
    }

    const rows = await database
      .select({
        warehouse: warehouses,
        membership: warehouseMemberships,
      })
      .from(warehouseMemberships)
      .innerJoin(warehouses, eq(warehouseMemberships.warehouseId, warehouses.id))
      .where(and(...conditions))
      .orderBy(asc(warehouseMemberships.createdAt), asc(warehouses.id))
      .limit(limit + 1);

    const hasMore = rows.length > limit;
    const sliced = hasMore ? rows.slice(0, limit) : rows;
    const items: AccessibleWarehouseSummary[] = sliced.map((row) => ({
      warehouse: row.warehouse,
      membership: {
        id: row.membership.id,
        isOwner: row.membership.isOwner,
        grantedRoles: row.membership.grantedRoles as OperationalRole[],
        activeRole: row.membership.activeRole as OperationalRole,
      },
    }));

    return {
      items,
      nextCursor: hasMore ? (sliced.at(-1)?.warehouse.id ?? null) : null,
    };
  }

  async createWarehouseWithOwnerSeat(
    transaction: DatabaseTransaction,
    input: {
      readonly ownerId: string;
      readonly name: string;
      readonly address: string | null;
      readonly timezone: string;
    },
  ): Promise<{
    readonly warehouse: WarehouseRecord;
    readonly membership: WarehouseMembershipRecord;
  }> {
    const warehouseId = generateUuidV7();
    const membershipId = generateUuidV7();

    const insertedWarehouses = await transaction
      .insert(warehouses)
      .values({
        id: warehouseId,
        ownerId: input.ownerId,
        name: input.name,
        address: input.address,
        timezone: input.timezone,
        isSandbox: false,
      })
      .returning();

    const warehouse = insertedWarehouses[0];
    if (!warehouse) {
      throw new Error("Failed to insert warehouse row.");
    }

    const insertedMemberships = await transaction
      .insert(warehouseMemberships)
      .values({
        id: membershipId,
        warehouseId,
        userId: input.ownerId,
        isOwner: true,
        grantedRoles: ["system_administrator"],
        activeRole: "system_administrator",
      })
      .returning();

    const membership = insertedMemberships[0];
    if (!membership) {
      throw new Error("Failed to insert owner membership row.");
    }

    return { warehouse, membership };
  }

  async updateWarehouseMetadata(
    transaction: DatabaseTransaction,
    warehouseId: string,
    input: { readonly name: string; readonly address: string | null; readonly timezone: string },
  ): Promise<WarehouseRecord | null> {
    const rows = await transaction
      .update(warehouses)
      .set({
        name: input.name,
        address: input.address,
        timezone: input.timezone,
        updatedAt: sql`NOW()`,
      })
      .where(eq(warehouses.id, warehouseId))
      .returning();
    return rows[0] ?? null;
  }

  async deleteWarehouseCascade(
    transaction: DatabaseTransaction,
    warehouseId: string,
  ): Promise<boolean> {
    await transaction
      .delete(auditBalanceViewLogs)
      .where(eq(auditBalanceViewLogs.warehouseId, warehouseId));
    await transaction
      .delete(cycleCountCampaignBins)
      .where(eq(cycleCountCampaignBins.warehouseId, warehouseId));
    await transaction
      .delete(unmatchedFindings)
      .where(eq(unmatchedFindings.warehouseId, warehouseId));
    await transaction
      .delete(discrepancyAdjustmentLines)
      .where(eq(discrepancyAdjustmentLines.warehouseId, warehouseId));
    await transaction
      .delete(discrepancyAdjustments)
      .where(eq(discrepancyAdjustments.warehouseId, warehouseId));
    await transaction
      .delete(cycleCountCampaigns)
      .where(eq(cycleCountCampaigns.warehouseId, warehouseId));

    // Delete warehouseTasks before outbound/inbound/inventory rows that it references via RESTRICT FKs.
    await transaction.delete(warehouseTasks).where(eq(warehouseTasks.warehouseId, warehouseId));

    await transaction
      .delete(outboundDiscrepancies)
      .where(eq(outboundDiscrepancies.warehouseId, warehouseId));
    await transaction
      .delete(outboundShippingParcelItems)
      .where(eq(outboundShippingParcelItems.warehouseId, warehouseId));
    await transaction
      .delete(outboundShippingParcels)
      .where(eq(outboundShippingParcels.warehouseId, warehouseId));
    await transaction
      .delete(outboundOrderAllocations)
      .where(eq(outboundOrderAllocations.warehouseId, warehouseId));
    await transaction
      .delete(outboundOrderLines)
      .where(eq(outboundOrderLines.warehouseId, warehouseId));
    await transaction.delete(outboundOrders).where(eq(outboundOrders.warehouseId, warehouseId));

    await transaction
      .delete(quarantineDispositions)
      .where(eq(quarantineDispositions.warehouseId, warehouseId));
    await transaction
      .delete(inboundReceiptBatches)
      .where(eq(inboundReceiptBatches.warehouseId, warehouseId));
    await transaction.delete(asnLines).where(eq(asnLines.warehouseId, warehouseId));
    await transaction.delete(asns).where(eq(asns.warehouseId, warehouseId));

    await transaction
      .delete(expectedCommitments)
      .where(eq(expectedCommitments.warehouseId, warehouseId));
    await transaction
      .delete(stockLedgerEntries)
      .where(eq(stockLedgerEntries.warehouseId, warehouseId));
    await transaction.delete(stockQuants).where(eq(stockQuants.warehouseId, warehouseId));
    await transaction.delete(putawayRules).where(eq(putawayRules.warehouseId, warehouseId));

    await transaction.delete(batchHoldEvents).where(eq(batchHoldEvents.warehouseId, warehouseId));
    await transaction.delete(batches).where(eq(batches.warehouseId, warehouseId));
    await transaction.delete(catalogBarcodes).where(eq(catalogBarcodes.warehouseId, warehouseId));
    await transaction.delete(skuPackaging).where(eq(skuPackaging.warehouseId, warehouseId));
    await transaction.delete(skus).where(eq(skus.warehouseId, warehouseId));
    await transaction.delete(skuCategories).where(eq(skuCategories.warehouseId, warehouseId));
    await transaction.delete(partners).where(eq(partners.warehouseId, warehouseId));

    await transaction.delete(binFreezeHolds).where(eq(binFreezeHolds.warehouseId, warehouseId));
    await transaction.delete(binFreezeEvents).where(eq(binFreezeEvents.warehouseId, warehouseId));
    await transaction.delete(bins).where(eq(bins.warehouseId, warehouseId));
    await transaction.delete(zones).where(eq(zones.warehouseId, warehouseId));

    await transaction
      .delete(warehouseInvitations)
      .where(eq(warehouseInvitations.warehouseId, warehouseId));
    await transaction
      .delete(warehouseMemberships)
      .where(eq(warehouseMemberships.warehouseId, warehouseId));

    const deleted = await transaction
      .delete(warehouses)
      .where(eq(warehouses.id, warehouseId))
      .returning({ id: warehouses.id });
    return deleted.length > 0;
  }
}
