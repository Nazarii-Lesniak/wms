import { type AppError, err, ok, type Result } from "@/shared/errors";
import {
  createInventoryConflictError,
  createInventoryNotFoundError,
  INVENTORY_ERROR_REASONS,
  type PutawayCandidateBin,
  type QualityStatus,
  suggestPutawayBin,
  validatePositiveIntegerQuantity,
  validationFieldError,
} from "../domain";
import { requireRoleOnly, validateActiveSkuAndBatchInTx } from "./guards";
import type { ExpectedCommitmentRecord, InventoryAppPorts } from "./ports";

export interface SuggestAndCommitPutawayInTxInput {
  readonly transaction: unknown;
  readonly warehouseId: string;
  readonly actorUserId: string;
  readonly skuId: string;
  readonly batchId: string | null;
  readonly qualityStatus: QualityStatus;
  readonly quantity: number;
  readonly commitExpected: boolean;
  readonly sourceReference?: string | null;
}

export interface SuggestAndCommitPutawayInput {
  readonly warehouseId: string;
  readonly actorUserId: string;
  readonly skuId: string;
  readonly batchId: string | null;
  readonly qualityStatus: QualityStatus;
  readonly quantity: number;
  readonly commitExpected: boolean;
  readonly sourceReference?: string | null;
}

export interface PutawaySuggestionOutcome {
  readonly targetBinId: string;
  readonly tierMatched: 1 | 2 | 3 | 4;
  readonly putawayRuleId: string | null;
  readonly expectedCommitmentId: string | null;
}

export interface ReleaseExpectedCommitmentInTxInput {
  readonly transaction: unknown;
  readonly warehouseId: string;
  readonly commitmentId: string;
}

export interface ReleaseExpectedCommitmentInput {
  readonly warehouseId: string;
  readonly actorUserId: string;
  readonly commitmentId: string;
}

export interface RedirectExpectedOnSoftFreezeInTxInput {
  readonly transaction: unknown;
  readonly warehouseId: string;
  readonly frozenBinId: string;
  readonly actorUserId: string;
}

export interface SoftFreezeRedirectOutcome {
  readonly redirectedCount: number;
  readonly unplacedCount: number;
  readonly commitments: readonly ExpectedCommitmentRecord[];
}

export async function suggestAndCommitPutawayInTx(
  ports: InventoryAppPorts,
  input: SuggestAndCommitPutawayInTxInput,
): Promise<Result<PutawaySuggestionOutcome, AppError>> {
  const qtyResult = validatePositiveIntegerQuantity(input.quantity, "quantity");
  if (!qtyResult.ok) {
    return qtyResult;
  }

  const trimmedSourceRef = input.sourceReference?.trim() ?? "";
  if (input.commitExpected && trimmedSourceRef.length === 0) {
    return validationFieldError(
      "sourceReference",
      "sourceReference is required when committing expected putaway stock.",
    );
  }
  if (trimmedSourceRef.length > 120) {
    return validationFieldError(
      "sourceReference",
      "sourceReference must be 120 characters or fewer.",
    );
  }

  const skuBatchResult = await validateActiveSkuAndBatchInTx({
    ports,
    transaction: input.transaction,
    warehouseId: input.warehouseId,
    skuId: input.skuId,
    batchId: input.batchId,
  });
  if (!skuBatchResult.ok) {
    return skuBatchResult;
  }
  const { sku, batch } = skuBatchResult.value;

  const [rules, bins] = await Promise.all([
    ports.putawayRules.listActiveForCascadeInTx(input.transaction, input.warehouseId),
    ports.stockQuants.listPutawayCandidateBinsInTx(input.transaction, input.warehouseId),
  ]);

  const match = suggestPutawayBin({
    sku,
    batchId: input.batchId,
    isBatchHeld: Boolean(batch?.isHeld),
    qualityStatus: input.qualityStatus,
    incomingQuantity: input.quantity,
    bins,
    rules,
  });
  if (!match) {
    return err(
      createInventoryConflictError(
        INVENTORY_ERROR_REASONS.NO_ELIGIBLE_PUTAWAY_BIN,
        "No eligible active, unfrozen bin with sufficient capacity could be found.",
      ),
    );
  }

  let expectedCommitmentId: string | null = null;
  if (input.commitExpected) {
    const lockedQuants = await ports.stockQuants.ensureAndLockQuantsInTx(
      input.transaction,
      input.warehouseId,
      [
        {
          locationId: match.targetBinId,
          locationType: "bin",
          skuId: sku.id,
          batchId: input.batchId,
          qualityStatus: input.qualityStatus,
        },
      ],
    );
    const quant = lockedQuants[0];
    if (!quant) {
      return err(createInventoryNotFoundError("Stock quant"));
    }

    await ports.stockQuants.updateQuantBalancesInTx(
      input.transaction,
      input.warehouseId,
      quant.id,
      {
        quantityOnHand: quant.quantityOnHand,
        quantityAllocated: quant.quantityAllocated,
        quantityExpected: quant.quantityExpected + input.quantity,
        earliestReceiptAt: quant.earliestReceiptAt,
      },
    );

    const commitment = await ports.expectedCommitments.insertCommitmentInTx(input.transaction, {
      id: ports.generateId(),
      warehouseId: input.warehouseId,
      binId: match.targetBinId,
      skuId: sku.id,
      batchId: input.batchId,
      qualityStatus: input.qualityStatus,
      quantity: input.quantity,
      putawayRuleId: match.putawayRuleId,
      sourceReference: trimmedSourceRef,
      createdByUserId: input.actorUserId,
    });
    expectedCommitmentId = commitment.id;
  }

  return ok({
    targetBinId: match.targetBinId,
    tierMatched: match.tierMatched,
    putawayRuleId: match.putawayRuleId,
    expectedCommitmentId,
  });
}

