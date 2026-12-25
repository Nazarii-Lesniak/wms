import { and, desc, eq, inArray } from "drizzle-orm";
import { getDatabase } from "@/shared/db/client";
import { binFreezeHolds } from "@/shared/db/schema";
import type { DatabaseTransaction } from "@/shared/db/transaction";
import type { BinFreezeHoldDto, HoldOrigin } from "../domain";

function mapHoldRow(row: typeof binFreezeHolds.$inferSelect): BinFreezeHoldDto {
  return {
    id: row.id,
    warehouseId: row.warehouseId,
    binId: row.binId,
    holdOrigin: row.holdOrigin as HoldOrigin,
    reasonCode: row.reasonCode,
    note: row.note,
    isActive: row.isActive,
    placedByUserId: row.placedByUserId,
    placedAt: row.placedAt,
    releasedByUserId: row.releasedByUserId,
    releasedAt: row.releasedAt,
    releaseReasonCode: row.releaseReasonCode,
    releaseNote: row.releaseNote,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export class BinFreezeHoldRepository {
  async listByBin(warehouseId: string, binId: string): Promise<readonly BinFreezeHoldDto[]> {
    const db = getDatabase();
    const rows = await db
      .select()
      .from(binFreezeHolds)
      .where(and(eq(binFreezeHolds.warehouseId, warehouseId), eq(binFreezeHolds.binId, binId)))
      .orderBy(
        desc(binFreezeHolds.isActive),
        desc(binFreezeHolds.placedAt),
        desc(binFreezeHolds.id),
      );
    return rows.map(mapHoldRow);
  }

  async findActiveByBinInTx(
    transaction: DatabaseTransaction,
    warehouseId: string,
    binId: string,
  ): Promise<readonly BinFreezeHoldDto[]> {
    const rows = await transaction
      .select()
      .from(binFreezeHolds)
      .where(
        and(
          eq(binFreezeHolds.warehouseId, warehouseId),
          eq(binFreezeHolds.binId, binId),
          eq(binFreezeHolds.isActive, true),
        ),
      )
      .orderBy(desc(binFreezeHolds.placedAt), desc(binFreezeHolds.id));
    return rows.map(mapHoldRow);
  }

  async findByIdInTx(
    transaction: DatabaseTransaction,
    warehouseId: string,
    binId: string,
    holdId: string,
  ): Promise<BinFreezeHoldDto | null> {
    const rows = await transaction
      .select()
      .from(binFreezeHolds)
      .where(
        and(
          eq(binFreezeHolds.warehouseId, warehouseId),
          eq(binFreezeHolds.binId, binId),
          eq(binFreezeHolds.id, holdId),
        ),
      )
      .limit(1);
    return rows[0] ? mapHoldRow(rows[0]) : null;
  }

  async insertHoldInTx(
    transaction: DatabaseTransaction,
    input: {
      readonly id: string;
      readonly warehouseId: string;
      readonly binId: string;
      readonly holdOrigin: HoldOrigin;
      readonly reasonCode: string;
      readonly note: string | null;
      readonly placedByUserId: string;
    },
  ): Promise<BinFreezeHoldDto> {
    const [inserted] = await transaction
      .insert(binFreezeHolds)
      .values({
        id: input.id,
        warehouseId: input.warehouseId,
        binId: input.binId,
        holdOrigin: input.holdOrigin,
        reasonCode: input.reasonCode,
        note: input.note,
        isActive: true,
        placedByUserId: input.placedByUserId,
      })
      .returning();
    if (!inserted) {
      throw new Error("Failed to insert bin_freeze_holds row");
    }
    return mapHoldRow(inserted);
  }

  async releaseHoldInTx(
    transaction: DatabaseTransaction,
    input: {
      readonly warehouseId: string;
      readonly binId: string;
      readonly holdId: string;
      readonly releasedByUserId: string;
      readonly releaseReasonCode: string;
      readonly releaseNote: string | null;
    },
  ): Promise<BinFreezeHoldDto | null> {
    const now = new Date();
    const [updated] = await transaction
      .update(binFreezeHolds)
      .set({
        isActive: false,
        releasedByUserId: input.releasedByUserId,
        releasedAt: now,
        releaseReasonCode: input.releaseReasonCode,
        releaseNote: input.releaseNote,
        updatedAt: now,
      })
      .where(
        and(
          eq(binFreezeHolds.warehouseId, input.warehouseId),
          eq(binFreezeHolds.binId, input.binId),
          eq(binFreezeHolds.id, input.holdId),
          eq(binFreezeHolds.isActive, true),
        ),
      )
      .returning();
    return updated ? mapHoldRow(updated) : null;
  }

  async releaseByOriginsInTx(
    transaction: DatabaseTransaction,
    input: {
      readonly warehouseId: string;
      readonly binId: string;
      readonly origins: readonly HoldOrigin[];
      readonly releasedByUserId: string;
      readonly releaseReasonCode: string;
      readonly releaseNote: string | null;
    },
  ): Promise<readonly BinFreezeHoldDto[]> {
    if (input.origins.length === 0) {
      return [];
    }
    const now = new Date();
    const updated = await transaction
      .update(binFreezeHolds)
      .set({
        isActive: false,
        releasedByUserId: input.releasedByUserId,
        releasedAt: now,
        releaseReasonCode: input.releaseReasonCode,
        releaseNote: input.releaseNote,
        updatedAt: now,
      })
      .where(
        and(
          eq(binFreezeHolds.warehouseId, input.warehouseId),
          eq(binFreezeHolds.binId, input.binId),
          eq(binFreezeHolds.isActive, true),
          inArray(binFreezeHolds.holdOrigin, [...input.origins]),
        ),
      )
      .returning();
    return updated.map(mapHoldRow);
  }
}
