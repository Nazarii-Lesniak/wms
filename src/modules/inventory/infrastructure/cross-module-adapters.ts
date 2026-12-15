import { and, eq, sql } from "drizzle-orm";
import type { CatalogUsagePort } from "@/modules/catalog";
import type { BinOccupancyPort, BinOccupancySnapshot } from "@/modules/topology";
import {
  batches,
  bins,
  expectedCommitments,
  skuCategories,
  skuPackaging,
  skus,
  stockQuants,
  warehouses,
  zones,
} from "@/shared/db/schema";

type SkuUsageSnapshot = Awaited<ReturnType<CatalogUsagePort["inspectSkuUsage"]>>;
type PackagingUsageSnapshot = Awaited<ReturnType<CatalogUsagePort["inspectPackagingUsage"]>>;
type BatchUsageSnapshot = Awaited<ReturnType<CatalogUsagePort["inspectBatchUsage"]>>;
type PartnerUsageSnapshot = Awaited<ReturnType<CatalogUsagePort["inspectPartnerUsage"]>>;

import type {
  InventoryBatchRef,
  InventoryBinRef,
  InventoryCategoryRef,
  InventoryPackagingRef,
  InventorySkuRef,
  InventoryZoneRef,
} from "../application/ports";
import type { PutawayStorageMode, PutawayZoneType } from "../domain";
import { PutawayRuleRepository } from "./putaway-rule-repository";
import { StockLedgerRepository } from "./stock-ledger-repository";
import { StockQuantRepository } from "./stock-quant-repository";
import { toDrizzleTransaction } from "./types";

