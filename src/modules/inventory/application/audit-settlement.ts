import { type AppError, createAppError, err, ok, type Result } from "@/shared/errors";
import {
  computeEarliestReceiptAfterOutflow,
  computeEarliestReceiptOnInflow,
  type LedgerLocationType,
  type MovementKind,
  type ReasonCode,
  type StockQuantLockKey,
  sortAndDeduplicateLockKeys,
  validateQuantBalanceWithinInt4,
} from "../domain";
import type { InventoryBinRef } from "./ports";

export interface AuditSettlementWarehouseRef {
  readonly id: string;
  readonly isSandbox: boolean;
}

export interface AuditSettlementQuantRef {
  readonly id: string;
  readonly warehouseId: string;
  readonly locationType: string;
  readonly locationId: string;
  readonly skuId: string;
  readonly batchId: string | null;
  readonly qualityStatus: string;
  readonly quantityOnHand: number;
  readonly quantityAllocated: number;
  readonly quantityExpected: number;
  readonly earliestReceiptAt: Date | null;
}

export interface AuditSettlementLedgerInput {
  readonly id: string;
  readonly warehouseId: string;
  readonly skuId: string;
  readonly batchId: string | null;
  readonly qualityStatus: AuditSettlementQualityStatus;
  readonly quantity: number;
  readonly fromLocationType: LedgerLocationType;
  readonly fromLocationId: string | null;
  readonly toLocationType: LedgerLocationType;
  readonly toLocationId: string | null;
  readonly movementKind: MovementKind;
  readonly reasonCode: ReasonCode | null;
  readonly reasonExplanation: string | null;
  readonly putawayRuleId: string | null;
  readonly operationReference: string | null;
  readonly actorUserId: string;
}

export type AuditSettlementQualityStatus = "good" | "defect" | "quarantine";

export interface AuditSettlementLineInput {
  readonly skuId: string;
  readonly batchId: string | null;
  readonly qualityStatus: AuditSettlementQualityStatus;
  readonly expectedQuantity: number;
  readonly countedQuantity: number;
  readonly isBatchOnHold: boolean;
  readonly batchExpiryDateIso: string | null;
  readonly targetQuarantineBinId: string | null;
}

export interface AuditSettlementFindingInput {
  readonly findingKind:
    | "defect_in_storage"
    | "quarantine_in_storage"
    | "unknown_batch"
    | "inactive_or_unlisted_sku";
  readonly linkedSkuId: string | null;
  readonly linkedBatchId: string | null;
  readonly quantity: number;
  readonly isBatchOnHold: boolean;
  readonly batchExpiryDateIso: string | null;
  readonly targetQuarantineBinId: string | null;
}

export interface SettleAuditDiscrepancyPorts {
  lockWarehouseForUpdate(
    transaction: unknown,
    warehouseId: string,
  ): Promise<AuditSettlementWarehouseRef | null>;
  lockBinForUpdate(
    transaction: unknown,
    warehouseId: string,
    binId: string,
  ): Promise<Pick<
    InventoryBinRef,
    "id" | "warehouseId" | "zoneType" | "isActive" | "isFrozen"
  > | null>;
  findQuarantineBinForUpdate(
    transaction: unknown,
    warehouseId: string,
    binId: string,
  ): Promise<Pick<
    InventoryBinRef,
    "id" | "warehouseId" | "zoneType" | "isActive" | "isFrozen"
  > | null>;
  ensureAndLockQuantsInTx(
    transaction: unknown,
    warehouseId: string,
    keys: readonly StockQuantLockKey[],
  ): Promise<readonly AuditSettlementQuantRef[]>;
  updateQuantBalancesInTx(
    transaction: unknown,
    warehouseId: string,
    quantId: string,
    balances: {
      readonly quantityOnHand: number;
      readonly quantityAllocated: number;
      readonly quantityExpected: number;
      readonly earliestReceiptAt: Date | null;
    },
  ): Promise<AuditSettlementQuantRef>;
  insertLedgerEntryInTx(
    transaction: unknown,
    input: AuditSettlementLedgerInput,
  ): Promise<{ readonly id: string }>;
  generateId(): string;
  now(): Date;
}

