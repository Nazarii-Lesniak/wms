import { createHash, randomBytes } from "node:crypto";
import { and, count, desc, eq, gt, lt, sql } from "drizzle-orm";
import { getDatabase } from "@/shared/db/client";
import {
  type WarehouseInvitationRecord,
  warehouseInvitations,
  warehouses,
} from "@/shared/db/schema";
import type { DatabaseTransaction } from "@/shared/db/transaction";
import { generateUuidV7 } from "@/shared/ids";
import type { OperationalRole } from "../domain";
import type { CursorPage } from "./warehouse-repository";

export type InvitationDisplayStatus = "pending" | "redeemed" | "revoked" | "expired";

export interface WarehouseInvitationView {
  readonly id: string;
  readonly warehouseId: string;
  readonly grantedRoles: readonly OperationalRole[];
  readonly status: "pending" | "redeemed" | "revoked";
  readonly displayStatus: InvitationDisplayStatus;
  readonly expiresAt: Date;
  readonly createdAt: Date;
  readonly redeemedAt: Date | null;
  readonly revokedAt: Date | null;
}

export interface InvitationInspectionRecord {
  readonly invitation: WarehouseInvitationRecord;
  readonly warehouseName: string;
}

export function generateRawInvitationToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashInvitationToken(rawToken: string): string {
  return createHash("sha256").update(rawToken).digest("hex");
}

export function computeInvitationDisplayStatus(
  status: string,
  expiresAt: Date,
  now: Date = new Date(),
): InvitationDisplayStatus {
  if (status === "pending" && expiresAt.getTime() <= now.getTime()) {
    return "expired";
  }
  if (status === "redeemed" || status === "revoked") {
    return status;
  }
  return "pending";
}

export class InvitationRepository {
  async countUnexpiredPending(
    transaction: DatabaseTransaction,
    warehouseId: string,
  ): Promise<number> {
    const rows = await transaction
      .select({ total: count() })
      .from(warehouseInvitations)
      .where(
        and(
          eq(warehouseInvitations.warehouseId, warehouseId),
          eq(warehouseInvitations.status, "pending"),
          gt(warehouseInvitations.expiresAt, sql`NOW()`),
        ),
      );
    return Number(rows[0]?.total ?? 0);
  }

  async countUnexpiredPendingReadOnly(warehouseId: string): Promise<number> {
    const database = getDatabase();
    const rows = await database
      .select({ total: count() })
      .from(warehouseInvitations)
      .where(
        and(
          eq(warehouseInvitations.warehouseId, warehouseId),
          eq(warehouseInvitations.status, "pending"),
          gt(warehouseInvitations.expiresAt, sql`NOW()`),
        ),
      );
    return Number(rows[0]?.total ?? 0);
  }

  async listWarehouseInvitations(
    warehouseId: string,
    pagination: { readonly after?: string; readonly limit: number },
  ): Promise<CursorPage<WarehouseInvitationView>> {
    const database = getDatabase();
    const limit = Math.max(1, Math.min(pagination.limit, 100));
    const conditions = [eq(warehouseInvitations.warehouseId, warehouseId)];
    if (pagination.after) {
      conditions.push(lt(warehouseInvitations.id, pagination.after));
    }

    const rows = await database
      .select()
      .from(warehouseInvitations)
      .where(and(...conditions))
      .orderBy(desc(warehouseInvitations.id))
      .limit(limit + 1);

    const hasMore = rows.length > limit;
    const sliced = hasMore ? rows.slice(0, limit) : rows;
    const now = new Date();

    return {
      items: sliced.map((row) => ({
        id: row.id,
        warehouseId: row.warehouseId,
        grantedRoles: row.grantedRoles as OperationalRole[],
        status: row.status as "pending" | "redeemed" | "revoked",
        displayStatus: computeInvitationDisplayStatus(row.status, row.expiresAt, now),
        expiresAt: row.expiresAt,
        createdAt: row.createdAt,
        redeemedAt: row.redeemedAt,
        revokedAt: row.revokedAt,
      })),
      nextCursor: hasMore ? (sliced.at(-1)?.id ?? null) : null,
    };
  }

  async insertInvitation(
    transaction: DatabaseTransaction,
    input: {
      readonly warehouseId: string;
      readonly createdByUserId: string;
      readonly tokenHash: string;
      readonly grantedRoles: readonly OperationalRole[];
      readonly expiresAt: Date;
      readonly createdAt?: Date;
    },
  ): Promise<WarehouseInvitationRecord> {
    const rows = await transaction
      .insert(warehouseInvitations)
      .values({
        id: generateUuidV7(),
        warehouseId: input.warehouseId,
        createdByUserId: input.createdByUserId,
        tokenHash: input.tokenHash,
        grantedRoles: [...input.grantedRoles],
        status: "pending",
        expiresAt: input.expiresAt,
        ...(input.createdAt ? { createdAt: input.createdAt } : {}),
      })
      .returning();

    const record = rows[0];
    if (!record) {
      throw new Error("Failed to insert warehouse invitation.");
    }
    return record;
  }

  async findByTokenHash(tokenHash: string): Promise<InvitationInspectionRecord | null> {
    const database = getDatabase();
    const rows = await database
      .select({
        invitation: warehouseInvitations,
        warehouseName: warehouses.name,
      })
      .from(warehouseInvitations)
      .innerJoin(warehouses, eq(warehouseInvitations.warehouseId, warehouses.id))
      .where(eq(warehouseInvitations.tokenHash, tokenHash))
      .limit(1);

    return rows[0] ?? null;
  }

  async redeemAtomically(
    transaction: DatabaseTransaction,
    tokenHash: string,
    redeemedByUserId: string,
  ): Promise<WarehouseInvitationRecord | null> {
    const rows = await transaction
      .update(warehouseInvitations)
      .set({
        status: "redeemed",
        redeemedByUserId,
        redeemedAt: sql`NOW()`,
        updatedAt: sql`NOW()`,
      })
      .where(
        and(
          eq(warehouseInvitations.tokenHash, tokenHash),
          eq(warehouseInvitations.status, "pending"),
          gt(warehouseInvitations.expiresAt, sql`NOW()`),
        ),
      )
      .returning();

    return rows[0] ?? null;
  }

  async revokePending(
    transaction: DatabaseTransaction,
    warehouseId: string,
    invitationId: string,
  ): Promise<WarehouseInvitationRecord | null> {
    const rows = await transaction
      .update(warehouseInvitations)
      .set({
        status: "revoked",
        revokedAt: sql`NOW()`,
        updatedAt: sql`NOW()`,
      })
      .where(
        and(
          eq(warehouseInvitations.id, invitationId),
          eq(warehouseInvitations.warehouseId, warehouseId),
          eq(warehouseInvitations.status, "pending"),
          gt(warehouseInvitations.expiresAt, sql`NOW()`),
        ),
      )
      .returning();

    return rows[0] ?? null;
  }
}