function parseNullableNumber(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined) {
    return null;
  }
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export class InventoryCrossModuleLookupRepository {
  async findWarehouseTimezoneInTx(
    transaction: unknown,
    warehouseId: string,
  ): Promise<string | null> {
    const tx = toDrizzleTransaction(transaction);
    const rows = await tx
      .select({ timezone: warehouses.timezone })
      .from(warehouses)
      .where(eq(warehouses.id, warehouseId))
      .limit(1);
    return rows[0]?.timezone ?? null;
  }

  async findZoneByIdInTx(
    transaction: unknown,
    warehouseId: string,
    zoneId: string,
  ): Promise<InventoryZoneRef | null> {
    const tx = toDrizzleTransaction(transaction);
    const rows = await tx
      .select()
      .from(zones)
      .where(and(eq(zones.warehouseId, warehouseId), eq(zones.id, zoneId)))
      .limit(1);
    const row = rows[0];
    return row
      ? {
          id: row.id,
          warehouseId: row.warehouseId,
          code: row.code,
          displayName: row.displayName,
          zoneType: row.zoneType as PutawayZoneType,
        }
      : null;
  }

  private async queryBin(
    transaction: unknown,
    warehouseId: string,
    binId: string,
    lockForUpdate: boolean,
  ): Promise<InventoryBinRef | null> {
    const tx = toDrizzleTransaction(transaction);
    const baseQuery = tx
      .select({
        id: bins.id,
        warehouseId: bins.warehouseId,
        zoneId: bins.zoneId,
        zoneType: zones.zoneType,
        canonicalAddress: bins.canonicalAddress,
        tierLevel: bins.tierLevel,
        storageMode: bins.storageMode,
        pickSequence: bins.pickSequence,
        maxWeightKg: bins.maxWeightKg,
        maxLengthCm: bins.maxLengthCm,
        maxWidthCm: bins.maxWidthCm,
        maxHeightCm: bins.maxHeightCm,
        isActive: bins.isActive,
        isFrozen: bins.isFrozen,
      })
      .from(bins)
      .innerJoin(zones, and(eq(zones.warehouseId, bins.warehouseId), eq(zones.id, bins.zoneId)))
      .where(and(eq(bins.warehouseId, warehouseId), eq(bins.id, binId)))
      .limit(1);

    const rows = lockForUpdate ? await baseQuery.for("update", { of: bins }) : await baseQuery;
    const row = rows[0];
    if (!row) {
      return null;
    }
    return {
      id: row.id,
      warehouseId: row.warehouseId,
      zoneId: row.zoneId,
      zoneType: row.zoneType as PutawayZoneType,
      canonicalAddress: row.canonicalAddress,
      tierLevel: row.tierLevel,
      storageMode: row.storageMode as PutawayStorageMode,
      pickSequence: row.pickSequence,
      maxWeightKg: parseNullableNumber(row.maxWeightKg),
      maxLengthCm: parseNullableNumber(row.maxLengthCm),
      maxWidthCm: parseNullableNumber(row.maxWidthCm),
      maxHeightCm: parseNullableNumber(row.maxHeightCm),
      isActive: row.isActive,
      isFrozen: row.isFrozen,
    };
  }

  async findBinByIdInTx(
    transaction: unknown,
    warehouseId: string,
    binId: string,
  ): Promise<InventoryBinRef | null> {
    return this.queryBin(transaction, warehouseId, binId, false);
  }

  async findBinByIdInTxForUpdate(
    transaction: unknown,
    warehouseId: string,
    binId: string,
  ): Promise<InventoryBinRef | null> {
    return this.queryBin(transaction, warehouseId, binId, true);
  }

  async findSkuByIdInTx(
    transaction: unknown,
    warehouseId: string,
    skuId: string,
  ): Promise<InventorySkuRef | null> {
    const tx = toDrizzleTransaction(transaction);
    const rows = await tx
      .select()
      .from(skus)
      .where(and(eq(skus.warehouseId, warehouseId), eq(skus.id, skuId)))
      .limit(1);
    const row = rows[0];
    if (!row) {
      return null;
    }
    return {
      id: row.id,
      warehouseId: row.warehouseId,
      categoryId: row.categoryId,
      skuCode: row.skuCode,
      name: row.name,
      baseUom: row.baseUom,
      weightKg: parseNullableNumber(row.weightKg),
      lengthCm: parseNullableNumber(row.lengthCm),
      widthCm: parseNullableNumber(row.widthCm),
      heightCm: parseNullableNumber(row.heightCm),
      trackBatches: row.trackBatches,
      requiresExpiry: row.requiresExpiry,
      isActive: row.isActive,
    };
  }

  async findCategoryByIdInTx(
    transaction: unknown,
    warehouseId: string,
    categoryId: string,
  ): Promise<InventoryCategoryRef | null> {
    const tx = toDrizzleTransaction(transaction);
    const rows = await tx
      .select()
      .from(skuCategories)
      .where(and(eq(skuCategories.warehouseId, warehouseId), eq(skuCategories.id, categoryId)))
      .limit(1);
    const row = rows[0];
    return row
      ? {
          id: row.id,
          warehouseId: row.warehouseId,
          name: row.name,
          isActive: row.isActive,
        }
      : null;
  }

  async findPackagingByIdInTx(
    transaction: unknown,
    warehouseId: string,
    packagingId: string,
  ): Promise<InventoryPackagingRef | null> {
    const tx = toDrizzleTransaction(transaction);
    const rows = await tx
      .select()
      .from(skuPackaging)
      .where(and(eq(skuPackaging.warehouseId, warehouseId), eq(skuPackaging.id, packagingId)))
      .limit(1);
    const row = rows[0];
    return row
      ? {
          id: row.id,
          warehouseId: row.warehouseId,
          skuId: row.skuId,
          tierName: row.tierName,
          baseUomMultiplier: row.baseUomMultiplier,
          isActive: row.isActive,
        }
      : null;
  }

  async findBatchByIdInTx(
    transaction: unknown,
    warehouseId: string,
    batchId: string,
  ): Promise<InventoryBatchRef | null> {
    const tx = toDrizzleTransaction(transaction);
    const rows = await tx
      .select()
      .from(batches)
      .where(and(eq(batches.warehouseId, warehouseId), eq(batches.id, batchId)))
      .limit(1);
    const row = rows[0];
    return row
      ? {
          id: row.id,
          warehouseId: row.warehouseId,
          skuId: row.skuId,
          batchNumber: row.batchNumber,
          expiryDate: row.expiryDate,
          isHeld: row.isHeld,
        }
      : null;
  }
}