export interface SettleAuditDiscrepancyInput {
  readonly warehouseId: string;
  readonly binId: string;
  readonly actorUserId: string;
  readonly discrepancyAdjustmentId: string;
  readonly warehouseLocalDateIso: string;
  readonly defaultQuarantineBinId?: string | null;
  readonly lines: readonly AuditSettlementLineInput[];
  readonly findings: readonly AuditSettlementFindingInput[];
}

export interface SettleAuditDiscrepancyOutcome {
  readonly ledgerEntryIds: readonly string[];
}

function tupleKey(skuId: string, batchId: string | null, qualityStatus: string): string {
  return `${skuId}::${batchId ?? "NONE"}::${qualityStatus}`;
}

export function redactInventoryQuantsForRole<
  TItem extends {
    readonly quantityOnHand: number | null;
    readonly quantityAllocated: number | null;
    readonly quantityExpected: number | null;
  },
>(
  activeRole: string,
  items: readonly TItem[],
): readonly (TItem & { readonly redacted?: boolean })[] {
  if (activeRole !== "inventory_auditor") {
    return items;
  }
  return items.map((item) => ({
    ...item,
    redacted: true,
    quantityOnHand: null,
    quantityAllocated: null,
    quantityExpected: null,
  }));
}

export function redactInventoryLedgerForRole<TItem extends { readonly quantity: number | null }>(
  activeRole: string,
  items: readonly TItem[],
): readonly (TItem & { readonly redacted?: boolean })[] {
  if (activeRole !== "inventory_auditor") {
    return items;
  }
  return items.map((item) => ({
    ...item,
    redacted: true,
    quantity: null,
  }));
}

