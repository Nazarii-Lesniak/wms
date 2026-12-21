import { type AppError, createAppError, err, ok, type Result } from "@/shared/errors";
import {
  CLOSURE_REASON_CODES,
  canCloseDiscrepancy,
  QUARANTINE_DISPOSITION_ACTIONS,
  QUARANTINE_DISPOSITION_REASON_CODES,
  type QuarantineDispositionAction,
  validateReasonCodeSelection,
} from "../domain";
import type {
  InboundAppPorts,
  InboundAsnRecord,
  InboundQuarantineDispositionRecord,
} from "./ports";

const SUPERVISOR_ROLES = new Set(["warehouse_manager"]);

async function requireSupervisorInTx(
  ports: InboundAppPorts,
  warehouseId: string,
  actorUserId: string,
): Promise<Result<void, AppError>> {
  const member = await ports.requireWarehouseMember(actorUserId, warehouseId);
  if (!member.ok) {
    return member;
  }
  if (!SUPERVISOR_ROLES.has(member.value.activeRole)) {
    return err(
      createAppError(
        "FORBIDDEN",
        "Only Manager / Supervisor (warehouse_manager) can execute this action.",
      ),
    );
  }
  return ok(undefined);
}

async function requireSupervisorAndRateLimit(
  ports: InboundAppPorts,
  warehouseId: string,
  actorUserId: string,
): Promise<Result<void, AppError>> {
  const member = await ports.requireWarehouseMember(actorUserId, warehouseId);
  if (!member.ok) {
    return member;
  }
  if (!SUPERVISOR_ROLES.has(member.value.activeRole)) {
    return err(
      createAppError("FORBIDDEN", "Only Warehouse Manager / Supervisor can execute this action."),
    );
  }
  const rate = await ports.consumeWriteRateLimit(warehouseId, actorUserId);
  if (!rate.allowed) {
    return err(
      createAppError("RATE_LIMITED", "Too many supervisor requests. Please retry shortly.", {
        retryAfterSeconds: rate.retryAfterSeconds,
      }),
    );
  }
  return ok(undefined);
}

export async function reopenDiscrepancyAsnUseCase(
  ports: InboundAppPorts,
  input: { readonly warehouseId: string; readonly actorUserId: string; readonly asnId: string },
): Promise<Result<InboundAsnRecord, AppError>> {
  const guard = await requireSupervisorAndRateLimit(ports, input.warehouseId, input.actorUserId);
  if (!guard.ok) {
    return guard;
  }

  return ports.runInTransaction(async (transaction) => {
    const warehouse = await ports.lockWarehouseForUpdate(transaction, input.warehouseId);
    if (!warehouse) {
      return err(createAppError("NOT_FOUND", "Warehouse not found."));
    }
    const inTxRole = await requireSupervisorInTx(ports, input.warehouseId, input.actorUserId);
    if (!inTxRole.ok) {
      return inTxRole;
    }
    const asn = await ports.asns.findByIdInTxForUpdate(transaction, input.warehouseId, input.asnId);
    if (!asn) {
      return err(createAppError("NOT_FOUND", "ASN not found."));
    }
    if (asn.status !== "discrepancy") {
      return err(
        createAppError(
          "CONFLICT",
          `Only a 'discrepancy' ASN can be reopened (current: '${asn.status}').`,
        ),
      );
    }

    const updated = await ports.asns.updateAsnStatusInTx(transaction, input.warehouseId, asn.id, {
      status: "in_receiving",
      discrepancyReasonCode: null,
      discrepancyReasonExplanation: null,
    });
    if (!updated) {
      return err(createAppError("NOT_FOUND", "ASN not found."));
    }
    return ok(updated);
  });
}

