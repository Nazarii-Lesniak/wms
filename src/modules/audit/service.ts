import { and, asc, between, eq, inArray } from "drizzle-orm";
import {
  evaluateAuditAdvisoryWarningsInTx,
  inspectBinsAllocatedExpectedInTx,
  listActiveStorageBinIdsForSkusInTx,
  listBinOnHandBaselineInTx,
  settleAuditDiscrepancyInTx,
} from "@/modules/inventory";
import {
  cancelOpenCampaignBlindRecountTaskInTx,
  claimBlindRecountTaskInTx,
  completeBlindRecountTaskInTx,
  createBlindRecountTaskInTx,
  findActiveBlindRecountForBinInTx,
  listWarehouseTasks,
  lockBlindRecountTaskInTx,
  reclaimBlindRecountTaskInTx,
} from "@/modules/tasks";
import {
  acquireFreezeHoldInTx,
  type BinFreezeHoldDto,
  type BinFreezeHoldsResponse,
  layerManualFreezeHold,
  listBinFreezeHolds as listTopologyBinFreezeHolds,
  releaseFreezeHoldsByOriginInTx,
  releaseManualFreezeHold,
} from "@/modules/topology";
import {
  countOtherActiveRoleHoldersInTx,
  getWarehouseShellContext,
  type OperationalRole,
} from "@/modules/warehouses";
import { getDatabase } from "@/shared/db/client";
import { batches, bins, skuPackaging, skus, warehouses, zones } from "@/shared/db/schema";
import { type DatabaseTransaction, withResultTransaction } from "@/shared/db/transaction";
import { type AppError, createAppError, err, ok, type Result } from "@/shared/errors";
import { generateUuidV7, isValidUuid } from "@/shared/ids";
import { createAdjustmentAndHoldUseCases } from "./application/adjustment-use-cases";
import {
  createCampaignAndRecountUseCases,
  type LaunchCampaignCommand,
  type ReclaimBlindRecountCommand,
  type SubmitBlindCountCommand,
} from "./application/campaign-recount-use-cases";
import type { AuditPorts } from "./application/ports";
import { createAuditQueries } from "./application/queries";
import {
  AdjustmentRepository,
  AuditQueryRepository,
  BalanceViewLogRepository,
  CampaignRepository,
  createAuditRateLimitAdapter,
} from "./infrastructure";

export function extractTopologyBinFreezeHolds(
  result: Result<BinFreezeHoldsResponse, AppError>,
): readonly BinFreezeHoldDto[] {
  return result.ok ? result.value.holds : [];
}

function withAuditLog<T>(
  operation: string,
  warehouseId: string,
  actorUserId: string,
  fn: () => Promise<Result<T, AppError>>,
): Promise<Result<T, AppError>> {
  const startedAt = Date.now();
  return fn().then((result) => {
    console.info(
      JSON.stringify({
        module: "audit",
        operation,
        warehouseId,
        actorUserId,
        durationMs: Date.now() - startedAt,
        outcome: result.ok ? "ok" : result.error.code,
      }),
    );
    return result;
  });
}

