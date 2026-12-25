import { and, eq, sql } from "drizzle-orm";
import {
  expectedCommitments,
  inventoryWriteRateLimitEvents,
  putawayRules,
  stockLedgerEntries,
  stockQuants,
} from "@/shared/db/schema/inventory";
import type { DatabaseTransaction } from "@/shared/db/transaction";

export interface SandboxInventoryPutawayRuleInput {
  readonly id: string;
  readonly ruleKind: "static_bin" | "dynamic";
  readonly staticBinId: string | null;
  readonly skuId: string | null;
  readonly skuCategoryId: string | null;
  readonly targetZoneId: string | null;
  readonly minTierLevel: number | null;
  readonly maxTierLevel: number | null;
  readonly allowMixedSku: boolean;
  readonly allowMixedBatch: boolean;
  readonly priorityRank: number;
}

export interface SandboxInventoryLedgerEntryInput {
  readonly id: string;
  readonly skuId: string;
  readonly batchId: string | null;
  readonly qualityStatus: "good" | "defect" | "quarantine";
  readonly sourceQualityStatus: "good" | "defect" | "quarantine" | null;
  readonly quantity: number;
  readonly fromLocationType:
    | "bin"
    | "cart_user"
    | "external_supplier"
    | "shipped"
    | "lost_and_found";
  readonly fromLocationId: string | null;
  readonly toLocationType: "bin" | "cart_user" | "external_supplier" | "shipped" | "lost_and_found";
  readonly toLocationId: string | null;
  readonly movementKind:
    | "manual_move"
    | "adjustment"
    | "receipt"
    | "pick"
    | "putback"
    | "dispatch"
    | "quality_conversion";
  readonly reasonCode: string | null;
  readonly reasonExplanation: string | null;
  readonly putawayRuleId: string | null;
  readonly operationReference: string | null;
  readonly actorUserId: string;
  readonly createdAt: Date;
}

export interface SandboxInventoryQuantInput {
  readonly id: string;
  readonly locationType: "bin" | "cart_user";
  readonly locationId: string;
  readonly skuId: string;
  readonly batchId: string | null;
  readonly qualityStatus: "good" | "defect" | "quarantine";
  readonly quantityOnHand: number;
  readonly quantityAllocated: number;
  readonly quantityExpected: number;
  readonly earliestReceiptAt: Date | null;
}

export interface SandboxInventoryExpectedCommitmentInput {
  readonly id: string;
  readonly binId: string;
  readonly skuId: string;
  readonly batchId: string | null;
  readonly qualityStatus: "good" | "defect" | "quarantine";
  readonly quantity: number;
  readonly putawayRuleId: string | null;
  readonly sourceReference: string;
  readonly createdByUserId: string;
  readonly createdAt: Date;
}

export interface SeedSandboxInventoryInput {
  readonly warehouseId: string;
  readonly putawayRules: readonly SandboxInventoryPutawayRuleInput[];
  readonly stockLedgerEntries: readonly SandboxInventoryLedgerEntryInput[];
  readonly stockQuants: readonly SandboxInventoryQuantInput[];
  readonly expectedCommitments: readonly SandboxInventoryExpectedCommitmentInput[];
}

export async function wipeWarehouseInventoryInTx(
  transaction: DatabaseTransaction,
  warehouseId: string,
): Promise<void> {
  // Child-to-parent order respects FK RESTRICT on putaway_rules.
  await transaction
    .delete(expectedCommitments)
    .where(eq(expectedCommitments.warehouseId, warehouseId));
  await transaction
    .delete(stockLedgerEntries)
    .where(eq(stockLedgerEntries.warehouseId, warehouseId));
  await transaction.delete(stockQuants).where(eq(stockQuants.warehouseId, warehouseId));
  await transaction.delete(putawayRules).where(eq(putawayRules.warehouseId, warehouseId));
  await transaction
    .delete(inventoryWriteRateLimitEvents)
    .where(eq(inventoryWriteRateLimitEvents.warehouseId, warehouseId));
}

