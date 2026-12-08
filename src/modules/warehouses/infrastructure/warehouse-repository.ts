import { and, asc, count, eq, gt, sql } from "drizzle-orm";
import { getDatabase } from "@/shared/db/client";
import {
  users,
  type WarehouseMembershipRecord,
  type WarehouseRecord,
  warehouseMemberships,
  warehouses,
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
    const deleted = await transaction
      .delete(warehouses)
      .where(eq(warehouses.id, warehouseId))
      .returning({ id: warehouses.id });
    return deleted.length > 0;
  }
}