function buildDefaultAuditPorts(): AuditPorts {
  const campaignRepo = new CampaignRepository();
  const adjustmentRepo = new AdjustmentRepository();
  const balanceViewLogRepo = new BalanceViewLogRepository();
  const queryRepo = new AuditQueryRepository();
  const rateLimiter = createAuditRateLimitAdapter();

  return {
    withTransaction: (callback) => withResultTransaction(callback as never) as never,
    generateId: generateUuidV7,
    now: () => new Date(),
    consumeWriteRateLimit: (warehouseId, userId) =>
      rateLimiter.consumeWriteAttempt(warehouseId, userId),
    warehouses: {
      async requireActiveMembership(warehouseId, callerUserId) {
        if (!isValidUuid(warehouseId) || !isValidUuid(callerUserId)) {
          return err(createAppError("NOT_FOUND", "Warehouse not found."));
        }
        const shell = await getWarehouseShellContext(callerUserId, warehouseId);
        if (!shell.ok) {
          return err(createAppError("NOT_FOUND", "Warehouse not found."));
        }
        return ok({
          warehouseId: shell.value.warehouse.id,
          userId: callerUserId,
          activeRole: shell.value.activeRole,
          isSandbox: shell.value.warehouse.isSandbox,
          timezone: shell.value.warehouse.timezone,
          isOwner: shell.value.isOwner,
          grantedRoles: shell.value.grantedRoles,
        });
      },
      async lockWarehouseInTx(transaction, warehouseId) {
        const rows = await transaction
          .select({ id: warehouses.id, isSandbox: warehouses.isSandbox })
          .from(warehouses)
          .where(eq(warehouses.id, warehouseId))
          .for("update")
          .limit(1);
        return rows[0] ?? null;
      },
      countOtherActiveRoleHoldersInTx,
    },
    topology: {
      async resolveStorageBinsForCampaignInTx(transaction, input) {
        if (input.selectionMode === "bins" || input.selectionMode === "sku_union") {
          if (input.binIds.length === 0) {
            return { bins: [], skippedInactiveBinsCount: 0 };
          }
          const rows = await transaction
            .select({
              id: bins.id,
              canonicalAddress: bins.canonicalAddress,
              zoneType: zones.zoneType,
              isActive: bins.isActive,
            })
            .from(bins)
            .innerJoin(
              zones,
              and(eq(zones.warehouseId, bins.warehouseId), eq(zones.id, bins.zoneId)),
            )
            .where(
              and(eq(bins.warehouseId, input.warehouseId), inArray(bins.id, [...input.binIds])),
            )
            .orderBy(asc(bins.id));
          return { bins: rows, skippedInactiveBinsCount: 0 };
        }

        if (!input.targetZoneId) {
          return { bins: [], skippedInactiveBinsCount: 0 };
        }

        const conditions = [
          eq(bins.warehouseId, input.warehouseId),
          eq(bins.zoneId, input.targetZoneId),
          eq(zones.zoneType, "storage"),
        ];
        if (input.targetAisleFrom && input.targetAisleTo) {
          conditions.push(between(bins.aisle, input.targetAisleFrom, input.targetAisleTo));
        }

        const allZoneBins = await transaction
          .select({
            id: bins.id,
            canonicalAddress: bins.canonicalAddress,
            zoneType: zones.zoneType,
            isActive: bins.isActive,
          })
          .from(bins)
          .innerJoin(zones, and(eq(zones.warehouseId, bins.warehouseId), eq(zones.id, bins.zoneId)))
          .where(and(...conditions))
          .orderBy(asc(bins.id));

        const activeBins = allZoneBins.filter((bin) => bin.isActive);
        return {
          bins: activeBins,
          skippedInactiveBinsCount: allZoneBins.length - activeBins.length,
        };
      },
      async lockBinInTx(transaction, warehouseId, binId) {
        const rows = await transaction
          .select({
            id: bins.id,
            canonicalAddress: bins.canonicalAddress,
            zoneType: zones.zoneType,
            isActive: bins.isActive,
            isFrozen: bins.isFrozen,
            storageMode: bins.storageMode,
            maxWeightKg: bins.maxWeightKg,
          })
          .from(bins)
          .innerJoin(zones, and(eq(zones.warehouseId, bins.warehouseId), eq(zones.id, bins.zoneId)))
          .where(and(eq(bins.warehouseId, warehouseId), eq(bins.id, binId)))
          .for("update")
          .limit(1);
        return rows[0] ?? null;
      },
      async acquireFreezeHoldInTx(transaction, input) {
        const res = await acquireFreezeHoldInTx(transaction, {
          warehouseId: input.warehouseId,
          binId: input.binId,
          actorUserId: input.placedByUserId,
          holdOrigin: input.holdOrigin,
          reasonCode: input.reasonCode,
          note: input.note,
        });
        if (!res.ok) {
          throw new Error(res.error.message);
        }
        return { created: Boolean(res.value.hold), holdId: res.value.hold?.id ?? "" };
      },
      async releaseFreezeHoldsByOriginInTx(transaction, input) {
        const res = await releaseFreezeHoldsByOriginInTx(transaction, {
          warehouseId: input.warehouseId,
          binId: input.binId,
          actorUserId: input.releasedByUserId,
          origins: input.origins,
          releaseReasonCode: input.releaseReasonCode,
          releaseNote: input.releaseNote,
        });
        if (!res.ok) {
          throw new Error(res.error.message);
        }
        return { releasedCount: res.value.releasedCount };
      },
      async listBinFreezeHolds(callerUserId, warehouseId, binId) {
        const res = await listTopologyBinFreezeHolds(callerUserId, warehouseId, binId);
        return extractTopologyBinFreezeHolds(res);
      },
      async layerManualFreezeHold(input) {
        const res = await layerManualFreezeHold(
          input.callerUserId,
          input.warehouseId,
          input.binId,
          { reasonCode: input.reasonCode, note: input.note },
        );
        if (!res.ok) {
          return res;
        }
        return ok({ holdId: res.value.hold?.id ?? "" });
      },
      async releaseManualFreezeHold(input) {
        const res = await releaseManualFreezeHold(
          input.callerUserId,
          input.warehouseId,
          input.binId,
          input.holdId ?? input.binId,
          {
            mode: input.mode,
            releaseReasonCode: input.releaseReasonCode,
            releaseNote: input.releaseNote,
          },
        );
        if (!res.ok) {
          return res;
        }
        return ok({ releasedCount: 1 });
      },
    },
    tasks: {
      async createBlindRecountTaskInTx(transaction, input) {
        const created = await createBlindRecountTaskInTx(transaction, {
          id: generateUuidV7(),
          warehouseId: input.warehouseId,
          sourceOrigin:
            input.sourceOrigin === "short_pick_freeze"
              ? "cycle_count_campaign"
              : input.sourceOrigin,
          sourceBinId: input.binId,
          attemptNumber: input.attemptNumber,
          priorAuditorUserId: input.priorAuditorUserId ?? null,
          createdByUserId: input.createdByUserId ?? "",
        });
        return { id: created.id, status: created.status };
      },
      async findActiveBlindRecountForBinInTx(transaction, warehouseId, binId) {
        const task = await findActiveBlindRecountForBinInTx(transaction, warehouseId, binId);
        if (!task) return null;
        return {
          id: task.id,
          warehouseId: task.warehouseId,
          binId: task.sourceBinId,
          status: task.status,
          sourceOrigin: task.sourceOrigin,
          attemptNumber: task.attemptNumber ?? 1,
          assignedUserId: task.assignedToUserId,
          claimToken: task.claimToken ?? null,
          priorAuditorUserId: task.priorAuditorUserId ?? null,
        };
      },
      async lockBlindRecountTaskInTx(transaction, warehouseId, taskId) {
        const task = await lockBlindRecountTaskInTx(transaction, warehouseId, taskId);
        if (!task) return null;
        return {
          id: task.id,
          warehouseId: task.warehouseId,
          binId: task.sourceBinId,
          status: task.status,
          sourceOrigin: task.sourceOrigin,
          attemptNumber: task.attemptNumber ?? 1,
          assignedUserId: task.assignedToUserId,
          claimToken: task.claimToken ?? null,
          priorAuditorUserId: task.priorAuditorUserId ?? null,
        };
      },
      async claimBlindRecountTaskInTx(transaction, input) {
        const claimToken = generateUuidV7();
        const updated = await claimBlindRecountTaskInTx(transaction, {
          warehouseId: input.warehouseId,
          taskId: input.taskId,
          actorUserId: input.userId,
          claimToken,
        });
        if (!updated) {
          return { ok: false, reason: "Blind Recount Task could not be claimed." };
        }
        return {
          ok: true,
          taskId: updated.id,
          claimToken: updated.claimToken ?? claimToken,
          attemptNumber: updated.attemptNumber ?? 1,
        };
      },
      async completeBlindRecountTaskInTx(transaction, input) {
        const updated = await completeBlindRecountTaskInTx(
          transaction,
          input.warehouseId,
          input.taskId,
        );
        return updated ? { ok: true } : { ok: false, reason: "Blind Recount Task not found." };
      },
      async cancelOpenCampaignBlindRecountTaskInTx(transaction, input) {
        const updated = await cancelOpenCampaignBlindRecountTaskInTx(
          transaction,
          input.warehouseId,
          input.taskId,
        );
        return updated
          ? { ok: true }
          : { ok: false, reason: "Blind Recount Task could not be cancelled." };
      },
      async reclaimBlindRecountTaskInTx(transaction, input) {
        const updated = await reclaimBlindRecountTaskInTx(transaction, {
          warehouseId: input.warehouseId,
          taskId: input.taskId,
          supervisorUserId: input.reclaimedByUserId,
          reasonCode: input.reasonCode,
          reasonExplanation: input.reasonExplanation ?? null,
        });
        if (!updated) {
          return {
            ok: false,
            reason: "Blind Recount Task is not active or could not be reclaimed.",
          };
        }
        return { ok: true, newClaimToken: updated.claimToken ?? "" };
      },
      async listBlindRecountQueue(input) {
        const res = await listWarehouseTasks(input.callerUserId, input.warehouseId, {
          taskType: "blind_recount",
          status: input.status ?? undefined,
          after: input.after ?? undefined,
          limit: input.limit ?? 25,
        } as never);
        if (!res.ok) {
          return { items: [], hasNext: false, hasPrev: false, nextCursor: null };
        }
        return {
          items: res.value.items as unknown as readonly Record<string, unknown>[],
          hasNext: res.value.hasNext,
          hasPrev: Boolean(res.value.hasPrev),
          nextCursor: res.value.nextCursor,
        };
      },
    },
    inventory: {
      async listBinOnHandBaselineInTx(transaction, warehouseId, binId) {
        const rows = await listBinOnHandBaselineInTx(transaction, warehouseId, binId);
        return rows.map((row) => ({
          skuId: row.skuId,
          batchId: row.batchId,
          qualityStatus: row.qualityStatus,
          onHandQuantity: row.expectedQuantity,
        }));
      },
      listActiveStorageBinIdsForSkusInTx,
      inspectBinsAllocatedExpectedInTx,
      async evaluateAuditAdvisoryWarningsInTx(transaction, warehouseId, binId, countedQuantities) {
        const res = await evaluateAuditAdvisoryWarningsInTx(
          transaction,
          warehouseId,
          binId,
          countedQuantities.map((item) => item.skuId),
        );
        return {
          staticBinWarning: res.staticBinPrimarySkuMismatch,
          weightLimitWarning: res.exceedsBinMaxWeight,
        };
      },
      settleAuditDiscrepancyInTx,
    },
    catalog: {
      async resolveCountLineInputInTx(transaction, input) {
        const skuRows = await transaction
          .select({ id: skus.id, trackBatches: skus.trackBatches })
          .from(skus)
          .where(and(eq(skus.warehouseId, input.warehouseId), eq(skus.id, input.skuId)))
          .limit(1);
        const sku = skuRows[0];
        if (!sku) {
          return null;
        }
        let packagingMultiplier = 1;
        if (input.skuPackagingId) {
          const pkgRows = await transaction
            .select({ baseUomMultiplier: skuPackaging.baseUomMultiplier })
            .from(skuPackaging)
            .where(
              and(
                eq(skuPackaging.warehouseId, input.warehouseId),
                eq(skuPackaging.skuId, input.skuId),
                eq(skuPackaging.id, input.skuPackagingId),
              ),
            )
            .limit(1);
          const pkg = pkgRows[0];
          if (!pkg) {
            return null;
          }
          packagingMultiplier = Number(pkg.baseUomMultiplier);
        }
        return {
          skuId: sku.id,
          trackBatches: sku.trackBatches,
          packagingMultiplier,
        };
      },
      async validateRelinkTargetInTx(transaction, input) {
        const skuRows = await transaction
          .select({ id: skus.id, isActive: skus.isActive })
          .from(skus)
          .where(and(eq(skus.warehouseId, input.warehouseId), eq(skus.id, input.skuId)))
          .limit(1);
        const sku = skuRows[0];
        if (!sku?.isActive) {
          return { ok: false, reason: "Selected SKU is missing or inactive." };
        }
        if (input.batchId) {
          const batchRows = await transaction
            .select({ id: batches.id })
            .from(batches)
            .where(
              and(
                eq(batches.warehouseId, input.warehouseId),
                eq(batches.skuId, input.skuId),
                eq(batches.id, input.batchId),
              ),
            )
            .limit(1);
          if (!batchRows[0]) {
            return { ok: false, reason: "Selected Batch does not belong to this SKU." };
          }
        }
        return { ok: true };
      },
      async inspectBatchSafetyInTx(transaction, warehouseId, batchIds) {
        if (batchIds.length === 0) {
          return new Map();
        }
        const rows = await transaction
          .select({
            id: batches.id,
            isHeld: batches.isHeld,
            expiryDate: batches.expiryDate,
          })
          .from(batches)
          .where(and(eq(batches.warehouseId, warehouseId), inArray(batches.id, [...batchIds])));
        return new Map(
          rows.map((row) => [row.id, { hasBatchHold: row.isHeld, expiryDate: row.expiryDate }]),
        );
      },
    },
    campaigns: campaignRepo,
    adjustments: adjustmentRepo,
    balanceViewLogs: balanceViewLogRepo,
    queries: queryRepo,
  };
}