export async function seedSandboxInventoryInTx(
  transaction: DatabaseTransaction,
  input: SeedSandboxInventoryInput,
): Promise<void> {
  if (input.putawayRules.length > 0) {
    await transaction.insert(putawayRules).values(
      input.putawayRules.map((rule) => ({
        id: rule.id,
        warehouseId: input.warehouseId,
        ruleKind: rule.ruleKind,
        staticBinId: rule.staticBinId,
        skuId: rule.skuId,
        skuCategoryId: rule.skuCategoryId,
        targetZoneId: rule.targetZoneId,
        minTierLevel: rule.minTierLevel,
        maxTierLevel: rule.maxTierLevel,
        allowMixedSku: rule.allowMixedSku,
        allowMixedBatch: rule.allowMixedBatch,
        priorityRank: rule.priorityRank,
        isActive: true,
      })),
    );
  }

  if (input.stockLedgerEntries.length > 0) {
    await transaction.insert(stockLedgerEntries).values(
      input.stockLedgerEntries.map((entry) => ({
        id: entry.id,
        warehouseId: input.warehouseId,
        skuId: entry.skuId,
        batchId: entry.batchId,
        qualityStatus: entry.qualityStatus,
        sourceQualityStatus: entry.sourceQualityStatus,
        quantity: entry.quantity,
        fromLocationType: entry.fromLocationType,
        fromLocationId: entry.fromLocationId,
        toLocationType: entry.toLocationType,
        toLocationId: entry.toLocationId,
        movementKind: entry.movementKind,
        reasonCode: entry.reasonCode,
        reasonExplanation: entry.reasonExplanation,
        putawayRuleId: entry.putawayRuleId,
        operationReference: entry.operationReference,
        actorUserId: entry.actorUserId,
        createdAt: entry.createdAt,
      })),
    );
  }

  if (input.stockQuants.length > 0) {
    await transaction.insert(stockQuants).values(
      input.stockQuants.map((quant) => ({
        id: quant.id,
        warehouseId: input.warehouseId,
        locationType: quant.locationType,
        locationId: quant.locationId,
        skuId: quant.skuId,
        batchId: quant.batchId,
        qualityStatus: quant.qualityStatus,
        quantityOnHand: quant.quantityOnHand,
        quantityAllocated: quant.quantityAllocated,
        quantityExpected: quant.quantityExpected,
        earliestReceiptAt: quant.earliestReceiptAt,
      })),
    );
  }

  if (input.expectedCommitments.length > 0) {
    await transaction.insert(expectedCommitments).values(
      input.expectedCommitments.map((commitment) => ({
        id: commitment.id,
        warehouseId: input.warehouseId,
        binId: commitment.binId,
        skuId: commitment.skuId,
        batchId: commitment.batchId,
        qualityStatus: commitment.qualityStatus,
        quantity: commitment.quantity,
        putawayRuleId: commitment.putawayRuleId,
        sourceReference: commitment.sourceReference,
        status: "active",
        isUnplaced: false,
        createdByUserId: commitment.createdByUserId,
        createdAt: commitment.createdAt,
      })),
    );
  }
}

export interface SandboxReconciliationSummary {
  readonly ledgerDiscrepancyCount: number;
  readonly ownerInProgressTaskCount: number;
  readonly frozenBinsMissingHoldCount: number;
  readonly openPutawayTasksMissingCommitmentCount: number;
}

