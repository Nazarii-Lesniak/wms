import { and, eq } from "drizzle-orm";
import { batches, bins, partners, skuPackaging, skus, warehouses, zones } from "@/shared/db/schema";
import type { DatabaseTransaction } from "@/shared/db/transaction";

export class InboundLookupRepository {
  async findWarehouseTimezoneInTx(
    transaction: unknown,
    warehouseId: string,
  ): Promise<string> {
    const tx = transaction as DatabaseTransaction;
    const rows = await tx
      .select({ timezone: warehouses.timezone })
      .from(warehouses)
      .where(eq(warehouses.id, warehouseId))
      .limit(1);
    return rows[0]?.timezone ?? "Europe/Kyiv";
  }

  async findActiveSupplierPartnerInTx(
    transaction: unknown,
    warehouseId: string,
    partnerId: string,
  ) {
    const tx = transaction as DatabaseTransaction;
    const rows = await tx
      .select({ id: partners.id, isActive: partners.isActive, roleType: partners.roleType })
      .from(partners)
      .where(and(eq(partners.warehouseId, warehouseId), eq(partners.id, partnerId)))
      .limit(1);
    return rows[0] ?? null;
  }

  async findSkuInTx(transaction: unknown, warehouseId: string, skuId: string) {
    const tx = transaction as DatabaseTransaction;
    const rows = await tx
      .select({
        id: skus.id,
        isActive: skus.isActive,
        trackBatches: skus.trackBatches,
        requiresExpiry: skus.requiresExpiry,
      })
      .from(skus)
      .where(and(eq(skus.warehouseId, warehouseId), eq(skus.id, skuId)))
      .limit(1);
    return rows[0] ?? null;
  }

  async findPackagingInTx(transaction: unknown, warehouseId: string, packagingId: string) {
    const tx = transaction as DatabaseTransaction;
    const rows = await tx
      .select({
        id: skuPackaging.id,
        skuId: skuPackaging.skuId,
        isActive: skuPackaging.isActive,
        baseUomMultiplier: skuPackaging.baseUomMultiplier,
      })
      .from(skuPackaging)
      .where(and(eq(skuPackaging.warehouseId, warehouseId), eq(skuPackaging.id, packagingId)))
      .limit(1);
    return rows[0] ?? null;
  }

  async findBatchByCodeInTx(
    transaction: unknown,
    warehouseId: string,
    skuId: string,
    batchNumber: string,
  ) {
    const tx = transaction as DatabaseTransaction;
    const rows = await tx
      .select({
        id: batches.id,
        expiryDate: batches.expiryDate,
        isHeld: batches.isHeld,
      })
      .from(batches)
      .where(
        and(
          eq(batches.warehouseId, warehouseId),
          eq(batches.skuId, skuId),
          eq(batches.batchNumber, batchNumber),
        ),
      )
      .limit(1);
    return rows[0] ?? null;
  }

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
}