export async function launchCycleCountCampaign(command: LaunchCampaignCommand) {
  return withAuditLog("launchCycleCountCampaign", command.warehouseId, command.callerUserId, () =>
    createCampaignAndRecountUseCases(buildDefaultAuditPorts()).launchCycleCountCampaign(command),
  );
}

export async function cancelCampaignBinCount(input: {
  readonly warehouseId: string;
  readonly callerUserId: string;
  readonly campaignId: string;
  readonly campaignBinId: string;
}) {
  return withAuditLog("cancelCampaignBinCount", input.warehouseId, input.callerUserId, () =>
    createCampaignAndRecountUseCases(buildDefaultAuditPorts()).cancelCampaignBinCount(input),
  );
}

export async function claimBlindRecountTask(input: {
  readonly warehouseId: string;
  readonly callerUserId: string;
  readonly taskId: string;
}) {
  return withAuditLog("claimBlindRecountTask", input.warehouseId, input.callerUserId, () =>
    createCampaignAndRecountUseCases(buildDefaultAuditPorts()).claimBlindRecountTask(input),
  );
}

export async function submitBlindCount(command: SubmitBlindCountCommand) {
  return withAuditLog("submitBlindCount", command.warehouseId, command.callerUserId, () =>
    createCampaignAndRecountUseCases(buildDefaultAuditPorts()).submitBlindCount(command),
  );
}