export interface BinUpdateConstraintSnapshot {
  readonly hasCurrentStock: boolean;
  readonly hasHistoricalMovementsOrRules: boolean;
  readonly currentWeightKg: number;
  readonly hasUnweighedStock: boolean;
  readonly maxUnitLengthCm: number | null;
  readonly maxUnitWidthCm: number | null;
  readonly maxUnitHeightCm: number | null;
}

export interface ExtendedBinOccupancyPort extends BinOccupancyPort {
  inspectBinUpdateConstraintsInTx(
    transaction: unknown,
    warehouseId: string,
    binId: string,
  ): Promise<BinUpdateConstraintSnapshot>;
}

export interface ExtendedCatalogUsagePort extends CatalogUsagePort {
  inspectCategoryUsageInTx(
    transaction: unknown,
    warehouseId: string,
    categoryId: string,
  ): Promise<{ readonly hasPutawayRuleReferences: boolean }>;
  validateSkuMetricsUpdateInTx(
    transaction: unknown,
    warehouseId: string,
    skuId: string,
    proposedMetrics: {
      readonly weightKg: number | null;
      readonly lengthCm: number | null;
      readonly widthCm: number | null;
      readonly heightCm: number | null;
    },
  ): Promise<{
    readonly valid: boolean;
    readonly conflictingBinAddress?: string;
    readonly reason?: string;
  }>;
}

export interface InventoryFreezeRedirectPort {
  redirectExpectedOnSoftFreezeInTx(
    transaction: unknown,
    warehouseId: string,
    frozenBinId: string,
    actorUserId: string,
  ): Promise<{ readonly redirectedCount: number; readonly unplacedCount: number }>;
}

const quantRepository = new StockQuantRepository();
const ledgerRepository = new StockLedgerRepository();
const putawayRuleRepository = new PutawayRuleRepository();

export const liveBinOccupancyProvider: ExtendedBinOccupancyPort = {
  async inspectBinOccupancy(
    transaction: unknown,
    warehouseId: string,
    binId: string,
  ): Promise<BinOccupancySnapshot> {
    const tx = toDrizzleTransaction(transaction);
    const [hasCurrentStock, hasLedgerHistory, hasPutawayRuleReference, expectedRows] =
      await Promise.all([
        quantRepository.hasActiveStockForBinInTx(transaction, warehouseId, binId),
        ledgerRepository.hasEntriesForBinInTx(transaction, warehouseId, binId),
        putawayRuleRepository.hasAnyRuleForBinInTx(transaction, warehouseId, binId),
        tx
          .select({ id: expectedCommitments.id })
          .from(expectedCommitments)
          .where(
            and(
              eq(expectedCommitments.warehouseId, warehouseId),
              eq(expectedCommitments.binId, binId),
            ),
          )
          .limit(1),
      ]);
    return {
      hasCurrentStock,
      hasOpenTasks: false,
      hasHistoricalMovementsOrTasks:
        hasLedgerHistory || hasPutawayRuleReference || expectedRows.length > 0,
    };
  },

  async inspectBinUpdateConstraintsInTx(
    transaction: unknown,
    warehouseId: string,
    binId: string,
  ): Promise<BinUpdateConstraintSnapshot> {
    const tx = toDrizzleTransaction(transaction);
    const [occupancy, load, dimensionRows] = await Promise.all([
      this.inspectBinOccupancy(transaction, warehouseId, binId),
      quantRepository.getBinLoadTotalsInTx(transaction, warehouseId, binId),
      tx
        .select({
          maxLength: sql<string | null>`MAX(${skus.lengthCm})`,
          maxWidth: sql<string | null>`MAX(${skus.widthCm})`,
          maxHeight: sql<string | null>`MAX(${skus.heightCm})`,
        })
        .from(stockQuants)
        .innerJoin(
          skus,
          and(eq(skus.warehouseId, stockQuants.warehouseId), eq(skus.id, stockQuants.skuId)),
        )
        .where(
          and(
            eq(stockQuants.warehouseId, warehouseId),
            eq(stockQuants.locationType, "bin"),
            eq(stockQuants.locationId, binId),
            sql`(${stockQuants.quantityOnHand} > 0 OR ${stockQuants.quantityExpected} > 0)`,
          ),
        ),
    ]);

    const dimensionBounds = dimensionRows[0];
    return {
      hasCurrentStock: occupancy.hasCurrentStock,
      hasHistoricalMovementsOrRules: occupancy.hasHistoricalMovementsOrTasks,
      currentWeightKg: load.existingWeightKg,
      hasUnweighedStock: load.hasUnweighedStock,
      maxUnitLengthCm: parseNullableNumber(dimensionBounds?.maxLength),
      maxUnitWidthCm: parseNullableNumber(dimensionBounds?.maxWidth),
      maxUnitHeightCm: parseNullableNumber(dimensionBounds?.maxHeight),
    };
  },
};