export async function suggestAndCommitPutawayUseCase(
  ports: InventoryAppPorts,
  input: SuggestAndCommitPutawayInput,
): Promise<Result<PutawaySuggestionOutcome, AppError>> {
  const guard = await requireRoleOnly({
    ports,
    warehouseId: input.warehouseId,
    actorUserId: input.actorUserId,
    allowedRoles: ["receiver", "picker", "wms_operator"],
    roleErrorMessage:
      "Only Receiver, Picker / Storekeeper, or WMS Operator / Dispatcher can run putaway suggestions.",
  });
  if (!guard.ok) {
    return guard;
  }

  return ports.runInTransaction((transaction) =>
    suggestAndCommitPutawayInTx(ports, {
      transaction,
      warehouseId: input.warehouseId,
      actorUserId: input.actorUserId,
      skuId: input.skuId,
      batchId: input.batchId,
      qualityStatus: input.qualityStatus,
      quantity: input.quantity,
      commitExpected: input.commitExpected,
      sourceReference: input.sourceReference,
    }),
  );
}

export async function releaseExpectedCommitmentInTx(
  ports: InventoryAppPorts,
  input: ReleaseExpectedCommitmentInTxInput,
): Promise<Result<ExpectedCommitmentRecord, AppError>> {
  const commitment = await ports.expectedCommitments.findByIdInTxForUpdate(
    input.transaction,
    input.warehouseId,
    input.commitmentId,
  );
  if (!commitment) {
    return err(createInventoryNotFoundError("Expected commitment"));
  }
  if (commitment.status !== "active") {
    return err(
      createInventoryConflictError(
        INVENTORY_ERROR_REASONS.EXPECTED_COMMITMENT_NOT_ACTIVE,
        `Expected commitment ${commitment.id} is already ${commitment.status}.`,
      ),
    );
  }

  const lockedQuants = await ports.stockQuants.ensureAndLockQuantsInTx(
    input.transaction,
    input.warehouseId,
    [
      {
        locationId: commitment.binId,
        locationType: "bin",
        skuId: commitment.skuId,
        batchId: commitment.batchId,
        qualityStatus: commitment.qualityStatus,
      },
    ],
  );
  const quant = lockedQuants[0];
  if (quant) {
    await ports.stockQuants.updateQuantBalancesInTx(
      input.transaction,
      input.warehouseId,
      quant.id,
      {
        quantityOnHand: quant.quantityOnHand,
        quantityAllocated: quant.quantityAllocated,
        quantityExpected: Math.max(0, quant.quantityExpected - commitment.quantity),
        earliestReceiptAt: quant.earliestReceiptAt,
      },
    );
  }

  const updated = await ports.expectedCommitments.updateCommitmentStatusInTx(
    input.transaction,
    input.warehouseId,
    commitment.id,
    "released",
    false,
  );
  if (!updated) {
    return err(createInventoryNotFoundError("Expected commitment"));
  }
  return ok(updated);
}

export async function releaseExpectedCommitmentUseCase(
  ports: InventoryAppPorts,
  input: ReleaseExpectedCommitmentInput,
): Promise<Result<ExpectedCommitmentRecord, AppError>> {
  const guard = await requireRoleOnly({
    ports,
    warehouseId: input.warehouseId,
    actorUserId: input.actorUserId,
    allowedRoles: ["receiver", "picker", "wms_operator"],
    roleErrorMessage:
      "Only Receiver, Picker / Storekeeper, or WMS Operator / Dispatcher can release expected commitments.",
  });
  if (!guard.ok) {
    return guard;
  }

  return ports.runInTransaction((transaction) =>
    releaseExpectedCommitmentInTx(ports, {
      transaction,
      warehouseId: input.warehouseId,
      commitmentId: input.commitmentId,
    }),
  );
}