export async function reclaimBlindRecountTask(command: ReclaimBlindRecountCommand) {
  return withAuditLog("reclaimBlindRecountTask", command.warehouseId, command.callerUserId, () =>
    createCampaignAndRecountUseCases(buildDefaultAuditPorts()).reclaimBlindRecountTask(command),
  );
}

export async function listCycleCountCampaigns(input: {
  readonly warehouseId: string;
  readonly callerUserId: string;
  readonly status?: string | null;
  readonly skuId?: string | null;
  readonly search?: string | null;
  readonly after?: string | null;
  readonly limit?: number;
}) {
  return createAuditQueries(buildDefaultAuditPorts()).listCycleCountCampaigns(input);
}

export async function getCycleCountCampaign(input: {
  readonly warehouseId: string;
  readonly callerUserId: string;
  readonly campaignId: string;
}) {
  return createAuditQueries(buildDefaultAuditPorts()).getCycleCountCampaign(input);
}

export async function listBlindRecountTasks(input: {
  readonly warehouseId: string;
  readonly callerUserId: string;
  readonly status?: string | null;
  readonly after?: string | null;
  readonly limit?: number;
}) {
  return createAuditQueries(buildDefaultAuditPorts()).listBlindRecountTasks(input);
}

export async function listBlindCountSimulateScanCatalog(input: {
  readonly warehouseId: string;
  readonly callerUserId: string;
  readonly taskId: string;
  readonly search?: string | null;
  readonly after?: string | null;
  readonly limit?: number;
}) {
  return createAuditQueries(buildDefaultAuditPorts()).listBlindCountSimulateScanCatalog(input);
}

