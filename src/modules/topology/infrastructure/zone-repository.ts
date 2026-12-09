import { and, asc, count, eq, gt, or, sql } from "drizzle-orm";
import { getDatabase } from "@/shared/db/client";
import { bins, type ZoneRecord, zones } from "@/shared/db/schema";
import type { DatabaseTransaction } from "@/shared/db/transaction";
import type { ZoneType } from "../domain";
import type { DirectoryCursorPage, ZoneEntity, ZoneSummaryEntity } from "./types";

function mapZoneRecord(record: ZoneRecord): ZoneEntity {
  return {
    id: record.id,
    warehouseId: record.warehouseId,
    code: record.code,
    displayName: record.displayName,
    zoneType: record.zoneType as ZoneType,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

export class ZoneRepository {
  async listByWarehouse(
    warehouseId: string,
    options: { readonly zoneType?: ZoneType; readonly after?: string; readonly limit: number },
  ): Promise<DirectoryCursorPage<ZoneSummaryEntity>> {
    const database = getDatabase();
    const limit = Math.max(1, Math.min(options.limit, 100));
    const conditions = [eq(zones.warehouseId, warehouseId)];

    if (options.zoneType) {
      conditions.push(eq(zones.zoneType, options.zoneType));
    }

    if (options.after) {
      const anchorRows = await database
        .select({ id: zones.id, code: zones.code })
        .from(zones)
        .where(and(eq(zones.warehouseId, warehouseId), eq(zones.id, options.after)))
        .limit(1);
      const anchor = anchorRows[0];
      if (anchor) {
        const cursorCond = or(
          gt(zones.code, anchor.code),
          and(eq(zones.code, anchor.code), gt(zones.id, anchor.id)),
        );
        if (cursorCond) {
          conditions.push(cursorCond);
        }
      }
    }

    const totalBinCountExpr = sql<number>`COALESCE(COUNT(${bins.id}), 0)::int`;
    const activeBinCountExpr = sql<number>`COALESCE(COUNT(${bins.id}) FILTER (WHERE ${bins.isActive} = TRUE), 0)::int`;

    const rows = await database
      .select({
        zone: zones,
        totalBinCount: totalBinCountExpr,
        activeBinCount: activeBinCountExpr,
      })
      .from(zones)
      .leftJoin(bins, and(eq(bins.warehouseId, zones.warehouseId), eq(bins.zoneId, zones.id)))
      .where(and(...conditions))
      .groupBy(zones.id)
      .orderBy(asc(zones.code), asc(zones.id))
      .limit(limit + 1);

    const hasNext = rows.length > limit;
    const sliced = hasNext ? rows.slice(0, limit) : rows;

    return {
      items: sliced.map((row) => ({
        ...mapZoneRecord(row.zone),
        totalBinCount: Number(row.totalBinCount ?? 0),
        activeBinCount: Number(row.activeBinCount ?? 0),
      })),
      hasNext,
      nextCursor: hasNext ? (sliced.at(-1)?.zone.id ?? null) : null,
    };
  }

  async findById(warehouseId: string, zoneId: string): Promise<ZoneEntity | null> {
    const database = getDatabase();
    const rows = await database
      .select()
      .from(zones)
      .where(and(eq(zones.warehouseId, warehouseId), eq(zones.id, zoneId)))
      .limit(1);
    return rows[0] ? mapZoneRecord(rows[0]) : null;
  }

  async findByIdInTx(
    transaction: DatabaseTransaction,
    warehouseId: string,
    zoneId: string,
  ): Promise<ZoneEntity | null> {
    const rows = await transaction
      .select()
      .from(zones)
      .where(and(eq(zones.warehouseId, warehouseId), eq(zones.id, zoneId)))
      .limit(1);
    return rows[0] ? mapZoneRecord(rows[0]) : null;
  }

  async lockZoneForUpdate(
    transaction: DatabaseTransaction,
    warehouseId: string,
    zoneId: string,
  ): Promise<ZoneEntity | null> {
    const rows = await transaction
      .select()
      .from(zones)
      .where(and(eq(zones.warehouseId, warehouseId), eq(zones.id, zoneId)))
      .for("update");
    return rows[0] ? mapZoneRecord(rows[0]) : null;
  }

  async findByCodeInTx(
    transaction: DatabaseTransaction,
    warehouseId: string,
    normalizedCode: string,
  ): Promise<ZoneEntity | null> {
    const rows = await transaction
      .select()
      .from(zones)
      .where(and(eq(zones.warehouseId, warehouseId), eq(zones.code, normalizedCode)))
      .limit(1);
    return rows[0] ? mapZoneRecord(rows[0]) : null;
  }

  async countBinsInZoneInTx(
    transaction: DatabaseTransaction,
    warehouseId: string,
    zoneId: string,
  ): Promise<{ readonly totalCount: number; readonly activeCount: number }> {
    const rows = await transaction
      .select({
        totalCount: count(),
        activeCount: sql<number>`COALESCE(COUNT(*) FILTER (WHERE ${bins.isActive} = TRUE), 0)::int`,
      })
      .from(bins)
      .where(and(eq(bins.warehouseId, warehouseId), eq(bins.zoneId, zoneId)));
    return {
      totalCount: Number(rows[0]?.totalCount ?? 0),
      activeCount: Number(rows[0]?.activeCount ?? 0),
    };
  }

  async insertZone(
    transaction: DatabaseTransaction,
    input: {
      readonly id: string;
      readonly warehouseId: string;
      readonly code: string;
      readonly displayName: string;
      readonly zoneType: ZoneType;
    },
  ): Promise<ZoneEntity> {
    const inserted = await transaction
      .insert(zones)
      .values({
        id: input.id,
        warehouseId: input.warehouseId,
        code: input.code,
        displayName: input.displayName,
        zoneType: input.zoneType,
      })
      .returning();
    const record = inserted[0];
    if (!record) {
      throw new Error("Failed to insert zone record.");
    }
    return mapZoneRecord(record);
  }

  async updateZone(
    transaction: DatabaseTransaction,
    warehouseId: string,
    zoneId: string,
    input: {
      readonly code: string;
      readonly displayName: string;
      readonly zoneType: ZoneType;
    },
  ): Promise<ZoneEntity | null> {
    const updated = await transaction
      .update(zones)
      .set({
        code: input.code,
        displayName: input.displayName,
        zoneType: input.zoneType,
        updatedAt: sql`NOW()`,
      })
      .where(and(eq(zones.warehouseId, warehouseId), eq(zones.id, zoneId)))
      .returning();
    return updated[0] ? mapZoneRecord(updated[0]) : null;
  }

  async deleteZone(
    transaction: DatabaseTransaction,
    warehouseId: string,
    zoneId: string,
  ): Promise<boolean> {
    const deleted = await transaction
      .delete(zones)
      .where(and(eq(zones.warehouseId, warehouseId), eq(zones.id, zoneId)))
      .returning({ id: zones.id });
    return deleted.length > 0;
  }
}
