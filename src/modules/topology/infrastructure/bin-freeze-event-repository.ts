import { and, desc, eq } from "drizzle-orm";
import { getDatabase } from "@/shared/db/client";
import { binFreezeEvents, users } from "@/shared/db/schema";
import type { DatabaseTransaction } from "@/shared/db/transaction";
import type { FreezeAction } from "../domain";
import type { BinFreezeEventEntity } from "./types";

/**
 * Append-only audit repository for bin_freeze_events (ADR-0002).
 * Never exposes update or delete methods so freeze history stays immutable.
 */
export class BinFreezeEventRepository {
  async insertEvent(
    transaction: DatabaseTransaction,
    input: {
      readonly id: string;
      readonly warehouseId: string;
      readonly binId: string;
      readonly actorUserId: string;
      readonly action: FreezeAction;
      readonly reasonCode: string;
      readonly note: string | null;
    },
  ): Promise<BinFreezeEventEntity> {
    const inserted = await transaction
      .insert(binFreezeEvents)
      .values({
        id: input.id,
        warehouseId: input.warehouseId,
        binId: input.binId,
        actorUserId: input.actorUserId,
        action: input.action,
        reasonCode: input.reasonCode,
        note: input.note,
      })
      .returning();

    const record = inserted[0];
    if (!record) {
      throw new Error("Failed to insert bin_freeze_events row.");
    }

    const userRows = await transaction
      .select({ displayName: users.displayName })
      .from(users)
      .where(eq(users.id, input.actorUserId))
      .limit(1);

    return {
      id: record.id,
      warehouseId: record.warehouseId,
      binId: record.binId,
      actorUserId: record.actorUserId,
      actorDisplayName: userRows[0]?.displayName ?? null,
      action: record.action as FreezeAction,
      reasonCode: record.reasonCode,
      note: record.note,
      createdAt: record.createdAt,
    };
  }

  async hasFreezeHistory(
    transaction: DatabaseTransaction,
    warehouseId: string,
    binId: string,
  ): Promise<boolean> {
    const rows = await transaction
      .select({ id: binFreezeEvents.id })
      .from(binFreezeEvents)
      .where(and(eq(binFreezeEvents.warehouseId, warehouseId), eq(binFreezeEvents.binId, binId)))
      .limit(1);
    return rows.length > 0;
  }

  async listByBin(warehouseId: string, binId: string): Promise<readonly BinFreezeEventEntity[]> {
    const database = getDatabase();
    const rows = await database
      .select({
        event: binFreezeEvents,
        actorDisplayName: users.displayName,
      })
      .from(binFreezeEvents)
      .leftJoin(users, eq(binFreezeEvents.actorUserId, users.id))
      .where(and(eq(binFreezeEvents.warehouseId, warehouseId), eq(binFreezeEvents.binId, binId)))
      .orderBy(desc(binFreezeEvents.createdAt), desc(binFreezeEvents.id));

    return rows.map((row) => ({
      id: row.event.id,
      warehouseId: row.event.warehouseId,
      binId: row.event.binId,
      actorUserId: row.event.actorUserId,
      actorDisplayName: row.actorDisplayName ?? null,
      action: row.event.action as FreezeAction,
      reasonCode: row.event.reasonCode,
      note: row.event.note,
      createdAt: row.event.createdAt,
    }));
  }
}