export async function listDiscrepancyAdjustments(input: {
  readonly warehouseId: string;
  readonly callerUserId: string;
  readonly status?: string | null;
  readonly binId?: string | null;
  readonly after?: string | null;
  readonly limit?: number;
}) {
  return createAuditQueries(buildDefaultAuditPorts()).listDiscrepancyAdjustments(input);
}

export async function getDiscrepancyAdjustment(input: {
  readonly warehouseId: string;
  readonly callerUserId: string;
  readonly adjustmentId: string;
}) {
  return createAuditQueries(buildDefaultAuditPorts()).getDiscrepancyAdjustment(input);
}

export async function relinkUnmatchedFinding(command: {
  readonly warehouseId: string;
  readonly callerUserId: string;
  readonly adjustmentId: string;
  readonly findingId: string;
  readonly input: unknown;
}) {
  return withAuditLog("relinkUnmatchedFinding", command.warehouseId, command.callerUserId, () =>
    createAdjustmentAndHoldUseCases(buildDefaultAuditPorts()).relinkUnmatchedFinding(command),
  );
}

export async function approveDiscrepancyAdjustment(command: {
  readonly warehouseId: string;
  readonly callerUserId: string;
  readonly adjustmentId: string;
  readonly input: unknown;
}) {
  return withAuditLog(
    "approveDiscrepancyAdjustment",
    command.warehouseId,
    command.callerUserId,
    () =>
      createAdjustmentAndHoldUseCases(buildDefaultAuditPorts()).approveDiscrepancyAdjustment(
        command,
      ),
  );
}

