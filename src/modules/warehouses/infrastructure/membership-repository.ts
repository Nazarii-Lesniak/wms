import { and, asc, count, eq, gt, ne, or, sql } from "drizzle-orm";
import { getDatabase } from "@/shared/db/client";
import { users, type WarehouseMembershipRecord, warehouseMemberships } from "@/shared/db/schema";
import type { DatabaseTransaction } from "@/shared/db/transaction";
import { generateUuidV7 } from "@/shared/ids";
import type { OperationalRole } from "../domain";
import type { CursorPage } from "./warehouse-repository";

export interface WarehouseMemberView {
  readonly id: string;
  readonly warehouseId: string;
  readonly userId: string;
  readonly email: string;
  readonly username: string;
  readonly displayName: string;
  readonly isOwner: boolean;
  readonly grantedRoles: readonly OperationalRole[];
  readonly activeRole: OperationalRole;
  readonly createdAt: Date;
}

export class MembershipRepository {
  async findByWarehouseAndUser(
    warehouseId: string,
    userId: string,
  ): Promise<WarehouseMembershipRecord | null> {
    const database = getDatabase();
    const rows = await database
      .select()
      .from(warehouseMemberships)
      .where(
        and(
          eq(warehouseMemberships.warehouseId, warehouseId),
          eq(warehouseMemberships.userId, userId),
        ),
      )
      .limit(1);
    return rows[0] ?? null;
  }

  async findByWarehouseAndUserInTx(
    transaction: DatabaseTransaction,
    warehouseId: string,
    userId: string,
  ): Promise<WarehouseMembershipRecord | null> {
    const rows = await transaction
      .select()
      .from(warehouseMemberships)
      .where(
        and(
          eq(warehouseMemberships.warehouseId, warehouseId),
          eq(warehouseMemberships.userId, userId),
        ),
      )
      .limit(1);
    return rows[0] ?? null;
  }

  async findByIdInTx(
    transaction: DatabaseTransaction,
    warehouseId: string,
    membershipId: string,
  ): Promise<WarehouseMembershipRecord | null> {
    const rows = await transaction
      .select()
      .from(warehouseMemberships)
      .where(
        and(
          eq(warehouseMemberships.warehouseId, warehouseId),
          eq(warehouseMemberships.id, membershipId),
        ),
      )
      .limit(1);
    return rows[0] ?? null;
  }

  async countWarehouseMembers(
    transaction: DatabaseTransaction,
    warehouseId: string,
  ): Promise<number> {
    const rows = await transaction
      .select({ total: count() })
      .from(warehouseMemberships)
      .where(eq(warehouseMemberships.warehouseId, warehouseId));
    return Number(rows[0]?.total ?? 0);
  }

  async countWarehouseMembersReadOnly(warehouseId: string): Promise<number> {
    const database = getDatabase();
    const rows = await database
      .select({ total: count() })
      .from(warehouseMemberships)
      .where(eq(warehouseMemberships.warehouseId, warehouseId));
    return Number(rows[0]?.total ?? 0);
  }

  async countSystemAdministrators(
    transaction: DatabaseTransaction,
    warehouseId: string,
  ): Promise<number> {
    const rows = await transaction
      .select({ total: count() })
      .from(warehouseMemberships)
      .where(
        and(
          eq(warehouseMemberships.warehouseId, warehouseId),
          sql`(${warehouseMemberships.isOwner} = TRUE OR 'system_administrator' = ANY(${warehouseMemberships.grantedRoles}))`,
        ),
      );
    return Number(rows[0]?.total ?? 0);
  }

  async countOtherActiveRoleHoldersInTx(
    transaction: DatabaseTransaction,
    warehouseId: string,
    excludedUserId: string,
    targetRole: OperationalRole,
  ): Promise<number> {
    const rows = await transaction
      .select({ total: count() })
      .from(warehouseMemberships)
      .where(
        and(
          eq(warehouseMemberships.warehouseId, warehouseId),
          ne(warehouseMemberships.userId, excludedUserId),
          sql`(${warehouseMemberships.isOwner} = TRUE OR ${targetRole} = ANY(${warehouseMemberships.grantedRoles}))`,
        ),
      );
    return Number(rows[0]?.total ?? 0);
  }