export async function closeDiscrepancyAsnUseCase(
  ports: InboundAppPorts,
  input: {
    readonly warehouseId: string;
    readonly actorUserId: string;
    readonly asnId: string;
    readonly closureReasonCode: string;
    readonly closureReasonExplanation?: string | null;
  },
): Promise<Result<InboundAsnRecord, AppError>> {
  const guard = await requireSupervisorAndRateLimit(ports, input.warehouseId, input.actorUserId);
  if (!guard.ok) {
    return guard;
  }

  const reasonResult = validateReasonCodeSelection({
    allowedCodes: CLOSURE_REASON_CODES,
    reasonCode: input.closureReasonCode,
    reasonExplanation: input.closureReasonExplanation,
    field: "closureReasonCode",
  });
  if (!reasonResult.ok) {
    return reasonResult;
  }

  return ports.runInTransaction(async (transaction) => {
    const warehouse = await ports.lockWarehouseForUpdate(transaction, input.warehouseId);
    if (!warehouse) {
      return err(createAppError("NOT_FOUND", "Warehouse not found."));
    }
    const inTxRole = await requireSupervisorInTx(ports, input.warehouseId, input.actorUserId);
    if (!inTxRole.ok) {
      return inTxRole;
    }
    const asn = await ports.asns.findByIdInTxForUpdate(transaction, input.warehouseId, input.asnId);
    if (!asn) {
      return err(createAppError("NOT_FOUND", "ASN not found."));
    }
    if (!canCloseDiscrepancy(asn.status)) {
      return err(
        createAppError(
          "CONFLICT",
          `Only a 'discrepancy' ASN can be closed (current: '${asn.status}').`,
        ),
      );
    }

    const updated = await ports.asns.updateAsnStatusInTx(transaction, input.warehouseId, asn.id, {
      status: "closed",
      closureReasonCode: reasonResult.value.reasonCode,
      closureReasonExplanation: reasonResult.value.reasonExplanation,
      closedByUserId: input.actorUserId,
      closedAt: ports.now(),
    });
    if (!updated) {
      return err(createAppError("NOT_FOUND", "ASN not found."));
    }
    return ok(updated);
  });
}

export async function createQuarantineDispositionUseCase(
  ports: InboundAppPorts,
  input: {
    readonly warehouseId: string;
    readonly actorUserId: string;
    readonly quarantineBinId: string;
    readonly skuId: string;
    readonly batchId: string | null;
    readonly sourceQualityStatus: "defect" | "quarantine";
    readonly action: string;
    readonly quantity: number;
    readonly reasonCode: string;
    readonly reasonExplanation?: string | null;
  },
): Promise<
  Result<
    {
      readonly disposition: InboundQuarantineDispositionRecord;
      readonly spawnedTaskId: string | null;
      readonly spawnedTargetBinId: string | null;
      readonly needsTargetBin: boolean;
    },
    AppError
  >