export async function rejectDiscrepancyAdjustment(command: {
  readonly warehouseId: string;
  readonly callerUserId: string;
  readonly adjustmentId: string;
  readonly input: unknown;
}) {
  return withAuditLog(
    "rejectDiscrepancyAdjustment",
    command.warehouseId,
    command.callerUserId,
    () =>
      createAdjustmentAndHoldUseCases(buildDefaultAuditPorts()).rejectDiscrepancyAdjustment(
        command,
      ),
  );
}

export async function listBinFreezeHolds(input: {
  readonly warehouseId: string;
  readonly callerUserId: string;
  readonly binId: string;
}) {
  return createAdjustmentAndHoldUseCases(buildDefaultAuditPorts()).listBinFreezeHolds(input);
}

export async function layerManualFreezeHoldService(command: {
  readonly warehouseId: string;
  readonly callerUserId: string;
  readonly binId: string;
  readonly input: unknown;
}) {
  return withAuditLog("layerManualFreezeHold", command.warehouseId, command.callerUserId, () =>
    createAdjustmentAndHoldUseCases(buildDefaultAuditPorts()).layerManualFreezeHold(command),
  );
}

export async function releaseManualFreezeHoldService(command: {
  readonly warehouseId: string;
  readonly callerUserId: string;
  readonly binId: string;
  readonly holdId?: string;
  readonly input: unknown;
}) {
  return withAuditLog("releaseManualFreezeHold", command.warehouseId, command.callerUserId, () =>
    createAdjustmentAndHoldUseCases(buildDefaultAuditPorts()).releaseManualFreezeHold(command),
  );
}

export async function inspectActiveAuditBlockersInTx(
  transaction: DatabaseTransaction,
  warehouseId: string,
  binId: string,
): Promise<{
  readonly activeRecountTaskId: string | null;
  readonly pendingAdjustmentId: string | null;
}> {
  const adjustmentRepo = new AdjustmentRepository();
  const [activeTask, pendingAdjustment] = await Promise.all([
    findActiveBlindRecountForBinInTx(transaction, warehouseId, binId),
    adjustmentRepo.findPendingAdjustmentForBinInTx(transaction, warehouseId, binId),
  ]);
  return {
    activeRecountTaskId: activeTask?.id ?? null,
    pendingAdjustmentId: pendingAdjustment?.id ?? null,
  };
}

export async function recordNonRedactedBalanceViewInTx(input: {
  readonly warehouseId: string;
  readonly userId: string;
  readonly activeRole: OperationalRole;
}): Promise<void> {
  if (input.activeRole === "inventory_auditor") {
    return;
  }
  await new BalanceViewLogRepository().upsertLastViewedAt(
    input.warehouseId,
    input.userId,
    new Date(),
  );
}

export async function recordManagementDashboardBalanceView(input: {
  readonly warehouseId: string;
  readonly userId: string;
  readonly activeRole: OperationalRole;
}): Promise<void> {
  if (input.activeRole !== "warehouse_manager" && input.activeRole !== "system_administrator") {
    return;
  }
  await new BalanceViewLogRepository().upsertLastViewedAt(
    input.warehouseId,
    input.userId,
    new Date(),
    { minIntervalMinutes: 10 },
  );
}

export { getDatabase };