export async function redirectExpectedOnSoftFreezeInTx(
  ports: InventoryAppPorts,
  input: RedirectExpectedOnSoftFreezeInTxInput,
): Promise<Result<SoftFreezeRedirectOutcome, AppError>> {
  const activeCommitments = await ports.expectedCommitments.listActiveByBinInTxForUpdate(
    input.transaction,
    input.warehouseId,
    input.frozenBinId,
  );
  if (activeCommitments.length === 0) {
    return ok({ redirectedCount: 0, unplacedCount: 0, commitments: [] });
  }

  const [rules, rawBins] = await Promise.all([
    ports.putawayRules.listActiveForCascadeInTx(input.transaction, input.warehouseId),
    ports.stockQuants.listPutawayCandidateBinsInTx(input.transaction, input.warehouseId),
  ]);

  // Clone bin candidate occupancy so multiple redirected commitments account for cumulative load.
  const mutableBins: Array<
    Omit<PutawayCandidateBin, "existingWeightKg" | "existingSkuIds" | "existingBatchIds"> & {
      existingWeightKg: number;
      existingSkuIds: string[];
      existingBatchIds: string[];
    }
  > = rawBins.map((bin) => ({
    ...bin,
    existingSkuIds: [...bin.existingSkuIds],
    existingBatchIds: [...bin.existingBatchIds],
  }));

  const excludedBinIds = new Set([input.frozenBinId]);
  const updatedCommitments: ExpectedCommitmentRecord[] = [];
  let redirectedCount = 0;
  let unplacedCount = 0;

  for (const commitment of activeCommitments) {
    const sku = await ports.catalog.findSkuByIdInTx(
      input.transaction,
      input.warehouseId,
      commitment.skuId,
    );
    if (!sku) {
      continue;
    }
    const batch = commitment.batchId
      ? await ports.catalog.findBatchByIdInTx(
          input.transaction,
          input.warehouseId,
          commitment.batchId,
        )
      : null;

    const match = suggestPutawayBin({
      sku,
      batchId: commitment.batchId,
      isBatchHeld: Boolean(batch?.isHeld),
      qualityStatus: commitment.qualityStatus,
      incomingQuantity: commitment.quantity,
      bins: mutableBins,
      rules,
      excludedBinIds,
    });

    if (!match) {
      const markedUnplaced = await ports.expectedCommitments.redirectCommitmentBinInTx(
        input.transaction,
        input.warehouseId,
        commitment.id,
        {
          binId: commitment.binId,
          putawayRuleId: commitment.putawayRuleId,
          isUnplaced: true,
        },
      );
      if (markedUnplaced) {
        updatedCommitments.push(markedUnplaced);
      }
      unplacedCount += 1;
      continue;
    }

    const lockedQuants = await ports.stockQuants.ensureAndLockQuantsInTx(
      input.transaction,
      input.warehouseId,
      [
        {
          locationId: commitment.binId,
          locationType: "bin",
          skuId: commitment.skuId,
          batchId: commitment.batchId,
          qualityStatus: commitment.qualityStatus,
        },
        {
          locationId: match.targetBinId,
          locationType: "bin",
          skuId: commitment.skuId,
          batchId: commitment.batchId,
          qualityStatus: commitment.qualityStatus,
        },
      ],
    );

    const sourceQuant = lockedQuants.find((q) => q.locationId === commitment.binId);
    const destQuant = lockedQuants.find((q) => q.locationId === match.targetBinId);

    if (sourceQuant) {
      await ports.stockQuants.updateQuantBalancesInTx(
        input.transaction,
        input.warehouseId,
        sourceQuant.id,
        {
          quantityOnHand: sourceQuant.quantityOnHand,
          quantityAllocated: sourceQuant.quantityAllocated,
          quantityExpected: Math.max(0, sourceQuant.quantityExpected - commitment.quantity),
          earliestReceiptAt: sourceQuant.earliestReceiptAt,
        },
      );
    }
    if (destQuant) {
      await ports.stockQuants.updateQuantBalancesInTx(
        input.transaction,
        input.warehouseId,
        destQuant.id,
        {
          quantityOnHand: destQuant.quantityOnHand,
          quantityAllocated: destQuant.quantityAllocated,
          quantityExpected: destQuant.quantityExpected + commitment.quantity,
          earliestReceiptAt: destQuant.earliestReceiptAt,
        },
      );
    }

    const targetCandidate = mutableBins.find((b) => b.id === match.targetBinId);
    if (targetCandidate) {
      if (sku.weightKg !== null) {
        targetCandidate.existingWeightKg += sku.weightKg * commitment.quantity;
      }
      if (!targetCandidate.existingSkuIds.includes(sku.id)) {
        targetCandidate.existingSkuIds.push(sku.id);
      }
      if (commitment.batchId && !targetCandidate.existingBatchIds.includes(commitment.batchId)) {
        targetCandidate.existingBatchIds.push(commitment.batchId);
      }
    }

    const redirected = await ports.expectedCommitments.redirectCommitmentBinInTx(
      input.transaction,
      input.warehouseId,
      commitment.id,
      {
        binId: match.targetBinId,
        putawayRuleId: match.putawayRuleId,
        isUnplaced: false,
      },
    );
    if (redirected) {
      updatedCommitments.push(redirected);
    }
    redirectedCount += 1;
  }

  return ok({
    redirectedCount,
    unplacedCount,
    commitments: updatedCommitments,
  });
}
