import { type AppError, createAppError, err, ok, type Result } from "@/shared/errors";
import {
  type AuditTaskReclaimReasonCode,
  blindCountSubmitSchema,
  blindRecountReclaimSchema,
  type CountedTupleInput,
  canCancelCampaignBin,
  computeWholeBinVariance,
  evaluateRecountClaimExclusion,
  isPriorViewWithinLookback,
  launchCycleCountCampaignSchema,
  MAX_CAMPAIGN_BINS,
} from "../domain";
import type { AuditPorts } from "./ports";

export interface LaunchCampaignCommand {
  readonly warehouseId: string;
  readonly callerUserId: string;
  readonly input: unknown;
}

export interface SubmitBlindCountCommand {
  readonly warehouseId: string;
  readonly callerUserId: string;
  readonly taskId: string;
  readonly input: unknown;
}

export interface ReclaimBlindRecountCommand {
  readonly warehouseId: string;
  readonly callerUserId: string;
  readonly taskId: string;
  readonly input: {
    readonly reasonCode: AuditTaskReclaimReasonCode;
    readonly reasonExplanation?: string | null;
  };
}

export function createCampaignAndRecountUseCases(ports: AuditPorts) {
  return {
    async launchCycleCountCampaign(command: LaunchCampaignCommand): Promise<
      Result<
        {
          readonly campaignId: string;
          readonly totalBinsCount: number;
          readonly skippedInactiveBinsCount: number;
          readonly allocatedWarningBinIds: readonly string[];
          readonly expectedWarningBinIds: readonly string[];
        },
        AppError
      >
    > {
      const membershipResult = await ports.warehouses.requireActiveMembership(
        command.warehouseId,
        command.callerUserId,
      );
      if (!membershipResult.ok) {
        return membershipResult;
      }
      const membership = membershipResult.value;
      if (
        membership.activeRole !== "warehouse_manager" &&
        membership.activeRole !== "wms_operator"
      ) {
        return err(
          createAppError(
            "FORBIDDEN",
            "Only Warehouse Manager / Supervisor or WMS Operator / Dispatcher may launch Cycle Count Campaigns.",
          ),
        );
      }

      const parsed = launchCycleCountCampaignSchema.safeParse(command.input);
      if (!parsed.success) {
        return err(
          createAppError(
            "VALIDATION_ERROR",
            parsed.error.issues[0]?.message ?? "Invalid cycle count campaign parameters.",
          ),
        );
      }

      const rateLimit = await ports.consumeWriteRateLimit(
        command.warehouseId,
        command.callerUserId,
      );
      if (!rateLimit.allowed) {
        return err(
          createAppError("RATE_LIMITED", "Too many audit write requests. Please retry shortly.", {
            retryAfterSeconds: rateLimit.retryAfterSeconds,
          }),
        );
      }

      return ports.withTransaction(async (transaction) => {
        const warehouse = await ports.warehouses.lockWarehouseInTx(
          transaction,
          command.warehouseId,
        );
        if (!warehouse) {
          return err(createAppError("NOT_FOUND", "Warehouse not found."));
        }

        const payload = parsed.data;
        let resolvedBinIds = payload.binIds;
        let skippedInactiveBinsCount = 0;

        if (payload.selectionMode === "sku_union") {
          resolvedBinIds = [
            ...(await ports.inventory.listActiveStorageBinIdsForSkusInTx(
              transaction,
              command.warehouseId,
              payload.targetSkuIds,
            )),
          ];
          if (resolvedBinIds.length === 0) {
            return err(
              createAppError(
                "VALIDATION_ERROR",
                "Selected SKUs have zero active Storage Bins with positive on-hand balance.",
                { reason: "empty_sku_union" },
              ),
            );
          }
        }

        const resolved = await ports.topology.resolveStorageBinsForCampaignInTx(transaction, {
          warehouseId: command.warehouseId,
          selectionMode: payload.selectionMode,
          binIds: resolvedBinIds,
          targetZoneId: payload.targetZoneId ?? null,
          targetAisleFrom: payload.targetAisleFrom ?? null,
          targetAisleTo: payload.targetAisleTo ?? null,
        });
        skippedInactiveBinsCount = resolved.skippedInactiveBinsCount;

        if (resolved.bins.length === 0) {
          return err(
            createAppError(
              "VALIDATION_ERROR",
              "No active Storage Bins matched the campaign scope.",
            ),
          );
        }
        if (resolved.bins.length > MAX_CAMPAIGN_BINS) {
          return err(
            createAppError(
              "VALIDATION_ERROR",
              `Campaign target cannot exceed ${MAX_CAMPAIGN_BINS} Bins.`,
            ),
          );
        }

        const targetBinIds = [...resolved.bins.map((bin) => bin.id)].sort();
        for (const binId of targetBinIds) {
          const lockedBin = await ports.topology.lockBinInTx(
            transaction,
            command.warehouseId,
            binId,
          );
          if (!lockedBin?.isActive || lockedBin.zoneType !== "storage") {
            return err(
              createAppError(
                "VALIDATION_ERROR",
                "Every explicitly targeted Bin must be an active Storage Bin.",
              ),
            );
          }
        }

        const warningMap = await ports.inventory.inspectBinsAllocatedExpectedInTx(
          transaction,
          command.warehouseId,
          targetBinIds,
        );

        const now = ports.now();
        const campaignId = ports.generateId();
        const campaign = await ports.campaigns.insertCampaignInTx(transaction, {
          id: campaignId,
          warehouseId: command.warehouseId,
          title: payload.title,
          selectionMode: payload.selectionMode,
          isSkuScoped: payload.selectionMode === "sku_union",
          targetZoneId:
            payload.selectionMode === "zone_range" ? (payload.targetZoneId ?? null) : null,
          targetAisleFrom:
            payload.selectionMode === "zone_range" ? (payload.targetAisleFrom ?? null) : null,
          targetAisleTo:
            payload.selectionMode === "zone_range" ? (payload.targetAisleTo ?? null) : null,
          targetSkuIds: payload.selectionMode === "sku_union" ? payload.targetSkuIds : [],
          status: "in_progress",
          totalBinsCount: targetBinIds.length,
          completedBinsCount: 0,
          cancelledBinsCount: 0,
          createdByUserId: command.callerUserId,
          completedAt: null,
          cancelledAt: null,
          createdAt: now,
          updatedAt: now,
        });

        const allocatedWarningBinIds: string[] = [];
        const expectedWarningBinIds: string[] = [];
        const campaignBinRows = [];

        for (const binId of targetBinIds) {
          const warning = warningMap.get(binId) ?? { hasAllocated: false, hasExpected: false };
          if (warning.hasAllocated) {
            allocatedWarningBinIds.push(binId);
          }
          if (warning.hasExpected) {
            expectedWarningBinIds.push(binId);
          }

          await ports.topology.acquireFreezeHoldInTx(transaction, {
            warehouseId: command.warehouseId,
            binId,
            holdOrigin: "cycle_count",
            reasonCode: "inventory_discrepancy_cycle_count",
            placedByUserId: command.callerUserId,
            note: `Campaign: ${payload.title}`,
          });

          const existingAdjustment = await ports.adjustments.findPendingAdjustmentForBinInTx(
            transaction,
            command.warehouseId,
            binId,
          );
          const existingTask = existingAdjustment
            ? null
            : await ports.tasks.findActiveBlindRecountForBinInTx(
                transaction,
                command.warehouseId,
                binId,
              );

          let warehouseTaskId: string | null = existingTask?.id ?? null;
          const discrepancyAdjustmentId: string | null = existingAdjustment?.id ?? null;
          const isSharedLink = Boolean(existingAdjustment || existingTask);

          if (!existingAdjustment && !existingTask) {
            const createdTask = await ports.tasks.createBlindRecountTaskInTx(transaction, {
              warehouseId: command.warehouseId,
              binId,
              sourceOrigin: "cycle_count_campaign",
              attemptNumber: 1,
              createdByUserId: command.callerUserId,
            });
            warehouseTaskId = createdTask.id;
          }

          campaignBinRows.push({
            id: ports.generateId(),
            warehouseId: command.warehouseId,
            campaignId: campaign.id,
            binId,
            linkStatus: "active",
            warehouseTaskId,
            discrepancyAdjustmentId,
            isSharedLink,
            hadAllocatedWarning: warning.hasAllocated,
            hadExpectedWarning: warning.hasExpected,
            settledAt: null,
            cancelledByUserId: null,
            cancelledAt: null,
            createdAt: now,
            updatedAt: now,
          });
        }

        await ports.campaigns.insertCampaignBinsInTx(transaction, campaignBinRows);

        return ok({
          campaignId: campaign.id,
          totalBinsCount: campaign.totalBinsCount,
          skippedInactiveBinsCount,
          allocatedWarningBinIds,
          expectedWarningBinIds,
        });
      });
    },

    async cancelCampaignBinCount(input: {
      readonly warehouseId: string;
      readonly callerUserId: string;
      readonly campaignId: string;
      readonly campaignBinId: string;
    }): Promise<
      Result<
        { readonly campaignStatus: string; readonly linkStatus: "cancelled" | "detached" },
        AppError
      >
    > {
      const membershipResult = await ports.warehouses.requireActiveMembership(
        input.warehouseId,
        input.callerUserId,
      );
      if (!membershipResult.ok) {
        return membershipResult;
      }
      const membership = membershipResult.value;
      if (
        membership.activeRole !== "warehouse_manager" &&
        membership.activeRole !== "wms_operator"
      ) {
        return err(
          createAppError(
            "FORBIDDEN",
            "Only Warehouse Manager / Supervisor or WMS Operator / Dispatcher may cancel campaign counts.",
          ),
        );
      }

      const rateLimit = await ports.consumeWriteRateLimit(input.warehouseId, input.callerUserId);
      if (!rateLimit.allowed) {
        return err(
          createAppError("RATE_LIMITED", "Too many audit write requests. Please retry shortly.", {
            retryAfterSeconds: rateLimit.retryAfterSeconds,
          }),
        );
      }

      return ports.withTransaction(async (transaction) => {
        await ports.warehouses.lockWarehouseInTx(transaction, input.warehouseId);
        const campaignBin = await ports.campaigns.lockCampaignBinInTx(
          transaction,
          input.warehouseId,
          input.campaignId,
          input.campaignBinId,
        );
        if (!campaignBin) {
          return err(createAppError("NOT_FOUND", "Campaign bin link not found."));
        }

        const task = campaignBin.warehouseTaskId
          ? await ports.tasks.lockBlindRecountTaskInTx(
              transaction,
              input.warehouseId,
              campaignBin.warehouseTaskId,
            )
          : null;

        const decision = canCancelCampaignBin({
          linkStatus: campaignBin.linkStatus as "active" | "completed" | "cancelled" | "detached",
          taskStatus: campaignBin.discrepancyAdjustmentId
            ? "pending_review"
            : (task?.status ?? null),
          taskSourceOrigin: task?.sourceOrigin ?? null,
          isSharedLink: campaignBin.isSharedLink,
        });

        if (!decision.allowed) {
          return err(
            createAppError("CONFLICT", decision.reason, {
              reason: "invalid_cancel_lifecycle",
            }),
          );
        }

        const now = ports.now();
        const otherLinksCount = campaignBin.warehouseTaskId
          ? await ports.campaigns.countOtherActiveLinksForTaskInTx(
              transaction,
              input.warehouseId,
              campaignBin.warehouseTaskId,
              campaignBin.id,
            )
          : 0;
        const isShared = campaignBin.isSharedLink || otherLinksCount > 0;
        const nextLinkStatus = isShared ? "detached" : "cancelled";

        await ports.campaigns.markCampaignBinCancelledOrDetachedInTx(
          transaction,
          input.warehouseId,
          campaignBin.id,
          nextLinkStatus,
          input.callerUserId,
          now,
        );

        if (!isShared && campaignBin.warehouseTaskId) {
          const cancelResult = await ports.tasks.cancelOpenCampaignBlindRecountTaskInTx(
            transaction,
            {
              warehouseId: input.warehouseId,
              taskId: campaignBin.warehouseTaskId,
              cancelledByUserId: input.callerUserId,
            },
          );
          if (!cancelResult.ok) {
            return err(
              createAppError("CONFLICT", cancelResult.reason, {
                reason: "invalid_cancel_lifecycle",
              }),
            );
          }

          await ports.topology.releaseFreezeHoldsByOriginInTx(transaction, {
            warehouseId: input.warehouseId,
            binId: campaignBin.binId,
            origins: ["cycle_count"],
            releasedByUserId: input.callerUserId,
            releaseReasonCode: "cycle_count_cancelled",
            releaseNote: "Open campaign count cancelled",
          });
        }

        const updatedCampaign = await ports.campaigns.recomputeCampaignProgressInTx(
          transaction,
          input.warehouseId,
          input.campaignId,
          now,
        );

        return ok({
          campaignStatus: updatedCampaign?.status ?? "in_progress",
          linkStatus: nextLinkStatus,
        });
      });
    },

    async claimBlindRecountTask(input: {
      readonly warehouseId: string;
      readonly callerUserId: string;
      readonly taskId: string;
    }): Promise<
      Result<
        {
          readonly taskId: string;
          readonly binId: string;
          readonly binCanonicalAddress: string;
          readonly claimToken: string;
          readonly attemptNumber: number;
          readonly sameAuditorRecountBadge: boolean;
        },
        AppError
      >
    > {
      const membershipResult = await ports.warehouses.requireActiveMembership(
        input.warehouseId,
        input.callerUserId,
      );
      if (!membershipResult.ok) {
        return membershipResult;
      }
      const membership = membershipResult.value;
      if (membership.activeRole !== "inventory_auditor") {
        return err(
          createAppError(
            "FORBIDDEN",
            "Only Inventory Auditor may claim and execute Blind Recount Tasks.",
          ),
        );
      }

      const rateLimit = await ports.consumeWriteRateLimit(input.warehouseId, input.callerUserId);
      if (!rateLimit.allowed) {
        return err(
          createAppError("RATE_LIMITED", "Too many audit write requests. Please retry shortly.", {
            retryAfterSeconds: rateLimit.retryAfterSeconds,
          }),
        );
      }

      return ports.withTransaction(async (transaction) => {
        await ports.warehouses.lockWarehouseInTx(transaction, input.warehouseId);
        const task = await ports.tasks.lockBlindRecountTaskInTx(
          transaction,
          input.warehouseId,
          input.taskId,
        );
        if (!task) {
          return err(createAppError("NOT_FOUND", "Blind Recount Task not found."));
        }
        if (task.status !== "open") {
          return err(
            createAppError("TASK_ALREADY_CLAIMED", "Blind Recount Task is no longer open."),
          );
        }

        const otherAuditorsCount = await ports.warehouses.countOtherActiveRoleHoldersInTx(
          transaction,
          input.warehouseId,
          input.callerUserId,
          "inventory_auditor",
        );

        const exclusion = evaluateRecountClaimExclusion({
          isSandbox: membership.isSandbox,
          priorAuditorUserId: task.priorAuditorUserId,
          claimingUserId: input.callerUserId,
          otherActiveAuditorOrOwnerCount: otherAuditorsCount,
        });

        if (!exclusion.allowed) {
          return err(
            createAppError(
              "FORBIDDEN",
              "Another Inventory Auditor or Warehouse Owner must perform this rejected recount.",
              { reason: exclusion.reason },
            ),
          );
        }

        const bin = await ports.topology.lockBinInTx(transaction, input.warehouseId, task.binId);
        if (!bin) {
          return err(createAppError("NOT_FOUND", "Target Bin not found."));
        }

        const claimResult = await ports.tasks.claimBlindRecountTaskInTx(transaction, {
          warehouseId: input.warehouseId,
          taskId: input.taskId,
          userId: input.callerUserId,
        });

        if (!claimResult.ok) {
          return err(createAppError("CONFLICT", claimResult.reason));
        }

        return ok({
          taskId: claimResult.taskId,
          binId: task.binId,
          binCanonicalAddress: bin.canonicalAddress,
          claimToken: claimResult.claimToken,
          attemptNumber: claimResult.attemptNumber,
          sameAuditorRecountBadge: exclusion.sameAuditorRecountBadge,
        });
      });
    },

    async submitBlindCount(
      command: SubmitBlindCountCommand,
    ): Promise<
      Result<
        | { readonly outcome: "zero_variance_closed"; readonly taskId: string }
        | { readonly outcome: "pending_review"; readonly adjustmentId: string },
        AppError
      >
    > {
      const membershipResult = await ports.warehouses.requireActiveMembership(
        command.warehouseId,
        command.callerUserId,
      );
      if (!membershipResult.ok) {
        return membershipResult;
      }
      if (membershipResult.value.activeRole !== "inventory_auditor") {
        return err(
          createAppError("FORBIDDEN", "Only Inventory Auditor may submit Blind Recount counts."),
        );
      }

      const parsed = blindCountSubmitSchema.safeParse(command.input);
      if (!parsed.success) {
        return err(
          createAppError(
            "VALIDATION_ERROR",
            parsed.error.issues[0]?.message ?? "Invalid blind count submission.",
          ),
        );
      }

      const rateLimit = await ports.consumeWriteRateLimit(
        command.warehouseId,
        command.callerUserId,
      );
      if (!rateLimit.allowed) {
        return err(
          createAppError("RATE_LIMITED", "Too many audit write requests. Please retry shortly.", {
            retryAfterSeconds: rateLimit.retryAfterSeconds,
          }),
        );
      }

      return ports.withTransaction(async (transaction) => {
        await ports.warehouses.lockWarehouseInTx(transaction, command.warehouseId);
        const payload = parsed.data;
        const task = await ports.tasks.lockBlindRecountTaskInTx(
          transaction,
          command.warehouseId,
          command.taskId,
        );
        if (!task) {
          return err(createAppError("NOT_FOUND", "Blind Recount Task not found."));
        }
        if (task.status !== "in_progress" || task.assignedUserId !== command.callerUserId) {
          return err(
            createAppError("CONFLICT", "Blind Recount Task is not actively claimed by you."),
          );
        }
        if (task.claimToken !== payload.claimToken) {
          return err(
            createAppError(
              "CONFLICT",
              "Your claim token is stale because the task was reclaimed. Refresh and reclaim.",
              { reason: "stale_claim_token" },
            ),
          );
        }

        const normalizedCountedLines: CountedTupleInput[] = [];
        for (const line of payload.countedLines) {
          const catalogLine = await ports.catalog.resolveCountLineInputInTx(transaction, {
            warehouseId: command.warehouseId,
            skuId: line.skuId,
            skuPackagingId: line.skuPackagingId ?? null,
          });
          if (!catalogLine) {
            return err(
              createAppError("VALIDATION_ERROR", "Scanned SKU or packaging could not be resolved."),
            );
          }
          if (catalogLine.trackBatches && !line.batchId) {
            return err(
              createAppError(
                "VALIDATION_ERROR",
                "Batch is required for batch-tracked SKUs (use Unmatched Finding if unrecognized).",
              ),
            );
          }
          normalizedCountedLines.push({
            skuId: catalogLine.skuId,
            batchId: line.batchId ?? null,
            qualityStatus: line.qualityStatus,
            countedQuantity: line.quantity * catalogLine.packagingMultiplier,
          });
        }

        const baseline = await ports.inventory.listBinOnHandBaselineInTx(
          transaction,
          command.warehouseId,
          task.binId,
        );
        const varianceResult = computeWholeBinVariance({
          expectedTuples: baseline.map((item) => ({
            skuId: item.skuId,
            batchId: item.batchId,
            qualityStatus: item.qualityStatus,
            expectedQuantity: item.onHandQuantity,
          })),
          countedLines: normalizedCountedLines,
        });

        const completeResult = await ports.tasks.completeBlindRecountTaskInTx(transaction, {
          warehouseId: command.warehouseId,
          taskId: task.id,
          userId: command.callerUserId,
          claimToken: payload.claimToken,
        });
        if (!completeResult.ok) {
          return err(
            createAppError("CONFLICT", completeResult.reason, {
              reason: "stale_claim_token",
            }),
          );
        }

        const now = ports.now();
        const activeLinks = await ports.campaigns.listActiveCampaignLinksForTaskInTx(
          transaction,
          command.warehouseId,
          task.id,
        );

        const hasDiscrepancy = varianceResult.hasVariance || payload.unmatchedFindings.length > 0;

        if (!hasDiscrepancy) {
          for (const link of activeLinks) {
            await ports.campaigns.markCampaignBinCompletedInTx(
              transaction,
              command.warehouseId,
              link.id,
              now,
            );
            await ports.campaigns.recomputeCampaignProgressInTx(
              transaction,
              command.warehouseId,
              link.campaignId,
              now,
            );
          }

          await ports.topology.releaseFreezeHoldsByOriginInTx(transaction, {
            warehouseId: command.warehouseId,
            binId: task.binId,
            origins: ["cycle_count", "short_pick"],
            releasedByUserId: command.callerUserId,
            releaseReasonCode: "count_audit_verified",
            releaseNote: "Blind count verified with zero variance",
          });

          return ok({ outcome: "zero_variance_closed" as const, taskId: task.id });
        }

        const lastViewedAt = await ports.balanceViewLogs.findLastViewedAtInTx(
          transaction,
          command.warehouseId,
          command.callerUserId,
        );
        const priorViewed = isPriorViewWithinLookback(lastViewedAt, now);

        const adjustmentId = ports.generateId();
        await ports.adjustments.insertAdjustmentInTx(transaction, {
          id: adjustmentId,
          warehouseId: command.warehouseId,
          binId: task.binId,
          warehouseTaskId: task.id,
          attemptNumber: task.attemptNumber,
          status: "pending_review",
          countedByUserId: command.callerUserId,
          countedAt: now,
          confirmedEmptyBin: payload.confirmedEmptyBin,
          priorBalanceViewedFlag: priorViewed,
          priorBalanceViewedAt: priorViewed ? (lastViewedAt ?? now) : null,
          sameAuditorRecountBadge:
            task.priorAuditorUserId !== null && task.priorAuditorUserId === command.callerUserId,
          defaultQuarantineBinId: null,
          resolvedByUserId: null,
          resolvedAt: null,
          approvalReasonCode: null,
          selfApprovalBadge: null,
          selfApprovalReasonCode: null,
          selfApprovalExplanation: null,
          rejectionReasonCode: null,
          rejectionReasonExplanation: null,
          nextRecountTaskId: null,
          createdAt: now,
          updatedAt: now,
        });

        await ports.adjustments.insertLinesInTx(
          transaction,
          varianceResult.lines.map((line) => ({
            id: ports.generateId(),
            warehouseId: command.warehouseId,
            discrepancyAdjustmentId: adjustmentId,
            skuId: line.skuId,
            batchId: line.batchId,
            qualityStatus: line.qualityStatus,
            expectedQuantity: line.expectedQuantity,
            countedQuantity: line.countedQuantity,
            varianceQuantity: line.varianceQuantity,
            outcomeTag: line.outcomeTag,
            targetQuarantineBinId: null,
            createdAt: now,
          })),
        );

        await ports.adjustments.insertUnmatchedFindingsInTx(
          transaction,
          payload.unmatchedFindings.map((finding) => ({
            id: ports.generateId(),
            warehouseId: command.warehouseId,
            discrepancyAdjustmentId: adjustmentId,
            findingKind: finding.findingKind,
            scannedSkuCode: finding.scannedSkuCode ?? null,
            scannedBatchCode: finding.scannedBatchCode ?? null,
            quantity: finding.quantity,
            note: finding.note ?? null,
            linkedSkuId: finding.linkedSkuId ?? null,
            linkedBatchId: finding.linkedBatchId ?? null,
            relinkedByUserId: null,
            relinkedAt: null,
            targetQuarantineBinId: null,
            createdAt: now,
            updatedAt: now,
          })),
        );

        await ports.campaigns.attachTaskLinksToAdjustmentInTx(
          transaction,
          command.warehouseId,
          task.id,
          adjustmentId,
          now,
        );

        return ok({ outcome: "pending_review" as const, adjustmentId });
      });
    },

    async reclaimBlindRecountTask(
      command: ReclaimBlindRecountCommand,
    ): Promise<Result<{ readonly taskId: string }, AppError>> {
      const membershipResult = await ports.warehouses.requireActiveMembership(
        command.warehouseId,
        command.callerUserId,
      );
      if (!membershipResult.ok) {
        return membershipResult;
      }
      if (membershipResult.value.activeRole !== "warehouse_manager") {
        return err(
          createAppError(
            "FORBIDDEN",
            "Only Warehouse Manager / Supervisor may reclaim stalled Blind Recount Tasks.",
          ),
        );
      }

      const parsed = blindRecountReclaimSchema.safeParse(command.input);
      if (!parsed.success) {
        return err(
          createAppError(
            "VALIDATION_ERROR",
            parsed.error.issues[0]?.message ?? "Invalid reclaim reason.",
          ),
        );
      }

      const rateLimit = await ports.consumeWriteRateLimit(
        command.warehouseId,
        command.callerUserId,
      );
      if (!rateLimit.allowed) {
        return err(
          createAppError("RATE_LIMITED", "Too many audit write requests. Please retry shortly.", {
            retryAfterSeconds: rateLimit.retryAfterSeconds,
          }),
        );
      }

      return ports.withTransaction(async (transaction) => {
        await ports.warehouses.lockWarehouseInTx(transaction, command.warehouseId);
        const result = await ports.tasks.reclaimBlindRecountTaskInTx(transaction, {
          warehouseId: command.warehouseId,
          taskId: command.taskId,
          reclaimedByUserId: command.callerUserId,
          reasonCode: parsed.data.reasonCode,
          reasonExplanation: parsed.data.reasonExplanation ?? null,
        });
        if (!result.ok) {
          return err(createAppError("CONFLICT", result.reason));
        }
        return ok({ taskId: command.taskId });
      });
    },
  };
}