export async function settleAuditDiscrepancyInTxUseCase(
  ports: SettleAuditDiscrepancyPorts,
  input: SettleAuditDiscrepancyInput,
  transaction: unknown = {},
): Promise<Result<SettleAuditDiscrepancyOutcome, AppError>> {
  const warehouse = await ports.lockWarehouseForUpdate(transaction, input.warehouseId);
  if (!warehouse) {
    return err(createAppError("NOT_FOUND", "Warehouse not found."));
  }

  const bin = await ports.lockBinForUpdate(transaction, input.warehouseId, input.binId);
  if (!bin?.isActive || bin.zoneType !== "storage") {
    return err(createAppError("NOT_FOUND", "Storage Bin not found."));
  }
  if (!bin.isFrozen) {
    return err(
      createAppError("LOCATION_FROZEN", "Audit settlement requires an active audit Freeze Hold.", {
        rule: "audit_hold_required",
      }),
    );
  }

  // Validate unlinked findings first
  for (const finding of input.findings) {
    if (!finding.linkedSkuId) {
      return err(
        createAppError(
          "CONFLICT",
          "Every Unmatched Finding must be linked to an active catalog SKU before approval.",
          { rule: "unlinked_finding_present" },
        ),
      );
    }
  }

  const needsQuarantineRouting =
    input.findings.some(
      (f) => f.findingKind === "defect_in_storage" || f.findingKind === "quarantine_in_storage",
    ) ||
    input.lines.some((line) => {
      const surplus = line.countedQuantity - line.expectedQuantity;
      if (surplus <= 0) return false;
      const expired = Boolean(
        line.batchExpiryDateIso &&
          line.batchExpiryDateIso.slice(0, 10) <= input.warehouseLocalDateIso.slice(0, 10),
      );
      return line.isBatchOnHold || expired;
    });

  const quarantineBinIds = new Set<string>();
  if (needsQuarantineRouting) {
    if (input.defaultQuarantineBinId) {
      quarantineBinIds.add(input.defaultQuarantineBinId);
    }
    for (const line of input.lines) {
      if (line.targetQuarantineBinId) quarantineBinIds.add(line.targetQuarantineBinId);
    }
    for (const finding of input.findings) {
      if (finding.targetQuarantineBinId) quarantineBinIds.add(finding.targetQuarantineBinId);
    }
    if (quarantineBinIds.size === 0) {
      return err(
        createAppError(
          "CONFLICT",
          "At least one active unfrozen Quarantine Zone Bin is required to route damaged, suspect, or expired stock.",
          { rule: "missing_quarantine_bin" },
        ),
      );
    }
    for (const qBinId of quarantineBinIds) {
      const qBin = await ports.findQuarantineBinForUpdate(transaction, input.warehouseId, qBinId);
      if (!qBin?.isActive || qBin.isFrozen || qBin.zoneType !== "quarantine") {
        return err(
          createAppError("CONFLICT", "Selected Quarantine Zone Bin must be active and unfrozen.", {
            rule: "missing_quarantine_bin",
          }),
        );
      }
    }
  }

  const lockKeysRaw: StockQuantLockKey[] = [];
  for (const line of input.lines) {
    lockKeysRaw.push({
      locationType: "bin",
      locationId: input.binId,
      skuId: line.skuId,
      batchId: line.batchId,
      qualityStatus: line.qualityStatus,
    });
    const qTarget = line.targetQuarantineBinId ?? input.defaultQuarantineBinId ?? null;
    if (qTarget) {
      lockKeysRaw.push({
        locationType: "bin",
        locationId: qTarget,
        skuId: line.skuId,
        batchId: line.batchId,
        qualityStatus: "quarantine",
      });
    }
  }
  for (const finding of input.findings) {
    if (!finding.linkedSkuId) continue;
    lockKeysRaw.push({
      locationType: "bin",
      locationId: input.binId,
      skuId: finding.linkedSkuId,
      batchId: finding.linkedBatchId,
      qualityStatus: "good",
    });
    const qTarget = finding.targetQuarantineBinId ?? input.defaultQuarantineBinId ?? null;
    const targetQuality =
      finding.findingKind === "defect_in_storage"
        ? "defect"
        : finding.findingKind === "quarantine_in_storage"
          ? "quarantine"
          : "good";
    if (qTarget && (targetQuality === "defect" || targetQuality === "quarantine")) {
      lockKeysRaw.push({
        locationType: "bin",
        locationId: qTarget,
        skuId: finding.linkedSkuId,
        batchId: finding.linkedBatchId,
        qualityStatus: targetQuality,
      });
    }
  }

  const lockKeys = sortAndDeduplicateLockKeys(lockKeysRaw);
  const lockedQuants = await ports.ensureAndLockQuantsInTx(
    transaction,
    input.warehouseId,
    lockKeys,
  );
  const quantByKey = new Map<string, AuditSettlementQuantRef>();
  for (const q of lockedQuants) {
    if (q.locationType === "bin") {
      quantByKey.set(tupleKey(q.skuId, q.batchId, q.qualityStatus), q);
    }
  }

  const findBinQuant = (
    binId: string,
    skuId: string,
    batchId: string | null,
    qualityStatus: AuditSettlementQualityStatus,
  ) =>
    lockedQuants.find(
      (q) =>
        q.locationType === "bin" &&
        q.locationId === binId &&
        q.skuId === skuId &&
        q.batchId === batchId &&
        q.qualityStatus === qualityStatus,
    );

  // 1. Re-verify live on_hand baseline & allocated protection across all lines
  for (const line of input.lines) {
    const live = findBinQuant(input.binId, line.skuId, line.batchId, line.qualityStatus);
    const liveOnHand = live?.quantityOnHand ?? 0;
    if (liveOnHand !== line.expectedQuantity) {
      return err(
        createAppError(
          "CONFLICT",
          "Live on-hand stock drifted since count submission. Reject and run a fresh recount.",
          { rule: "stale_on_hand_baseline" },
        ),
      );
    }
    const liveAllocated = live?.quantityAllocated ?? 0;
    if (line.countedQuantity < liveAllocated) {
      return err(
        createAppError(
          "INSUFFICIENT_STOCK",
          "Write-off or Storage-to-Quarantine reclassification would reduce good on_hand below allocated stock. Cancel or re-allocate the blocking Outbound Order first or reject for a fresh recount.",
          { rule: "allocated_stock_protected" },
        ),
      );
    }
  }

  const ledgerEntryIds: string[] = [];
  const now = ports.now();

  // 2. Apply line variances
  for (const line of input.lines) {
    const variance = line.countedQuantity - line.expectedQuantity;
    if (variance === 0) continue;

    const live = findBinQuant(input.binId, line.skuId, line.batchId, line.qualityStatus);
    if (!live) continue;

    if (variance < 0) {
      const writeOff = Math.abs(variance);
      const nextOnHand = live.quantityOnHand - writeOff;
      await ports.updateQuantBalancesInTx(transaction, input.warehouseId, live.id, {
        quantityOnHand: nextOnHand,
        quantityAllocated: live.quantityAllocated,
        quantityExpected: live.quantityExpected,
        earliestReceiptAt: computeEarliestReceiptAfterOutflow({
          nextOnHand,
          currentEarliestReceiptAt: live.earliestReceiptAt,
        }),
      });
      const entry = await ports.insertLedgerEntryInTx(transaction, {
        id: ports.generateId(),
        warehouseId: input.warehouseId,
        skuId: line.skuId,
        batchId: line.batchId,
        qualityStatus: line.qualityStatus,
        quantity: writeOff,
        fromLocationType: "bin",
        fromLocationId: input.binId,
        toLocationType: "lost_and_found",
        toLocationId: null,
        movementKind: "adjustment",
        reasonCode: "cycle_count_variance",
        reasonExplanation: null,
        putawayRuleId: null,
        operationReference: input.discrepancyAdjustmentId,
        actorUserId: input.actorUserId,
      });
      ledgerEntryIds.push(entry.id);
      continue;
    }

    // Surplus: check approval-time expiry / Batch Hold for Quarantine routing
    const expired = Boolean(
      line.batchExpiryDateIso &&
        line.batchExpiryDateIso.slice(0, 10) <= input.warehouseLocalDateIso.slice(0, 10),
    );
    const routeToQuarantine = line.isBatchOnHold || expired;
    const targetBinId = routeToQuarantine
      ? (line.targetQuarantineBinId ?? input.defaultQuarantineBinId ?? null)
      : input.binId;
    const targetQuality: AuditSettlementQualityStatus = routeToQuarantine
      ? "quarantine"
      : line.qualityStatus;

    if (!targetBinId) {
      return err(
        createAppError("CONFLICT", "Quarantine Zone Bin is required for surplus routing.", {
          rule: "missing_quarantine_bin",
        }),
      );
    }

    const targetQuant = findBinQuant(targetBinId, line.skuId, line.batchId, targetQuality);
    if (!targetQuant) continue;

    const nextOnHand = targetQuant.quantityOnHand + variance;
    const int4Check = validateQuantBalanceWithinInt4(nextOnHand, "quantity_on_hand");
    if (!int4Check.ok) return int4Check;

    await ports.updateQuantBalancesInTx(transaction, input.warehouseId, targetQuant.id, {
      quantityOnHand: nextOnHand,
      quantityAllocated: targetQuant.quantityAllocated,
      quantityExpected: targetQuant.quantityExpected,
      earliestReceiptAt: computeEarliestReceiptOnInflow({
        currentOnHand: targetQuant.quantityOnHand,
        currentEarliestReceiptAt: targetQuant.earliestReceiptAt,
        incomingEarliestReceiptAt: now,
      }),
    });

    const entry = await ports.insertLedgerEntryInTx(transaction, {
      id: ports.generateId(),
      warehouseId: input.warehouseId,
      skuId: line.skuId,
      batchId: line.batchId,
      qualityStatus: targetQuality,
      quantity: variance,
      fromLocationType: "lost_and_found",
      fromLocationId: null,
      toLocationType: "bin",
      toLocationId: targetBinId,
      movementKind: "adjustment",
      reasonCode: "cycle_count_variance",
      reasonExplanation: null,
      putawayRuleId: null,
      operationReference: input.discrepancyAdjustmentId,
      actorUserId: input.actorUserId,
    });
    ledgerEntryIds.push(entry.id);
  }

  // 3. Apply linked Unmatched Findings
  for (const finding of input.findings) {
    if (!finding.linkedSkuId) continue;
    const isQuarantineFinding =
      finding.findingKind === "defect_in_storage" ||
      finding.findingKind === "quarantine_in_storage";
    const targetQuality: AuditSettlementQualityStatus =
      finding.findingKind === "defect_in_storage"
        ? "defect"
        : finding.findingKind === "quarantine_in_storage"
          ? "quarantine"
          : "good";
    const targetBinId = isQuarantineFinding
      ? (finding.targetQuarantineBinId ?? input.defaultQuarantineBinId ?? null)
      : input.binId;

    if (!targetBinId) {
      return err(
        createAppError(
          "CONFLICT",
          "Quarantine Zone Bin is required for damaged or suspect stock.",
          {
            rule: "missing_quarantine_bin",
          },
        ),
      );
    }

    const storageGoodQuant = findBinQuant(
      input.binId,
      finding.linkedSkuId,
      finding.linkedBatchId,
      "good",
    );
    const availableForDirectReclass = isQuarantineFinding
      ? Math.max(
          0,
          (storageGoodQuant?.quantityOnHand ?? 0) - (storageGoodQuant?.quantityAllocated ?? 0),
        )
      : 0;
    const directReclass = isQuarantineFinding
      ? Math.min(availableForDirectReclass, finding.quantity)
      : 0;
    const excessFromLostAndFound = finding.quantity - directReclass;

    if (directReclass > 0 && storageGoodQuant) {
      const nextSourceOnHand = storageGoodQuant.quantityOnHand - directReclass;
      await ports.updateQuantBalancesInTx(transaction, input.warehouseId, storageGoodQuant.id, {
        quantityOnHand: nextSourceOnHand,
        quantityAllocated: storageGoodQuant.quantityAllocated,
        quantityExpected: storageGoodQuant.quantityExpected,
        earliestReceiptAt: computeEarliestReceiptAfterOutflow({
          nextOnHand: nextSourceOnHand,
          currentEarliestReceiptAt: storageGoodQuant.earliestReceiptAt,
        }),
      });
      const targetQuant = findBinQuant(
        targetBinId,
        finding.linkedSkuId,
        finding.linkedBatchId,
        targetQuality,
      );
      if (targetQuant) {
        await ports.updateQuantBalancesInTx(transaction, input.warehouseId, targetQuant.id, {
          quantityOnHand: targetQuant.quantityOnHand + directReclass,
          quantityAllocated: targetQuant.quantityAllocated,
          quantityExpected: targetQuant.quantityExpected,
          earliestReceiptAt: computeEarliestReceiptOnInflow({
            currentOnHand: targetQuant.quantityOnHand,
            currentEarliestReceiptAt: targetQuant.earliestReceiptAt,
            incomingEarliestReceiptAt: storageGoodQuant.earliestReceiptAt ?? now,
          }),
        });
      }
      const entry = await ports.insertLedgerEntryInTx(transaction, {
        id: ports.generateId(),
        warehouseId: input.warehouseId,
        skuId: finding.linkedSkuId,
        batchId: finding.linkedBatchId,
        qualityStatus: targetQuality,
        quantity: directReclass,
        fromLocationType: "bin",
        fromLocationId: input.binId,
        toLocationType: "bin",
        toLocationId: targetBinId,
        movementKind: "adjustment",
        reasonCode: "cycle_count_variance",
        reasonExplanation: null,
        putawayRuleId: null,
        operationReference: input.discrepancyAdjustmentId,
        actorUserId: input.actorUserId,
      });
      ledgerEntryIds.push(entry.id);
    }

    if (excessFromLostAndFound > 0) {
      const targetQuant = findBinQuant(
        targetBinId,
        finding.linkedSkuId,
        finding.linkedBatchId,
        targetQuality,
      );
      if (targetQuant) {
        await ports.updateQuantBalancesInTx(transaction, input.warehouseId, targetQuant.id, {
          quantityOnHand: targetQuant.quantityOnHand + excessFromLostAndFound,
          quantityAllocated: targetQuant.quantityAllocated,
          quantityExpected: targetQuant.quantityExpected,
          earliestReceiptAt: computeEarliestReceiptOnInflow({
            currentOnHand: targetQuant.quantityOnHand,
            currentEarliestReceiptAt: targetQuant.earliestReceiptAt,
            incomingEarliestReceiptAt: now,
          }),
        });
      }
      const entry = await ports.insertLedgerEntryInTx(transaction, {
        id: ports.generateId(),
        warehouseId: input.warehouseId,
        skuId: finding.linkedSkuId,
        batchId: finding.linkedBatchId,
        qualityStatus: targetQuality,
        quantity: excessFromLostAndFound,
        fromLocationType: "lost_and_found",
        fromLocationId: null,
        toLocationType: "bin",
        toLocationId: targetBinId,
        movementKind: "adjustment",
        reasonCode: "cycle_count_variance",
        reasonExplanation: null,
        putawayRuleId: null,
        operationReference: input.discrepancyAdjustmentId,
        actorUserId: input.actorUserId,
      });
      ledgerEntryIds.push(entry.id);
    }
  }

  return ok({ ledgerEntryIds });
}
