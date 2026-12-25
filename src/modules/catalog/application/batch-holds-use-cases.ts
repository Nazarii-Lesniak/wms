import { type AppError, createAppError, err, ok, type Result } from "@/shared/errors";
import {
  type BatchHoldReasonCode,
  CATALOG_ERROR_REASONS,
  canManageBatchHold,
  createCatalogConflictError,
  createCatalogNotFoundError,
  validateBatchHoldReasonCode,
  validateBatchHoldReasonNote,
} from "../domain";
import type { BatchDto, BatchHoldEventDto, CatalogAppPorts } from "./ports";

export interface BatchHoldTransitionResult {
  readonly batch: BatchDto;
  readonly event: BatchHoldEventDto;
  readonly affectedActiveAllocationsCount: number;
  readonly openPickingTasksCount: number;
}

export function createBatchHoldUseCases(ports: CatalogAppPorts) {
  async function requireSupervisor(
    userId: string,
    warehouseId: string,
  ): Promise<Result<void, AppError>> {
    const memberResult = await ports.requireWarehouseMember(userId, warehouseId);
    if (!memberResult.ok) {
      return memberResult;
    }
    if (!canManageBatchHold(memberResult.value.activeRole)) {
      return err(
        createAppError(
          "FORBIDDEN",
          "Warehouse Manager / Supervisor role is required for Batch Hold actions.",
          { reason: CATALOG_ERROR_REASONS.SUPERVISOR_REQUIRED },
        ),
      );
    }
    return ok(undefined);
  }

  async function transitionHoldState(
    userId: string,
    warehouseId: string,
    batchId: string,
    action: "hold" | "release",
    input: { readonly reasonCode: string; readonly note?: string | null },
  ): Promise<Result<BatchHoldTransitionResult, AppError>> {
    const authResult = await requireSupervisor(userId, warehouseId);
    if (!authResult.ok) {
      return authResult;
    }

    const reasonResult = validateBatchHoldReasonCode(action, input.reasonCode);
    if (!reasonResult.ok) {
      return reasonResult;
    }
    const noteResult = validateBatchHoldReasonNote(reasonResult.value, input.note);
    if (!noteResult.ok) {
      return noteResult;
    }

    return ports.runInTransaction(async (transaction) => {
      await ports.lockWarehouseForUpdate(transaction, warehouseId);
      const existing = await ports.batches.findByIdInTxForUpdate(transaction, warehouseId, batchId);
      if (!existing) {
        return err(createCatalogNotFoundError("Batch"));
      }

      if (action === "hold" && existing.isHeld) {
        return err(
          createCatalogConflictError(
            CATALOG_ERROR_REASONS.BATCH_ALREADY_HELD,
            "This Batch is already on hold.",
          ),
        );
      }

      if (action === "release" && !existing.isHeld) {
        return err(
          createCatalogConflictError(
            CATALOG_ERROR_REASONS.BATCH_NOT_HELD,
            "This Batch is not currently held.",
          ),
        );
      }

      const nextHoldReason = action === "hold" ? (reasonResult.value as BatchHoldReasonCode) : null;
      const updated = await ports.batches.updateHoldState(transaction, warehouseId, batchId, {
        isHeld: action === "hold",
        currentHoldReasonCode: nextHoldReason,
      });
      if (!updated) {
        return err(createCatalogNotFoundError("Batch"));
      }

      const [event, usage] = await Promise.all([
        ports.batchHoldEvents.insertEvent(transaction, {
          id: ports.generateId(),
          warehouseId,
          batchId,
          actorUserId: userId,
          action,
          reasonCode: reasonResult.value,
          note: noteResult.value,
        }),
        ports.usageProvider.inspectBatchUsage(transaction, warehouseId, batchId),
      ]);

      return ok({
        batch: updated,
        event,
        affectedActiveAllocationsCount: usage.activeAllocationsCount,
        openPickingTasksCount: usage.openPickingTasksCount,
      });
    });
  }

  return {
    placeBatchHold(
      userId: string,
      warehouseId: string,
      batchId: string,
      input: { readonly reasonCode: string; readonly note?: string | null },
    ) {
      return transitionHoldState(userId, warehouseId, batchId, "hold", input);
    },

    releaseBatchHold(
      userId: string,
      warehouseId: string,
      batchId: string,
      input: { readonly reasonCode: string; readonly note?: string | null },
    ) {
      return transitionHoldState(userId, warehouseId, batchId, "release", input);
    },
  };
}
