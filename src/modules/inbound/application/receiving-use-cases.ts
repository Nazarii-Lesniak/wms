import { type AppError, createAppError, err, ok, type Result } from "@/shared/errors";
import {
  canFinishReceiving,
  canReceiveAgainstAsn,
  canStartReceiving,
  DISCREPANCY_REASON_CODES,
  type DiscrepancyReasonCode,
  evaluateBatchForReceiving,
  evaluateFinishReceiving,
  RECEIPT_EXCEPTION_REASON_CODES,
  type ReceivingQualityStatus,
  validateReasonCodeSelection,
} from "../domain";
import type { InboundAppPorts, InboundAsnRecord, InboundReceiptBatchRecord } from "./ports";

export interface ConfirmReceiptBatchInput {
  readonly warehouseId: string;
  readonly actorUserId: string;
  readonly asnId: string;
  readonly asnLineId: string;
  readonly idempotencyKey: string;
  readonly skuPackagingId?: string | null;
  readonly batchCode?: string | null;
  readonly expiryDate?: string | null;
  readonly qualityStatus: ReceivingQualityStatus;
  readonly targetBinId: string;
  readonly quantity: number;
  readonly reasonCode?: string | null;
  readonly reasonExplanation?: string | null;
}

export interface ConfirmReceiptBatchOutcome {
  readonly deduplicated: boolean;
  readonly receiptBatch: InboundReceiptBatchRecord;
  readonly spawnedTaskId: string | null;
  readonly needsTargetBin: boolean;
}

const RECEIVER_ROLES = new Set(["receiver"]);

async function requireReceiverAndRateLimit(
  ports: InboundAppPorts,
  warehouseId: string,
  actorUserId: string,
): Promise<Result<{ readonly timezone: string }, AppError>> {
  const member = await ports.requireWarehouseMember(actorUserId, warehouseId);
  if (!member.ok) {
    return member;
  }
  if (!RECEIVER_ROLES.has(member.value.activeRole)) {
    return err(createAppError("FORBIDDEN", "Only the Receiver role can operate dock receiving."));
  }
  const rate = await ports.consumeWriteRateLimit(warehouseId, actorUserId);
  if (!rate.allowed) {
    return err(
      createAppError("RATE_LIMITED", "Too many receiving requests. Please retry shortly.", {
        retryAfterSeconds: rate.retryAfterSeconds,
      }),
    );
  }
  return ok({ timezone: member.value.timezone });
}

async function requireReceiverInTx(
  ports: InboundAppPorts,
  warehouseId: string,
  actorUserId: string,
): Promise<Result<void, AppError>> {
  const member = await ports.requireWarehouseMember(actorUserId, warehouseId);
  if (!member.ok) {
    return member;
  }
  if (!RECEIVER_ROLES.has(member.value.activeRole)) {
    return err(createAppError("FORBIDDEN", "Only the Receiver role can operate dock receiving."));
  }
  return ok(undefined);
}

export async function startReceivingAsnUseCase(
  ports: InboundAppPorts,
  input: { readonly warehouseId: string; readonly actorUserId: string; readonly asnId: string },
): Promise<Result<InboundAsnRecord, AppError>> {
  const guard = await requireReceiverAndRateLimit(ports, input.warehouseId, input.actorUserId);
  if (!guard.ok) {
    return guard;
  }

  return ports.runInTransaction(async (transaction) => {
    const warehouse = await ports.lockWarehouseForUpdate(transaction, input.warehouseId);
    if (!warehouse) {
      return err(createAppError("NOT_FOUND", "Warehouse not found."));
    }
    const inTxRole = await requireReceiverInTx(ports, input.warehouseId, input.actorUserId);
    if (!inTxRole.ok) {
      return inTxRole;
    }
    const asn = await ports.asns.findByIdInTxForUpdate(transaction, input.warehouseId, input.asnId);
    if (!asn) {
      return err(createAppError("NOT_FOUND", "ASN not found."));
    }
    if (!canStartReceiving(asn.status)) {
      return err(
        createAppError(
          "CONFLICT",
          `ASN '${asn.asnNumber}' cannot start receiving from '${asn.status}'.`,
        ),
      );
    }
    const updated = await ports.asns.updateAsnStatusInTx(
      transaction,
      input.warehouseId,
      input.asnId,
      {
        status: "in_receiving",
        receivingStartedAt: ports.now(),
      },
    );
    if (!updated) {
      return err(createAppError("NOT_FOUND", "ASN not found."));
    }
    return ok(updated);
  });
}