> {
  const guard = await requireSupervisorAndRateLimit(ports, input.warehouseId, input.actorUserId);
  if (!guard.ok) {
    return guard;
  }

  if (!QUARANTINE_DISPOSITION_ACTIONS.includes(input.action as QuarantineDispositionAction)) {
    return err(
      createAppError("VALIDATION_ERROR", "Invalid quarantine disposition action.", {
        field: "action",
      }),
    );
  }
  const action = input.action as QuarantineDispositionAction;

  if (!Number.isInteger(input.quantity) || input.quantity <= 0) {
    return err(
      createAppError("VALIDATION_ERROR", "Disposition quantity must be a positive integer.", {
        field: "quantity",
      }),
    );
  }

  const reasonResult = validateReasonCodeSelection({
    allowedCodes: QUARANTINE_DISPOSITION_REASON_CODES,
    reasonCode: input.reasonCode,
    reasonExplanation: input.reasonExplanation,
  });
  if (!reasonResult.ok) {
    return reasonResult;
  }

  return ports.runInTransaction(async (transaction) => {
    const warehouse = await ports.lockWarehouseForUpdate(transaction, input.warehouseId);
    if (!warehouse) {
      return err(createAppError("NOT_FOUND", "Warehouse not found."));
    }
    const inTxRole = await requireSupervisorInTx(ports, input.warehouseId, input.actorUserId);
    if (!inTxRole.ok) {
      return inTxRole;
    }

    const dispositionId = ports.generateId();
    const operationReference = `quarantine-disposition:${dispositionId}`;

    if (action === "release_to_good") {
      const convertResult = await ports.inventory.convertQualityStatusInTx(transaction, {
        warehouseId: input.warehouseId,
        actorUserId: input.actorUserId,
        binId: input.quarantineBinId,
        skuId: input.skuId,
        batchId: input.batchId,
        sourceQualityStatus: input.sourceQualityStatus,
        quantity: input.quantity,
        reasonCode:
          reasonResult.value.reasonCode === "other" ? "other" : "quarantine_release_to_good",
        reasonExplanation:
          reasonResult.value.reasonCode === "other"
            ? reasonResult.value.reasonExplanation
            : (reasonResult.value.reasonExplanation ?? reasonResult.value.reasonCode),
        operationReference,
      });
      if (!convertResult.ok) {
        return convertResult;
      }
    } else if (action === "return_to_supplier") {
      const returnResult = await ports.inventory.returnToSupplierInTx(transaction, {
        warehouseId: input.warehouseId,
        actorUserId: input.actorUserId,
        binId: input.quarantineBinId,
        skuId: input.skuId,
        batchId: input.batchId,
        sourceQualityStatus: input.sourceQualityStatus,
        quantity: input.quantity,
        reasonCode:
          reasonResult.value.reasonCode === "other" ? "other" : "quarantine_return_to_supplier",
        reasonExplanation:
          reasonResult.value.reasonCode === "other"
            ? reasonResult.value.reasonExplanation
            : (reasonResult.value.reasonExplanation ?? reasonResult.value.reasonCode),
        operationReference,
      });
      if (!returnResult.ok) {
        return returnResult;
      }
    } else {
      const scrapResult = await ports.inventory.writeOffToLostAndFoundInTx(transaction, {
        warehouseId: input.warehouseId,
        actorUserId: input.actorUserId,
        binId: input.quarantineBinId,
        skuId: input.skuId,
        batchId: input.batchId,
        sourceQualityStatus: input.sourceQualityStatus,
        quantity: input.quantity,
        reasonCode: reasonResult.value.reasonCode === "other" ? "other" : "quarantine_scrap",
        reasonExplanation:
          reasonResult.value.reasonCode === "other"
            ? reasonResult.value.reasonExplanation
            : (reasonResult.value.reasonExplanation ?? reasonResult.value.reasonCode),
        operationReference,
      });
      if (!scrapResult.ok) {
        return scrapResult;
      }
    }

    const disposition = await ports.quarantineDispositions.insertDispositionInTx(transaction, {
      id: dispositionId,
      warehouseId: input.warehouseId,
      quarantineBinId: input.quarantineBinId,
      skuId: input.skuId,
      batchId: input.batchId,
      sourceQualityStatus: input.sourceQualityStatus,
      action,
      quantity: input.quantity,
      reasonCode: reasonResult.value.reasonCode,
      reasonExplanation: reasonResult.value.reasonExplanation,
      actorUserId: input.actorUserId,
    });

    let spawnedTaskId: string | null = null;
    let spawnedTargetBinId: string | null = null;
    let needsTargetBin = false;
    if (action === "release_to_good") {
      const taskResult = await ports.taskCreation.createPutawayTaskInTx(transaction, {
        warehouseId: input.warehouseId,
        actorUserId: input.actorUserId,
        sourceOrigin: "quarantine_release",
        sourceReceiptBatchId: null,
        sourceDispositionId: disposition.id,
        sourceBinId: input.quarantineBinId,
        skuId: input.skuId,
        batchId: input.batchId,
        quantity: input.quantity,
      });
      spawnedTaskId = taskResult.taskId;
      spawnedTargetBinId = taskResult.targetBinId ?? null;
      needsTargetBin = taskResult.needsTargetBin;
    }

    return ok({
      disposition,
      spawnedTaskId,
      spawnedTargetBinId,
      needsTargetBin,
    });
  });
}