export async function reconcileSandboxInventoryInTx(
  transaction: DatabaseTransaction,
  warehouseId: string,
): Promise<SandboxReconciliationSummary> {
  const ledgerRows = await transaction
    .select({
      skuId: stockLedgerEntries.skuId,
      batchId: stockLedgerEntries.batchId,
      qualityStatus: stockLedgerEntries.qualityStatus,
      sourceQualityStatus: stockLedgerEntries.sourceQualityStatus,
      quantity: stockLedgerEntries.quantity,
      fromLocationType: stockLedgerEntries.fromLocationType,
      fromLocationId: stockLedgerEntries.fromLocationId,
      toLocationType: stockLedgerEntries.toLocationType,
      toLocationId: stockLedgerEntries.toLocationId,
      movementKind: stockLedgerEntries.movementKind,
    })
    .from(stockLedgerEntries)
    .where(eq(stockLedgerEntries.warehouseId, warehouseId));

  const quantRows = await transaction
    .select({
      locationType: stockQuants.locationType,
      locationId: stockQuants.locationId,
      skuId: stockQuants.skuId,
      batchId: stockQuants.batchId,
      qualityStatus: stockQuants.qualityStatus,
      quantityOnHand: stockQuants.quantityOnHand,
    })
    .from(stockQuants)
    .where(eq(stockQuants.warehouseId, warehouseId));

  const ledgerByBucket = new Map<string, number>();
  for (const row of ledgerRows) {
    if (
      (row.fromLocationType === "bin" || row.fromLocationType === "cart_user") &&
      row.fromLocationId !== null
    ) {
      const fromStatus =
        row.movementKind === "quality_conversion" && row.sourceQualityStatus !== null
          ? row.sourceQualityStatus
          : row.qualityStatus;
      const fromKey = `${row.fromLocationType}:${row.fromLocationId}:${row.skuId}:${row.batchId ?? "none"}:${fromStatus}`;
      ledgerByBucket.set(fromKey, (ledgerByBucket.get(fromKey) ?? 0) - row.quantity);
    }
    if (
      (row.toLocationType === "bin" || row.toLocationType === "cart_user") &&
      row.toLocationId !== null
    ) {
      const toKey = `${row.toLocationType}:${row.toLocationId}:${row.skuId}:${row.batchId ?? "none"}:${row.qualityStatus}`;
      ledgerByBucket.set(toKey, (ledgerByBucket.get(toKey) ?? 0) + row.quantity);
    }
  }

  let ledgerDiscrepancyCount = 0;
  const seenKeys = new Set<string>();
  for (const quant of quantRows) {
    const key = `${quant.locationType}:${quant.locationId}:${quant.skuId}:${quant.batchId ?? "none"}:${quant.qualityStatus}`;
    seenKeys.add(key);
    const expectedOnHand = ledgerByBucket.get(key) ?? 0;
    if (quant.quantityOnHand !== expectedOnHand) {
      ledgerDiscrepancyCount += 1;
    }
  }

  for (const [key, netQuantity] of ledgerByBucket.entries()) {
    if (!seenKeys.has(key) && netQuantity !== 0) {
      ledgerDiscrepancyCount += 1;
    }
  }

  const extraCountsResult = await transaction.execute(sql`
    SELECT
      (SELECT COUNT(*)::int FROM warehouse_tasks wt
        INNER JOIN warehouses w ON w.id = wt.warehouse_id
        WHERE wt.warehouse_id = ${warehouseId}
          AND wt.assigned_to_user_id = w.owner_id
          AND wt.status = 'in_progress') AS owner_in_progress_task_count,
      (SELECT COUNT(*)::int FROM bins b
        WHERE b.warehouse_id = ${warehouseId}
          AND b.is_frozen = TRUE
          AND NOT EXISTS (
            SELECT 1 FROM bin_freeze_holds bfh
            WHERE bfh.warehouse_id = b.warehouse_id
              AND bfh.bin_id = b.id
              AND bfh.is_active = TRUE
          )) AS frozen_bins_missing_hold_count,
      (SELECT COUNT(*)::int FROM warehouse_tasks wt
        WHERE wt.warehouse_id = ${warehouseId}
          AND wt.task_type = 'putaway'
          AND wt.status = 'open'
          AND wt.target_bin_id IS NOT NULL
          AND wt.expected_commitment_id IS NULL) AS open_putaway_tasks_missing_commitment_count
  `);

  const extraRow = (
    extraCountsResult.rows as readonly {
      readonly owner_in_progress_task_count?: number;
      readonly frozen_bins_missing_hold_count?: number;
      readonly open_putaway_tasks_missing_commitment_count?: number;
    }[]
  )[0];

  return {
    ledgerDiscrepancyCount,
    ownerInProgressTaskCount: Number(extraRow?.owner_in_progress_task_count ?? 0),
    frozenBinsMissingHoldCount: Number(extraRow?.frozen_bins_missing_hold_count ?? 0),
    openPutawayTasksMissingCommitmentCount: Number(
      extraRow?.open_putaway_tasks_missing_commitment_count ?? 0,
    ),
  };
}

export async function inspectSandboxOwnerCartCountInTx(
  transaction: DatabaseTransaction,
  warehouseId: string,
  userId: string,
): Promise<number> {
  const rows = await transaction
    .select({
      totalQuantity: sql<string>`COALESCE(SUM(${stockQuants.quantityOnHand}), 0)::text`,
    })
    .from(stockQuants)
    .where(
      and(
        eq(stockQuants.warehouseId, warehouseId),
        eq(stockQuants.locationType, "cart_user"),
        eq(stockQuants.locationId, userId),
      ),
    );
  return Number(rows[0]?.totalQuantity ?? 0);
}