export async function confirmReceiptBatchUseCase(
  ports: InboundAppPorts,
  input: ConfirmReceiptBatchInput,
): Promise<Result<ConfirmReceiptBatchOutcome, AppError>> {
  const guard = await requireReceiverAndRateLimit(ports, input.warehouseId, input.actorUserId);
  if (!guard.ok) {
    return guard;
  }

  if (!Number.isInteger(input.quantity) || input.quantity <= 0) {
    return err(
      createAppError(
        "VALIDATION_ERROR",
        "Receipt quantity must be a positive integer in Base UoM.",
        {
          field: "quantity",
        },
      ),
    );
  }

  return ports.runInTransaction(async (transaction) => {
    const warehouse = await ports.lockWarehouseForUpdate(transaction, input.warehouseId);
    if (!warehouse) {
      return err(createAppError("NOT_FOUND", "Warehouse not found."));
    }
    const inTxRole = await requireReceiverInTx(ports, input.warehouseId, input.actorUserId);
    if (!inTxRole.ok) {
      return inTxRole;
    }

    const asn = await ports.asns.findByIdInTxForUpdate(transaction, input.warehouseId, input.asnId);
    if (!asn) {
      return err(createAppError("NOT_FOUND", "ASN not found."));
    }

    const existingIdempotent = await ports.receiptBatches.findByIdempotencyKeyInTx(
      transaction,
      input.warehouseId,
      input.idempotencyKey,
    );
    if (existingIdempotent) {
      if (
        existingIdempotent.asnId !== input.asnId ||
        existingIdempotent.asnLineId !== input.asnLineId ||
        existingIdempotent.targetBinId !== input.targetBinId ||
        existingIdempotent.quantity !== input.quantity
      ) {
        return err(
          createAppError(
            "CONFLICT",
            "Idempotency key was already used for a different receipt payload.",
          ),
        );
      }
      const spawned = ports.taskCreation.findSpawnedTaskByReceiptBatchInTx
        ? await ports.taskCreation.findSpawnedTaskByReceiptBatchInTx(
            transaction,
            input.warehouseId,
            existingIdempotent.id,
          )
        : null;
      return ok({
        deduplicated: true,
        receiptBatch: existingIdempotent,
        spawnedTaskId: spawned?.taskId ?? null,
        needsTargetBin: spawned?.needsTargetBin ?? false,
      });
    }

    if (!canReceiveAgainstAsn(asn.status)) {
      return err(
        createAppError(
          "CONFLICT",
          `ASN '${asn.asnNumber}' is '${asn.status}' and cannot accept receipt scans.`,
        ),
      );
    }

    const lines = await ports.asns.listLinesByAsnInTx(transaction, input.warehouseId, input.asnId);
    const line = lines.find((item) => item.id === input.asnLineId);
    if (!line) {
      return err(createAppError("NOT_FOUND", "ASN line not found on this ASN."));
    }

    const sku = await ports.catalog.findSkuInTx(transaction, input.warehouseId, line.skuId);
    if (!sku?.isActive) {
      return err(createAppError("CONFLICT", "SKU is inactive or missing."));
    }

    if (input.skuPackagingId) {
      const packaging = await ports.catalog.findPackagingInTx(
        transaction,
        input.warehouseId,
        input.skuPackagingId,
      );
      if (!packaging?.isActive || packaging.skuId !== sku.id) {
        return err(
          createAppError(
            "VALIDATION_ERROR",
            "Selected packaging tier is inactive or does not belong to this SKU.",
            { field: "skuPackagingId" },
          ),
        );
      }
    }

    const existingBatch = input.batchCode?.trim()
      ? await ports.catalog.findBatchByCodeInTx(
          transaction,
          input.warehouseId,
          sku.id,
          input.batchCode.trim(),
        )
      : null;

    const batchEval = evaluateBatchForReceiving({
      isBatchTracked: sku.trackBatches,
      isExpiryTracked: sku.requiresExpiry,
      batchCode: input.batchCode ?? null,
      expiryDate: input.expiryDate ?? null,
      requestedQualityStatus: input.qualityStatus,
      warehouseTimezone: warehouse.timezone,
      now: ports.now(),
      existingBatch: existingBatch
        ? { expiryDate: existingBatch.expiryDate, isHeld: existingBatch.isHeld }
        : null,
    });
    if (!batchEval.ok) {
      return batchEval;
    }

    const effectiveQuality = batchEval.value.effectiveQualityStatus;
    let validatedReasonCode: InboundReceiptBatchRecord["reasonCode"] = null;
    let validatedReasonExplanation: string | null = null;

    if (effectiveQuality !== "good") {
      const defaultAutoReason =
        batchEval.value.autoQuarantinedReason === "expired_batch"
          ? "expired_on_arrival"
          : batchEval.value.autoQuarantinedReason === "batch_hold"
            ? "batch_hold_on_arrival"
            : null;
      const reasonResult = validateReasonCodeSelection({
        allowedCodes: RECEIPT_EXCEPTION_REASON_CODES,
        reasonCode: input.reasonCode ?? defaultAutoReason,
        reasonExplanation: input.reasonExplanation,
      });
      if (!reasonResult.ok) {
        return reasonResult;
      }
      validatedReasonCode = reasonResult.value.reasonCode;
      validatedReasonExplanation = reasonResult.value.reasonExplanation;
    }

    const targetBin = await ports.topology.findBinByIdInTx(
      transaction,
      input.warehouseId,
      input.targetBinId,
    );
    if (!targetBin) {
      return err(createAppError("NOT_FOUND", "Target bin not found."));
    }
    if (!targetBin.isActive) {
      return err(createAppError("CONFLICT", `Bin '${targetBin.canonicalAddress}' is inactive.`));
    }
    if (targetBin.isFrozen) {
      return err(
        createAppError(
          "LOCATION_FROZEN",
          `Bin '${targetBin.canonicalAddress}' is under Soft Freeze.`,
        ),
      );
    }
    const expectedZone = effectiveQuality === "good" ? "receiving" : "quarantine";
    if (targetBin.zoneType !== expectedZone) {
      return err(
        createAppError(
          "CONFLICT",
          `Quality status '${effectiveQuality}' requires a '${expectedZone}' zone bin (got '${targetBin.zoneType}').`,
        ),
      );
    }

    let resolvedBatchId: string | null = existingBatch?.id ?? null;
    if (!resolvedBatchId && batchEval.value.normalizedBatchCode) {
      const createdBatch = await ports.catalog.ensureOrCreateBatchInTx(transaction, {
        warehouseId: input.warehouseId,
        skuId: sku.id,
        batchNumber: batchEval.value.normalizedBatchCode,
        expiryDate: batchEval.value.normalizedExpiryDate,
      });
      if (!createdBatch.ok) {
        return createdBatch;
      }
      resolvedBatchId = createdBatch.value.id;
    }

    const postedReceipt = await ports.inventory.postReceiptInTx(transaction, {
      warehouseId: input.warehouseId,
      actorUserId: input.actorUserId,
      skuId: sku.id,
      batchId: resolvedBatchId,
      qualityStatus: effectiveQuality,
      quantity: input.quantity,
      toBinId: targetBin.id,
      operationReference: `asn:${asn.asnNumber}:receipt:${input.idempotencyKey}`,
    });
    if (!postedReceipt.ok) {
      return postedReceipt;
    }

    const receiptBatch = await ports.receiptBatches.insertReceiptBatchInTx(transaction, {
      id: ports.generateId(),
      warehouseId: input.warehouseId,
      asnId: asn.id,
      asnLineId: line.id,
      idempotencyKey: input.idempotencyKey,
      skuId: sku.id,
      skuPackagingId: input.skuPackagingId ?? null,
      batchId: resolvedBatchId,
      qualityStatus: effectiveQuality,
      autoQuarantinedReason: batchEval.value.autoQuarantinedReason,
      targetBinId: targetBin.id,
      quantity: input.quantity,
      reasonCode: validatedReasonCode,
      reasonExplanation: validatedReasonExplanation,
      receivedByUserId: input.actorUserId,
    });

    let spawnedTaskId: string | null = null;
    let needsTargetBin = false;
    if (effectiveQuality === "good") {
      const taskResult = await ports.taskCreation.createPutawayTaskInTx(transaction, {
        warehouseId: input.warehouseId,
        actorUserId: input.actorUserId,
        sourceOrigin: "inbound_receipt",
        sourceReceiptBatchId: receiptBatch.id,
        sourceDispositionId: null,
        sourceBinId: targetBin.id,
        skuId: sku.id,
        batchId: resolvedBatchId,
        quantity: input.quantity,
      });
      spawnedTaskId = taskResult.taskId;
      needsTargetBin = taskResult.needsTargetBin;
    }

    return ok({
      deduplicated: false,
      receiptBatch,
      spawnedTaskId,
      needsTargetBin,
    });
  });
}