  async listWarehouseMembers(
    warehouseId: string,
    pagination: { readonly after?: string; readonly limit: number },
  ): Promise<CursorPage<WarehouseMemberView>> {
    const database = getDatabase();
    const limit = Math.max(1, Math.min(pagination.limit, 100));
    const conditions = [eq(warehouseMemberships.warehouseId, warehouseId)];
    if (pagination.after) {
      conditions.push(gt(warehouseMemberships.id, pagination.after));
    }

    const rows = await database
      .select({
        membership: warehouseMemberships,
        email: users.email,
        username: users.username,
        displayName: users.displayName,
      })
      .from(warehouseMemberships)
      .innerJoin(users, eq(warehouseMemberships.userId, users.id))
      .where(and(...conditions))
      .orderBy(asc(warehouseMemberships.id))
      .limit(limit + 1);

    const hasMore = rows.length > limit;
    const sliced = hasMore ? rows.slice(0, limit) : rows;

    return {
      items: sliced.map((row) => ({
        id: row.membership.id,
        warehouseId: row.membership.warehouseId,
        userId: row.membership.userId,
        email: row.email,
        username: row.username,
        displayName: row.displayName,
        isOwner: row.membership.isOwner,
        grantedRoles: row.membership.grantedRoles as OperationalRole[],
        activeRole: row.membership.activeRole as OperationalRole,
        createdAt: row.membership.createdAt,
      })),
      nextCursor: hasMore ? (sliced.at(-1)?.membership.id ?? null) : null,
    };
  }

  async insertMembership(
    transaction: DatabaseTransaction,
    input: {
      readonly warehouseId: string;
      readonly userId: string;
      readonly isOwner: boolean;
      readonly grantedRoles: readonly OperationalRole[];
      readonly activeRole: OperationalRole;
    },
  ): Promise<WarehouseMembershipRecord> {
    const rows = await transaction
      .insert(warehouseMemberships)
      .values({
        id: generateUuidV7(),
        warehouseId: input.warehouseId,
        userId: input.userId,
        isOwner: input.isOwner,
        grantedRoles: [...input.grantedRoles],
        activeRole: input.activeRole,
      })
      .returning();

    const record = rows[0];
    if (!record) {
      throw new Error("Failed to insert warehouse membership.");
    }
    return record;
  }

  async updateActiveRole(
    warehouseId: string,
    userId: string,
    activeRole: OperationalRole,
  ): Promise<WarehouseMembershipRecord | null> {
    const database = getDatabase();
    const rows = await database
      .update(warehouseMemberships)
      .set({
        activeRole,
        roleClampedNoticePending: false,
        updatedAt: sql`NOW()`,
      })
      .where(
        and(
          eq(warehouseMemberships.warehouseId, warehouseId),
          eq(warehouseMemberships.userId, userId),
          or(
            eq(warehouseMemberships.isOwner, true),
            sql`${activeRole} = ANY(${warehouseMemberships.grantedRoles})`,
          ),
        ),
      )
      .returning();
    return rows[0] ?? null;
  }

  async updateActiveRoleInTx(
    transaction: DatabaseTransaction,
    warehouseId: string,
    userId: string,
    activeRole: OperationalRole,
  ): Promise<WarehouseMembershipRecord | null> {
    const rows = await transaction
      .update(warehouseMemberships)
      .set({
        activeRole,
        roleClampedNoticePending: false,
        updatedAt: sql`NOW()`,
      })
      .where(
        and(
          eq(warehouseMemberships.warehouseId, warehouseId),
          eq(warehouseMemberships.userId, userId),
          or(
            eq(warehouseMemberships.isOwner, true),
            sql`${activeRole} = ANY(${warehouseMemberships.grantedRoles})`,
          ),
        ),
      )
      .returning();
    return rows[0] ?? null;
  }

  async clearRoleClampedNotice(warehouseId: string, userId: string): Promise<boolean> {
    const database = getDatabase();
    const rows = await database
      .update(warehouseMemberships)
      .set({
        roleClampedNoticePending: false,
        updatedAt: sql`NOW()`,
      })
      .where(
        and(
          eq(warehouseMemberships.warehouseId, warehouseId),
          eq(warehouseMemberships.userId, userId),
          eq(warehouseMemberships.roleClampedNoticePending, true),
        ),
      )
      .returning({ id: warehouseMemberships.id });
    return rows.length > 0;
  }

  async updateGrantedRoles(
    transaction: DatabaseTransaction,
    warehouseId: string,
    membershipId: string,
    grantedRoles: readonly OperationalRole[],
    nextActiveRole: OperationalRole,
    roleClampedNoticePending: boolean,
  ): Promise<WarehouseMembershipRecord | null> {
    const rows = await transaction
      .update(warehouseMemberships)
      .set({
        grantedRoles: [...grantedRoles],
        activeRole: nextActiveRole,
        roleClampedNoticePending,
        updatedAt: sql`NOW()`,
      })
      .where(
        and(
          eq(warehouseMemberships.warehouseId, warehouseId),
          eq(warehouseMemberships.id, membershipId),
        ),
      )
      .returning();
    return rows[0] ?? null;
  }

  async deleteMembership(
    transaction: DatabaseTransaction,
    warehouseId: string,
    membershipId: string,
  ): Promise<boolean> {
    const rows = await transaction
      .delete(warehouseMemberships)
      .where(
        and(
          eq(warehouseMemberships.warehouseId, warehouseId),
          eq(warehouseMemberships.id, membershipId),
        ),
      )
      .returning({ id: warehouseMemberships.id });
    return rows.length > 0;
  }
}