export const liveCatalogUsageProvider: ExtendedCatalogUsagePort = {
  async inspectSkuUsage(
    transaction: unknown,
    warehouseId: string,
    skuId: string,
  ): Promise<SkuUsageSnapshot> {
    const tx = toDrizzleTransaction(transaction);
    const [hasActiveStock, hasLedger, hasRule, expectedRows] = await Promise.all([
      quantRepository.hasActiveStockForSkuInTx(transaction, warehouseId, skuId),
      ledgerRepository.hasEntriesForSkuInTx(transaction, warehouseId, skuId),
      putawayRuleRepository.hasAnyRuleForSkuInTx(transaction, warehouseId, skuId),
      tx
        .select({ id: expectedCommitments.id })
        .from(expectedCommitments)
        .where(
          and(
            eq(expectedCommitments.warehouseId, warehouseId),
            eq(expectedCommitments.skuId, skuId),
          ),
        )
        .limit(1),
    ]);

    const hasReferences = hasActiveStock || hasLedger || hasRule || expectedRows.length > 0;
    return {
      hasActiveStock,
      hasOpenDocuments: false,
      hasStockOrLedgerReferences: hasReferences,
      hasDocumentReferences: false,
      hasPutawayRuleReferences: hasRule,
    };
  },

  async inspectPackagingUsage(
    transaction: unknown,
    warehouseId: string,
    packagingId: string,
  ): Promise<PackagingUsageSnapshot> {
    const tx = toDrizzleTransaction(transaction);
    const rows = await tx
      .select({ skuId: skuPackaging.skuId })
      .from(skuPackaging)
      .where(and(eq(skuPackaging.warehouseId, warehouseId), eq(skuPackaging.id, packagingId)))
      .limit(1);
    const skuId = rows[0]?.skuId;
    if (!skuId) {
      return { hasStockOrLedgerReferences: false, hasDocumentReferences: false };
    }
    const skuUsage = await this.inspectSkuUsage(transaction, warehouseId, skuId);
    return {
      hasStockOrLedgerReferences: skuUsage.hasStockOrLedgerReferences,
      hasDocumentReferences: false,
    };
  },

  async inspectBatchUsage(
    transaction: unknown,
    warehouseId: string,
    batchId: string,
  ): Promise<BatchUsageSnapshot> {
    const tx = toDrizzleTransaction(transaction);
    const [quantSummary, hasLedger, expectedRows] = await Promise.all([
      quantRepository.getBatchAllocationAndStockCountsInTx(transaction, warehouseId, batchId),
      ledgerRepository.hasEntriesForBatchInTx(transaction, warehouseId, batchId),
      tx
        .select({ id: expectedCommitments.id })
        .from(expectedCommitments)
        .where(
          and(
            eq(expectedCommitments.warehouseId, warehouseId),
            eq(expectedCommitments.batchId, batchId),
          ),
        )
        .limit(1),
    ]);
    return {
      hasStockOrLedgerReferences:
        quantSummary.hasStockOrExpected || hasLedger || expectedRows.length > 0,
      hasDocumentReferences: false,
      activeAllocationsCount: quantSummary.activeAllocationsCount,
      openPickingTasksCount: 0,
    };
  },

  async inspectPartnerUsage(): Promise<PartnerUsageSnapshot> {
    return {
      hasInboundAsnReferences: false,
      hasOutboundOrderReferences: false,
    };
  },

  async inspectCategoryUsageInTx(
    transaction: unknown,
    warehouseId: string,
    categoryId: string,
  ): Promise<{ readonly hasPutawayRuleReferences: boolean }> {
    const hasPutawayRuleReferences = await putawayRuleRepository.hasAnyRuleForCategoryInTx(
      transaction,
      warehouseId,
      categoryId,
    );
    return { hasPutawayRuleReferences };
  },

  async validateSkuMetricsUpdateInTx(
    transaction: unknown,
    warehouseId: string,
    skuId: string,
    proposedMetrics: {
      readonly weightKg: number | null;
      readonly lengthCm: number | null;
      readonly widthCm: number | null;
      readonly heightCm: number | null;
    },
  ): Promise<{
    readonly valid: boolean;
    readonly conflictingBinAddress?: string;
    readonly reason?: string;
  }> {
    const tx = toDrizzleTransaction(transaction);
    const currentSkuRows = await tx
      .select({ weightKg: skus.weightKg })
      .from(skus)
      .where(and(eq(skus.warehouseId, warehouseId), eq(skus.id, skuId)))
      .limit(1);
    const currentSkuWeightKg = parseNullableNumber(currentSkuRows[0]?.weightKg);

    const occupiedBins = await quantRepository.listPhysicalBinsHoldingSkuInTx(
      transaction,
      warehouseId,
      skuId,
    );

    for (const bin of occupiedBins) {
      if (bin.maxWeightKg !== null) {
        if (proposedMetrics.weightKg === null) {
          return {
            valid: false,
            conflictingBinAddress: bin.canonicalAddress,
            reason: `Bin ${bin.canonicalAddress} enforces a weight limit and holds positive stock for this SKU.`,
          };
        }
        const binLoad = await quantRepository.getBinLoadTotalsInTx(
          transaction,
          warehouseId,
          bin.binId,
        );
        const currentSkuWeightContribution =
          currentSkuWeightKg === null ? 0 : currentSkuWeightKg * bin.skuQuantityInBin;
        const otherStockWeight = Math.max(
          0,
          binLoad.existingWeightKg - currentSkuWeightContribution,
        );
        const projectedMicroGrams =
          Math.round(otherStockWeight * 1_000_000) +
          Math.round(proposedMetrics.weightKg * 1_000_000) * bin.skuQuantityInBin;
        if (projectedMicroGrams > Math.round(bin.maxWeightKg * 1_000_000)) {
          return {
            valid: false,
            conflictingBinAddress: bin.canonicalAddress,
            reason: `Updated SKU weight exceeds remaining capacity on bin ${bin.canonicalAddress} (${bin.maxWeightKg} kg).`,
          };
        }
      }

      if (
        (bin.maxLengthCm !== null &&
          (proposedMetrics.lengthCm === null || proposedMetrics.lengthCm > bin.maxLengthCm)) ||
        (bin.maxWidthCm !== null &&
          (proposedMetrics.widthCm === null || proposedMetrics.widthCm > bin.maxWidthCm)) ||
        (bin.maxHeightCm !== null &&
          (proposedMetrics.heightCm === null || proposedMetrics.heightCm > bin.maxHeightCm))
      ) {
        return {
          valid: false,
          conflictingBinAddress: bin.canonicalAddress,
          reason: `Updated SKU dimensions violate or clear limits required by occupied bin ${bin.canonicalAddress}.`,
        };
      }
    }

    return { valid: true };
  },
};