export async function finishReceivingAsnUseCase(
  ports: InboundAppPorts,
  input: {
    readonly warehouseId: string;
    readonly actorUserId: string;
    readonly asnId: string;
    readonly discrepancyReasonCode?: string | null;
    readonly discrepancyReasonExplanation?: string | null;
  },
): Promise<Result<InboundAsnRecord, AppError>> {
  const guard = await requireReceiverAndRateLimit(ports, input.warehouseId, input.actorUserId);
  if (!guard.ok) {
    return guard;
  }

  return ports.runInTransaction(async (transaction) => {
    const warehouse = await ports.lockWarehouseForUpdate(transaction, input.warehouseId);
    if (!warehouse) {
      return err(createAppError("NOT_FOUND", "Warehouse not found."));
    }
    const inTxRole = await requireReceiverInTx(ports, input.warehouseId, input.actorUserId);
    if (!inTxRole.ok) {
      return inTxRole;
    }
    const asn = await ports.asns.findByIdInTxForUpdate(transaction, input.warehouseId, input.asnId);
    if (!asn) {
      return err(createAppError("NOT_FOUND", "ASN not found."));
    }
    if (!canFinishReceiving(asn.status)) {
      return err(
        createAppError(
          "CONFLICT",
          `ASN '${asn.asnNumber}' cannot finish receiving from '${asn.status}'.`,
        ),
      );
    }

    const lines = await ports.asns.listLinesByAsnInTx(transaction, input.warehouseId, asn.id);
    const receipts = await ports.receiptBatches.listByAsnInTx(
      transaction,
      input.warehouseId,
      asn.id,
    );

    const evaluation = evaluateFinishReceiving({
      lines: lines.map((line) => {
        let goodQuantity = 0;
        let defectQuantity = 0;
        let quarantineQuantity = 0;
        for (const batch of receipts) {
          if (batch.asnLineId !== line.id) {
            continue;
          }
          if (batch.qualityStatus === "good") {
            goodQuantity += batch.quantity;
          } else if (batch.qualityStatus === "defect") {
            defectQuantity += batch.quantity;
          } else {
            quarantineQuantity += batch.quantity;
          }
        }
        return {
          expectedQuantity: line.expectedQuantity,
          goodQuantity,
          defectQuantity,
          quarantineQuantity,
        };
      }),
    });

    if (evaluation.nextStatus === "discrepancy") {
      let discrepancyReasonCode: DiscrepancyReasonCode | null = null;
      let discrepancyReasonExplanation: string | null = null;

      if (evaluation.requiresDiscrepancyReason || input.discrepancyReasonCode) {
        const reasonResult = validateReasonCodeSelection({
          allowedCodes: DISCREPANCY_REASON_CODES,
          reasonCode: input.discrepancyReasonCode,
          reasonExplanation: input.discrepancyReasonExplanation,
          field: "discrepancyReasonCode",
        });
        if (!reasonResult.ok) {
          return reasonResult;
        }
        discrepancyReasonCode = reasonResult.value.reasonCode;
        discrepancyReasonExplanation = reasonResult.value.reasonExplanation;
      }

      const updated = await ports.asns.updateAsnStatusInTx(transaction, input.warehouseId, asn.id, {
        status: "discrepancy",
        discrepancyReasonCode,
        discrepancyReasonExplanation,
        receivingFinishedAt: ports.now(),
      });
      if (!updated) {
        return err(createAppError("NOT_FOUND", "ASN not found."));
      }
      return ok(updated);
    }

    const now = ports.now();
    const updated = await ports.asns.updateAsnStatusInTx(transaction, input.warehouseId, asn.id, {
      status: "closed",
      receivingFinishedAt: now,
      closedByUserId: input.actorUserId,
      closedAt: now,
    });
    if (!updated) {
      return err(createAppError("NOT_FOUND", "ASN not found."));
    }
    return ok(updated);
  });
}
