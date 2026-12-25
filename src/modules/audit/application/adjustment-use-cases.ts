import type { BinFreezeHoldDto } from "@/modules/topology";
import { type AppError, createAppError, err, ok, type Result } from "@/shared/errors";
import {
  discrepancyAdjustmentApproveSchema,
  discrepancyAdjustmentRejectSchema,
  evaluateApprovalSoD,
  freezeHoldReleaseSchema,
  manualFreezeHoldCreateSchema,
  relinkUnmatchedFindingSchema,
} from "../domain";
import type { AuditPorts } from "./ports";

function formatLocalDateIso(date: Date, timezone: string): string {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return formatter.format(date);
}

export function createAdjustmentAndHoldUseCases(ports: AuditPorts) {
  return {
    async relinkUnmatchedFinding(command: {
      readonly warehouseId: string;
      readonly callerUserId: string;
      readonly adjustmentId: string;
      readonly findingId: string;
      readonly input: unknown;
    }): Promise<Result<{ readonly findingId: string }, AppError>> {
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
            "Only Warehouse Manager / Supervisor may re-link Unmatched Findings.",
          ),
        );
      }

      const parsed = relinkUnmatchedFindingSchema.safeParse(command.input);
      if (!parsed.success) {
        return err(
          createAppError(
            "VALIDATION_ERROR",
            parsed.error.issues[0]?.message ?? "Invalid re-link payload.",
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
        const adjustment = await ports.adjustments.lockAdjustmentInTx(
          transaction,
          command.warehouseId,
          command.adjustmentId,
        );
        if (!adjustment) {
          return err(createAppError("NOT_FOUND", "Discrepancy Adjustment not found."));
        }
        if (adjustment.status !== "pending_review") {
          return err(
            createAppError(
              "CONFLICT",
              "Only Pending Review Discrepancy Adjustments can have findings re-linked.",
            ),
          );
        }

        const finding = await ports.adjustments.lockUnmatchedFindingInTx(
          transaction,
          command.warehouseId,
          command.adjustmentId,
          command.findingId,
        );
        if (!finding) {
          return err(createAppError("NOT_FOUND", "Unmatched Finding not found."));
        }

        const validation = await ports.catalog.validateRelinkTargetInTx(transaction, {
          warehouseId: command.warehouseId,
          skuId: parsed.data.linkedSkuId,
          batchId: parsed.data.linkedBatchId ?? null,
        });
        if (!validation.ok) {
          return err(createAppError("VALIDATION_ERROR", validation.reason));
        }

        const updated = await ports.adjustments.relinkUnmatchedFindingInTx(transaction, {
          warehouseId: command.warehouseId,
          findingId: finding.id,
          linkedSkuId: parsed.data.linkedSkuId,
          linkedBatchId: parsed.data.linkedBatchId ?? null,
          relinkedByUserId: command.callerUserId,
          now: ports.now(),
        });
        if (!updated) {
          return err(createAppError("NOT_FOUND", "Unmatched Finding not found."));
        }

        return ok({ findingId: updated.id });
      });
    },

    async approveDiscrepancyAdjustment(command: {
      readonly warehouseId: string;
      readonly callerUserId: string;
      readonly adjustmentId: string;
      readonly input: unknown;
    }): Promise<
      Result<
        {
          readonly adjustmentId: string;
          readonly ledgerEntryIds: readonly string[];
          readonly selfApprovalBadge: string | null;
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
      if (membership.activeRole !== "warehouse_manager") {
        return err(
          createAppError(
            "FORBIDDEN",
            "Only Warehouse Manager / Supervisor may approve Discrepancy Adjustments.",
          ),
        );
      }

      const parsed = discrepancyAdjustmentApproveSchema.safeParse(command.input);
      if (!parsed.success) {
        return err(
          createAppError(
            "VALIDATION_ERROR",
            parsed.error.issues[0]?.message ?? "Invalid approval parameters.",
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

        const adjustment = await ports.adjustments.lockAdjustmentInTx(
          transaction,
          command.warehouseId,
          command.adjustmentId,
        );
        if (!adjustment) {
          return err(createAppError("NOT_FOUND", "Discrepancy Adjustment not found."));
        }
        if (adjustment.status !== "pending_review") {
          return err(
            createAppError(
              "CONFLICT",
              "Discrepancy Adjustment has already been approved or rejected.",
            ),
          );
        }

        const otherSupervisorsCount = await ports.warehouses.countOtherActiveRoleHoldersInTx(
          transaction,
          command.warehouseId,
          command.callerUserId,
          "warehouse_manager",
        );

        const sod = evaluateApprovalSoD({
          isSandbox: warehouse.isSandbox,
          countedByUserId: adjustment.countedByUserId,
          approverUserId: command.callerUserId,
          otherActiveSupervisorOrOwnerCount: otherSupervisorsCount,
          selfApprovalReasonCode: parsed.data.selfApprovalReasonCode ?? null,
          selfApprovalExplanation: parsed.data.selfApprovalExplanation ?? null,
        });
        if (!sod.allowed) {
          if (sod.reason === "segregation_of_duties_violation") {
            return err(
              createAppError(
                "FORBIDDEN",
                "Another active Warehouse Manager / Supervisor or Warehouse Owner must approve this count.",
                { reason: sod.reason },
              ),
            );
          }
          return err(
            createAppError(
              "VALIDATION_ERROR",
              "Sole active supervisor self-approval requires a Reason Code and explanation.",
              { reason: sod.reason },
            ),
          );
        }

        const [lines, findings] = await Promise.all([
          ports.adjustments.listLinesInTx(transaction, command.warehouseId, adjustment.id),
          ports.adjustments.listFindingsInTx(transaction, command.warehouseId, adjustment.id),
        ]);

        for (const finding of findings) {
          if (!finding.linkedSkuId) {
            return err(
              createAppError(
                "CONFLICT",
                "All Unmatched Findings must be linked to an active catalog SKU before approval (or reject for a clean recount).",
              ),
            );
          }
        }

        const lineOverrideMap = new Map(
          parsed.data.lineQuarantineBinOverrides.map((item) => [
            item.lineId,
            item.targetQuarantineBinId,
          ]),
        );
        const findingOverrideMap = new Map(
          parsed.data.findingQuarantineBinOverrides.map((item) => [
            item.findingId,
            item.targetQuarantineBinId,
          ]),
        );

        const batchIds = [
          ...new Set([
            ...lines.map((line) => line.batchId).filter((id): id is string => Boolean(id)),
            ...findings
              .map((finding) => finding.linkedBatchId)
              .filter((id): id is string => Boolean(id)),
          ]),
        ];
        const batchSafetyMap = ports.catalog.inspectBatchSafetyInTx
          ? await ports.catalog.inspectBatchSafetyInTx(transaction, command.warehouseId, batchIds)
          : new Map<
              string,
              { readonly hasBatchHold: boolean; readonly expiryDate: string | null }
            >();

        let defaultQuarantineBinId = parsed.data.defaultQuarantineBinId ?? null;
        if (!defaultQuarantineBinId) {
          const quarantineBins = await ports.queries.listActiveQuarantineBinOptions(
            command.warehouseId,
          );
          defaultQuarantineBinId = quarantineBins[0]?.id ?? null;
        }

        const now = ports.now();
        const settlementResult = await ports.inventory.settleAuditDiscrepancyInTx(transaction, {
          warehouseId: command.warehouseId,
          binId: adjustment.binId,
          actorUserId: command.callerUserId,
          discrepancyAdjustmentId: adjustment.id,
          warehouseLocalDateIso: formatLocalDateIso(now, membership.timezone),
          defaultQuarantineBinId,
          lines: lines.map((line) => {
            const batchSafety = line.batchId ? batchSafetyMap.get(line.batchId) : undefined;
            return {
              skuId: line.skuId,
              batchId: line.batchId,
              qualityStatus: line.qualityStatus as "good" | "defect" | "quarantine",
              expectedQuantity: line.expectedQuantity,
              countedQuantity: line.countedQuantity,
              isBatchOnHold: batchSafety?.hasBatchHold ?? false,
              batchExpiryDateIso: batchSafety?.expiryDate ?? null,
              targetQuarantineBinId: lineOverrideMap.get(line.id) ?? line.targetQuarantineBinId,
            };
          }),
          findings: findings.map((finding) => {
            const batchSafety = finding.linkedBatchId
              ? batchSafetyMap.get(finding.linkedBatchId)
              : undefined;
            return {
              findingKind: finding.findingKind as
                | "defect_in_storage"
                | "quarantine_in_storage"
                | "unknown_batch"
                | "inactive_or_unlisted_sku",
              linkedSkuId: finding.linkedSkuId,
              linkedBatchId: finding.linkedBatchId,
              quantity: finding.quantity,
              isBatchOnHold: batchSafety?.hasBatchHold ?? false,
              batchExpiryDateIso: batchSafety?.expiryDate ?? null,
              targetQuarantineBinId:
                findingOverrideMap.get(finding.id) ?? finding.targetQuarantineBinId,
            };
          }),
        });

        if (!settlementResult.ok) {
          return settlementResult;
        }

        const approved = await ports.adjustments.approvePendingAdjustmentInTx(transaction, {
          warehouseId: command.warehouseId,
          adjustmentId: adjustment.id,
          resolvedByUserId: command.callerUserId,
          defaultQuarantineBinId,
          selfApprovalBadge: sod.selfApprovalBadge,
          selfApprovalReasonCode: parsed.data.selfApprovalReasonCode ?? null,
          selfApprovalExplanation: parsed.data.selfApprovalExplanation ?? null,
          now,
        });
        if (!approved) {
          return err(
            createAppError("CONFLICT", "Discrepancy Adjustment was already resolved concurrently."),
          );
        }

        const links = await ports.campaigns.listActiveCampaignLinksForAdjustmentInTx(
          transaction,
          command.warehouseId,
          adjustment.id,
        );
        for (const link of links) {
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
          binId: adjustment.binId,
          origins: ["cycle_count", "short_pick"],
          releasedByUserId: command.callerUserId,
          releaseReasonCode: "count_audit_verified",
          releaseNote: `Approved adjustment ${adjustment.id}`,
        });

        return ok({
          adjustmentId: adjustment.id,
          ledgerEntryIds: settlementResult.value.ledgerEntryIds,
          selfApprovalBadge: sod.selfApprovalBadge,
        });
      });
    },

    async rejectDiscrepancyAdjustment(command: {
      readonly warehouseId: string;
      readonly callerUserId: string;
      readonly adjustmentId: string;
      readonly input: unknown;
    }): Promise<
      Result<{ readonly adjustmentId: string; readonly nextRecountTaskId: string }, AppError>
    > {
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
            "Only Warehouse Manager / Supervisor may reject Discrepancy Adjustments.",
          ),
        );
      }

      const parsed = discrepancyAdjustmentRejectSchema.safeParse(command.input);
      if (!parsed.success) {
        return err(
          createAppError(
            "VALIDATION_ERROR",
            parsed.error.issues[0]?.message ?? "Invalid rejection reason.",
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
        const adjustment = await ports.adjustments.lockAdjustmentInTx(
          transaction,
          command.warehouseId,
          command.adjustmentId,
        );
        if (!adjustment) {
          return err(createAppError("NOT_FOUND", "Discrepancy Adjustment not found."));
        }
        if (adjustment.status !== "pending_review") {
          return err(
            createAppError(
              "CONFLICT",
              "Discrepancy Adjustment has already been approved or rejected.",
            ),
          );
        }

        const nextTask = await ports.tasks.createBlindRecountTaskInTx(transaction, {
          warehouseId: command.warehouseId,
          binId: adjustment.binId,
          sourceOrigin: "recount_rejection",
          attemptNumber: adjustment.attemptNumber + 1,
          priorAuditorUserId: adjustment.countedByUserId,
          createdByUserId: command.callerUserId,
        });

        const now = ports.now();
        const rejected = await ports.adjustments.rejectPendingAdjustmentInTx(transaction, {
          warehouseId: command.warehouseId,
          adjustmentId: adjustment.id,
          resolvedByUserId: command.callerUserId,
          rejectionReasonCode: parsed.data.rejectionReasonCode,
          rejectionReasonExplanation: parsed.data.rejectionReasonExplanation ?? null,
          nextRecountTaskId: nextTask.id,
          now,
        });
        if (!rejected) {
          return err(
            createAppError("CONFLICT", "Discrepancy Adjustment was already resolved concurrently."),
          );
        }

        await ports.campaigns.advanceAdjustmentLinksToNextRecountInTx(
          transaction,
          command.warehouseId,
          adjustment.id,
          nextTask.id,
          now,
        );

        return ok({
          adjustmentId: adjustment.id,
          nextRecountTaskId: nextTask.id,
        });
      });
    },

    async listBinFreezeHolds(input: {
      readonly warehouseId: string;
      readonly callerUserId: string;
      readonly binId: string;
    }): Promise<Result<readonly BinFreezeHoldDto[], AppError>> {
      const membershipResult = await ports.warehouses.requireActiveMembership(
        input.warehouseId,
        input.callerUserId,
      );
      if (!membershipResult.ok) {
        return membershipResult;
      }

      const holds = await ports.topology.listBinFreezeHolds(
        input.callerUserId,
        input.warehouseId,
        input.binId,
      );
      return ok(holds);
    },

    async layerManualFreezeHold(command: {
      readonly warehouseId: string;
      readonly callerUserId: string;
      readonly binId: string;
      readonly input: unknown;
    }): Promise<Result<{ readonly holdId: string }, AppError>> {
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
            "Only Warehouse Manager / Supervisor may place manual Freeze Holds.",
          ),
        );
      }

      const parsed = manualFreezeHoldCreateSchema.safeParse(command.input);
      if (!parsed.success) {
        return err(
          createAppError(
            "VALIDATION_ERROR",
            parsed.error.issues[0]?.message ?? "Invalid manual freeze hold payload.",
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

      return ports.topology.layerManualFreezeHold({
        warehouseId: command.warehouseId,
        binId: command.binId,
        callerUserId: command.callerUserId,
        reasonCode: parsed.data.reasonCode,
        note: parsed.data.note ?? null,
      });
    },

    async releaseManualFreezeHold(command: {
      readonly warehouseId: string;
      readonly callerUserId: string;
      readonly binId: string;
      readonly holdId?: string;
      readonly input: unknown;
    }): Promise<Result<{ readonly releasedCount: number }, AppError>> {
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
            "Only Warehouse Manager / Supervisor may release Freeze Holds.",
          ),
        );
      }

      const parsed = freezeHoldReleaseSchema.safeParse(command.input);
      if (!parsed.success) {
        return err(
          createAppError(
            "VALIDATION_ERROR",
            parsed.error.issues[0]?.message ?? "Invalid freeze hold release payload.",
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

      return ports.topology.releaseManualFreezeHold({
        warehouseId: command.warehouseId,
        binId: command.binId,
        holdId: command.holdId,
        callerUserId: command.callerUserId,
        mode: parsed.data.mode,
        releaseReasonCode: parsed.data.releaseReasonCode,
        releaseNote: parsed.data.releaseNote ?? null,
      });
    },
  };
}
