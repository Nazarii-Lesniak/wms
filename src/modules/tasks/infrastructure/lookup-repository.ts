import { and, eq } from "drizzle-orm";
import { bins, zones } from "@/shared/db/schema";
import type { DatabaseTransaction } from "@/shared/db/transaction";

export class TasksLookupRepository {
  async findBinByIdInTx(transaction: unknown, warehouseId: string, binId: string) {
    const tx = transaction as DatabaseTransaction;
    const rows = await tx
      .select({
        id: bins.id,
        canonicalAddress: bins.canonicalAddress,
        zoneType: zones.zoneType,
        isActive: bins.isActive,
        isFrozen: bins.isFrozen,
      })
      .from(bins)
      .innerJoin(zones, and(eq(zones.warehouseId, bins.warehouseId), eq(zones.id, bins.zoneId)))
      .where(and(eq(bins.warehouseId, warehouseId), eq(bins.id, binId)))
      .limit(1);
    return rows[0] ?? null;
  }

  async findFallbackSourceZoneBinInTx(
    transaction: unknown,
    warehouseId: string,
    preferredBinId: string,
  ) {
    const tx = transaction as DatabaseTransaction;
    const preferredRows = await tx
      .select({
        id: bins.id,
        canonicalAddress: bins.canonicalAddress,
        zoneId: bins.zoneId,
        zoneType: zones.zoneType,
        isActive: bins.isActive,
        isFrozen: bins.isFrozen,
      })
      .from(bins)
      .innerJoin(zones, and(eq(zones.warehouseId, bins.warehouseId), eq(zones.id, bins.zoneId)))
      .where(and(eq(bins.warehouseId, warehouseId), eq(bins.id, preferredBinId)))
      .limit(1);
    const preferred = preferredRows[0];
    if (!preferred) {
      return null;
    }
    if (preferred.isActive && !preferred.isFrozen) {
      return { id: preferred.id, canonicalAddress: preferred.canonicalAddress };
    }
    const sameZoneRows = await tx
      .select({ id: bins.id, canonicalAddress: bins.canonicalAddress })
      .from(bins)
      .where(
        and(
          eq(bins.warehouseId, warehouseId),
          eq(bins.zoneId, preferred.zoneId),
          eq(bins.isActive, true),
          eq(bins.isFrozen, false),
        ),
      )
      .limit(1);
    if (sameZoneRows[0]) {
      return sameZoneRows[0];
    }
    const sameZoneTypeRows = await tx
      .select({ id: bins.id, canonicalAddress: bins.canonicalAddress })
      .from(bins)
      .innerJoin(zones, and(eq(zones.warehouseId, bins.warehouseId), eq(zones.id, bins.zoneId)))
      .where(
        and(
          eq(bins.warehouseId, warehouseId),
          eq(zones.zoneType, preferred.zoneType),
          eq(bins.isActive, true),
          eq(bins.isFrozen, false),
        ),
      )
      .limit(1);
    return sameZoneTypeRows[0] ?? null;
  }
}
