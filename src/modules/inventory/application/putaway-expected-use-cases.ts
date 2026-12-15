import { type AppError, err, ok, type Result } from "@/shared/errors";
import {
  checkBinCapacity,
  createInventoryConflictError,
  createInventoryNotFoundError,
  INVENTORY_ERROR_REASONS,
  type PutawayCandidateBin,
  type PutawaySuggestionMatch,
  type QualityStatus,
  type StockQuantLockKey,
  satisfiesMixingRules,
  sortAndDeduplicateLockKeys,
  suggestPutawayBin,
  validatePositiveIntegerQuantity,
  validateQuantBalanceWithinInt4,
  validationFieldError,
} from "../domain";
import { requireRoleOnly, validateActiveSkuAndBatchInTx } from "./guards";
import type {
  ExpectedCommitmentRecord,
  InventoryAppPorts,
  InventoryBatchRef,
  InventoryBinRef,
  InventorySkuRef,
  StockQuantRecord,
} from "./ports";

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
  const quantityResult = validatePositiveIntegerQuantity(input.quantity, "quantity");
  if (!quantityResult.ok) {
    return quantityResult;
  }

  const trimmedSourceReference = input.sourceReference?.trim() ?? "";
  if (input.commitExpected && trimmedSourceReference.length === 0) {
    return validationFieldError(
      "sourceReference",
      "sourceReference is required when committing expected putaway stock.",
    );
  }
  if (trimmedSourceReference.length > 120) {
    return validationFieldError(
      "sourceReference",
      "sourceReference must be 120 characters or fewer.",
    );
  }

  if (input.commitExpected) {
    // Acquire warehouse lock before bin FOR UPDATE locks to preserve canonical lock ordering.
    const warehouse = await ports.lockWarehouseForUpdate(input.transaction, input.warehouseId);
    if (!warehouse) {
      return err(createInventoryNotFoundError("Warehouse"));
    }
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

  const [rules, initialBins] = await Promise.all([
    ports.putawayRules.listActiveForCascadeInTx(input.transaction, input.warehouseId),
    ports.stockQuants.listPutawayCandidateBinsInTx(input.transaction, input.warehouseId),
  ]);

  let match: PutawaySuggestionMatch | null = null;
  if (!input.commitExpected) {
    match = suggestPutawayBin({
      sku,
      batchId: input.batchId,
      isBatchHeld: Boolean(batch?.isHeld),
      qualityStatus: input.qualityStatus,
      incomingQuantity: input.quantity,
      bins: initialBins,
      rules,
    });
  } else {
    const excludedBinIds = new Set<string>();
    const maxAttempts = Math.max(1, initialBins.length);
    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      const candidateMatch = suggestPutawayBin({
        sku,
        batchId: input.batchId,
        isBatchHeld: Boolean(batch?.isHeld),
        qualityStatus: input.qualityStatus,
        incomingQuantity: input.quantity,
        bins: initialBins,
        rules,
        excludedBinIds,
      });
      if (!candidateMatch) {
        break;
      }

      const lockedBin = await ports.topology.findBinByIdInTxForUpdate(
        input.transaction,
        input.warehouseId,
        candidateMatch.targetBinId,
      );
      if (!lockedBin?.isActive || lockedBin.isFrozen) {
        excludedBinIds.add(candidateMatch.targetBinId);
        continue;
      }

      const binLoad = await ports.stockQuants.getBinLoadTotalsInTx(
        input.transaction,
        input.warehouseId,
        lockedBin.id,
      );
      if (lockedBin.maxWeightKg !== null && binLoad.hasUnweighedStock) {
        excludedBinIds.add(candidateMatch.targetBinId);
        continue;
      }
      const capacityCheck = checkBinCapacity({
        bin: lockedBin,
        sku,
        existingWeightKg: binLoad.existingWeightKg,
        incomingQuantity: input.quantity,
      });
      if (!capacityCheck.ok) {
        excludedBinIds.add(candidateMatch.targetBinId);
        continue;
      }

      match = candidateMatch;
      break;
    }
  }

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
    const targetQuantKey: StockQuantLockKey = {
      locationId: match.targetBinId,
      locationType: "bin",
      skuId: sku.id,
      batchId: input.batchId,
      qualityStatus: input.qualityStatus,
    };
    const existingQuant = await ports.stockQuants.lockQuantByNaturalKeyIfExistsInTx(
      input.transaction,
      input.warehouseId,
      targetQuantKey,
    );
    const nextExpected = (existingQuant?.quantityExpected ?? 0) + input.quantity;
    const int4Check = validateQuantBalanceWithinInt4(nextExpected, "quantity");
    if (!int4Check.ok) {
      return int4Check;
    }

    const quant =
      existingQuant ??
      (
        await ports.stockQuants.ensureAndLockQuantsInTx(input.transaction, input.warehouseId, [
          targetQuantKey,
        ])
      )[0];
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
        quantityExpected: nextExpected,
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
      sourceReference: trimmedSourceReference,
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

  const quant = await ports.stockQuants.lockQuantByNaturalKeyIfExistsInTx(
    input.transaction,
    input.warehouseId,
    {
      locationId: commitment.binId,
      locationType: "bin",
      skuId: commitment.skuId,
      batchId: commitment.batchId,
      qualityStatus: commitment.qualityStatus,
    },
  );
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
  const warehouse = await ports.lockWarehouseForUpdate(input.transaction, input.warehouseId);
  if (!warehouse) {
    return err(createInventoryNotFoundError("Warehouse"));
  }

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

  type MutablePutawayCandidateBin = Omit<
    PutawayCandidateBin,
    | "existingWeightKg"
    | "existingSkuIds"
    | "existingBatchIds"
    | "maxWeightKg"
    | "maxLengthCm"
    | "maxWidthCm"
    | "maxHeightCm"
  > & {
    isActive: boolean;
    isFrozen: boolean;
    maxWeightKg: number | null;
    maxLengthCm: number | null;
    maxWidthCm: number | null;
    maxHeightCm: number | null;
    existingWeightKg: number;
    hasUnweighedStock: boolean;
    existingSkuIds: string[];
    existingBatchIds: string[];
  };

  const cloneCandidateBins = (): MutablePutawayCandidateBin[] =>
    rawBins.map((bin) => ({
      ...bin,
      hasUnweighedStock: Boolean(bin.hasUnweighedStock),
      existingSkuIds: [...bin.existingSkuIds],
      existingBatchIds: [...bin.existingBatchIds],
    }));

  // First pass uses snapshot bins to discover tentative fallback targets so their bin rows can lock ascending.
  const planningBins = cloneCandidateBins();
  const liveMutableBins = cloneCandidateBins();
  const excludedBinIds = new Set([input.frozenBinId]);
  const skuById = new Map<string, InventorySkuRef | null>();
  const batchById = new Map<string, InventoryBatchRef | null>();

  const getSku = async (skuId: string): Promise<InventorySkuRef | null> => {
    if (!skuById.has(skuId)) {
      skuById.set(
        skuId,
        await ports.catalog.findSkuByIdInTx(input.transaction, input.warehouseId, skuId),
      );
    }
    return skuById.get(skuId) ?? null;
  };
  const getBatch = async (batchId: string | null): Promise<InventoryBatchRef | null> => {
    if (!batchId) return null;
    if (!batchById.has(batchId)) {
      batchById.set(
        batchId,
        await ports.catalog.findBatchByIdInTx(input.transaction, input.warehouseId, batchId),
      );
    }
    return batchById.get(batchId) ?? null;
  };

  const applyCommitmentToCandidateBins = (
    binsList: MutablePutawayCandidateBin[],
    binId: string,
    sku: InventorySkuRef,
    batchId: string | null,
    quantity: number,
  ) => {
    const targetCandidate = binsList.find((candidate) => candidate.id === binId);
    if (!targetCandidate) {
      return;
    }
    if (sku.weightKg !== null) {
      targetCandidate.existingWeightKg += sku.weightKg * quantity;
    } else {
      targetCandidate.hasUnweighedStock = true;
    }
    if (!targetCandidate.existingSkuIds.includes(sku.id)) {
      targetCandidate.existingSkuIds.push(sku.id);
    }
    if (batchId && !targetCandidate.existingBatchIds.includes(batchId)) {
      targetCandidate.existingBatchIds.push(batchId);
    }
  };

  const tentativeMatches: Array<{
    readonly commitment: ExpectedCommitmentRecord;
    readonly match: PutawaySuggestionMatch | null;
  }> = [];

  for (const commitment of activeCommitments) {
    const sku = await getSku(commitment.skuId);
    if (!sku) {
      tentativeMatches.push({ commitment, match: null });
      continue;
    }
    const batch = await getBatch(commitment.batchId);
    const selectedMatch = suggestPutawayBin({
      sku,
      batchId: commitment.batchId,
      isBatchHeld: Boolean(batch?.isHeld),
      qualityStatus: commitment.qualityStatus,
      incomingQuantity: commitment.quantity,
      bins: planningBins,
      rules,
      excludedBinIds,
    });
    if (selectedMatch) {
      applyCommitmentToCandidateBins(
        planningBins,
        selectedMatch.targetBinId,
        sku,
        commitment.batchId,
        commitment.quantity,
      );
    }
    tentativeMatches.push({ commitment, match: selectedMatch });
  }

  const lockedFallbackBins = new Map<
    string,
    { readonly lockedBin: InventoryBinRef | null; readonly hasUnweighedStock: boolean }
  >();

  const lockAndSyncCandidateBin = async (binId: string): Promise<boolean> => {
    const cached = lockedFallbackBins.get(binId);
    if (cached) {
      return Boolean(
        cached.lockedBin?.isActive &&
          !cached.lockedBin.isFrozen &&
          !(cached.lockedBin.maxWeightKg !== null && cached.hasUnweighedStock),
      );
    }
    const lockedBin = await ports.topology.findBinByIdInTxForUpdate(
      input.transaction,
      input.warehouseId,
      binId,
    );
    if (!lockedBin?.isActive || lockedBin.isFrozen) {
      lockedFallbackBins.set(binId, { lockedBin, hasUnweighedStock: false });
      excludedBinIds.add(binId);
      return false;
    }
    const binLoad = await ports.stockQuants.getBinLoadTotalsInTx(
      input.transaction,
      input.warehouseId,
      lockedBin.id,
    );
    const liveCandidate = liveMutableBins.find((candidate) => candidate.id === binId);
    if (liveCandidate) {
      liveCandidate.isActive = lockedBin.isActive;
      liveCandidate.isFrozen = lockedBin.isFrozen;
      liveCandidate.maxWeightKg = lockedBin.maxWeightKg;
      liveCandidate.maxLengthCm = lockedBin.maxLengthCm;
      liveCandidate.maxWidthCm = lockedBin.maxWidthCm;
      liveCandidate.maxHeightCm = lockedBin.maxHeightCm;
      liveCandidate.existingWeightKg = binLoad.existingWeightKg;
      liveCandidate.hasUnweighedStock = binLoad.hasUnweighedStock;
    }
    const ineligibleForUnweighed = lockedBin.maxWeightKg !== null && binLoad.hasUnweighedStock;
    lockedFallbackBins.set(binId, {
      lockedBin,
      hasUnweighedStock: binLoad.hasUnweighedStock,
    });
    if (ineligibleForUnweighed) {
      excludedBinIds.add(binId);
      return false;
    }
    return true;
  };

  // Lock all tentative fallback bins in ascending binId order before locking stock_quants (ADR-0003).
  const initialTargetBinIds = [
    ...new Set(
      tentativeMatches
        .map((plan) => plan.match?.targetBinId)
        .filter((binId): binId is string => Boolean(binId)),
    ),
  ].sort();

  for (const targetBinId of initialTargetBinIds) {
    await lockAndSyncCandidateBin(targetBinId);
  }

  // Re-validate every commitment against locked live bin state and accumulate load cleanly in liveMutableBins.
  const resolvedPlans: Array<{
    readonly commitment: ExpectedCommitmentRecord;
    readonly match: PutawaySuggestionMatch | null;
  }> = [];

  for (const plan of tentativeMatches) {
    const sku = await getSku(plan.commitment.skuId);
    if (!sku) {
      resolvedPlans.push({ commitment: plan.commitment, match: null });
      continue;
    }
    const batch = await getBatch(plan.commitment.batchId);
    const isBatchHeld = Boolean(batch?.isHeld);

    let chosenMatch: PutawaySuggestionMatch | null = null;
    if (plan.match && !excludedBinIds.has(plan.match.targetBinId)) {
      const lockedState = lockedFallbackBins.get(plan.match.targetBinId);
      const liveCandidate = liveMutableBins.find((c) => c.id === plan.match?.targetBinId);
      if (lockedState?.lockedBin && liveCandidate) {
        const matchedRule = plan.match.putawayRuleId
          ? rules.find((rule) => rule.id === plan.match?.putawayRuleId)
          : undefined;
        let mixingAllowed = true;
        if (matchedRule?.ruleKind === "dynamic") {
          mixingAllowed = satisfiesMixingRules({
            bin: liveCandidate,
            skuId: sku.id,
            batchId: plan.commitment.batchId,
            allowMixedSku: matchedRule.allowMixedSku,
            allowMixedBatch: matchedRule.allowMixedBatch,
          });
        } else if (plan.match.tierMatched === 4) {
          const matchingDynamicRules = rules.filter(
            (rule) =>
              rule.isActive &&
              rule.ruleKind === "dynamic" &&
              (rule.skuId === sku.id ||
                (sku.categoryId !== null &&
                  rule.skuId === null &&
                  rule.skuCategoryId === sku.categoryId)),
          );
          const disallowMixedSku = matchingDynamicRules.some((rule) => !rule.allowMixedSku);
          const disallowMixedBatch = matchingDynamicRules.some((rule) => !rule.allowMixedBatch);
          mixingAllowed = satisfiesMixingRules({
            bin: liveCandidate,
            skuId: sku.id,
            batchId: plan.commitment.batchId,
            allowMixedSku: !disallowMixedSku,
            allowMixedBatch: !disallowMixedBatch,
          });
        }
        const unweighedBlocked =
          lockedState.lockedBin.maxWeightKg !== null && liveCandidate.hasUnweighedStock;
        const capacityCheck = checkBinCapacity({
          bin: lockedState.lockedBin,
          sku,
          existingWeightKg: liveCandidate.existingWeightKg,
          incomingQuantity: plan.commitment.quantity,
        });
        if (mixingAllowed && !unweighedBlocked && capacityCheck.ok) {
          chosenMatch = plan.match;
        }
      }
    }

    if (!chosenMatch) {
      const attemptExcluded = new Set(excludedBinIds);
      const maxAttempts = Math.max(1, liveMutableBins.length);
      for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
        const candidateMatch = suggestPutawayBin({
          sku,
          batchId: plan.commitment.batchId,
          isBatchHeld,
          qualityStatus: plan.commitment.qualityStatus,
          incomingQuantity: plan.commitment.quantity,
          bins: liveMutableBins,
          rules,
          excludedBinIds: attemptExcluded,
        });
        if (!candidateMatch) {
          break;
        }
        const eligible = await lockAndSyncCandidateBin(candidateMatch.targetBinId);
        if (!eligible) {
          attemptExcluded.add(candidateMatch.targetBinId);
          continue;
        }
        const lockedState = lockedFallbackBins.get(candidateMatch.targetBinId);
        const liveCandidate = liveMutableBins.find((c) => c.id === candidateMatch.targetBinId);
        if (!lockedState?.lockedBin || !liveCandidate) {
          attemptExcluded.add(candidateMatch.targetBinId);
          continue;
        }
        const capacityCheck = checkBinCapacity({
          bin: lockedState.lockedBin,
          sku,
          existingWeightKg: liveCandidate.existingWeightKg,
          incomingQuantity: plan.commitment.quantity,
        });
        if (!capacityCheck.ok) {
          attemptExcluded.add(candidateMatch.targetBinId);
          continue;
        }
        chosenMatch = candidateMatch;
        break;
      }
    }

    if (chosenMatch) {
      applyCommitmentToCandidateBins(
        liveMutableBins,
        chosenMatch.targetBinId,
        sku,
        plan.commitment.batchId,
        plan.commitment.quantity,
      );
    }
    resolvedPlans.push({ commitment: plan.commitment, match: chosenMatch });
  }

  const allQuantLockKeys: StockQuantLockKey[] = [];
  const destinationKeys: StockQuantLockKey[] = [];
  for (const plan of resolvedPlans) {
    if (!plan.match) {
      continue;
    }
    const sourceKeySpec: StockQuantLockKey = {
      locationId: plan.commitment.binId,
      locationType: "bin",
      skuId: plan.commitment.skuId,
      batchId: plan.commitment.batchId,
      qualityStatus: plan.commitment.qualityStatus,
    };
    const destinationKeySpec: StockQuantLockKey = {
      locationId: plan.match.targetBinId,
      locationType: "bin",
      skuId: plan.commitment.skuId,
      batchId: plan.commitment.batchId,
      qualityStatus: plan.commitment.qualityStatus,
    };
    allQuantLockKeys.push(sourceKeySpec, destinationKeySpec);
    destinationKeys.push(destinationKeySpec);
  }

  const quantByNaturalKey = new Map<string, StockQuantRecord>();
  const quantKey = (key: StockQuantLockKey) =>
    `${key.locationType}:${key.locationId}:${key.skuId}:${key.batchId ?? "null"}:${key.qualityStatus}`;

  for (const key of sortAndDeduplicateLockKeys(allQuantLockKeys)) {
    const existingQuant = await ports.stockQuants.lockQuantByNaturalKeyIfExistsInTx(
      input.transaction,
      input.warehouseId,
      key,
    );
    if (existingQuant) {
      quantByNaturalKey.set(quantKey(key), existingQuant);
    }
  }

  // Validate projected destination quantityExpected <= MAX_POSTGRES_INT4 before inserting or mutating any row.
  const projectedExpectedByKey = new Map<string, number>();
  for (const [key, quant] of quantByNaturalKey.entries()) {
    projectedExpectedByKey.set(key, quant.quantityExpected);
  }
  for (const plan of resolvedPlans) {
    if (!plan.match) {
      continue;
    }
    const sourceNaturalKey = quantKey({
      locationType: "bin",
      locationId: plan.commitment.binId,
      skuId: plan.commitment.skuId,
      batchId: plan.commitment.batchId,
      qualityStatus: plan.commitment.qualityStatus,
    });
    const destinationNaturalKey = quantKey({
      locationType: "bin",
      locationId: plan.match.targetBinId,
      skuId: plan.commitment.skuId,
      batchId: plan.commitment.batchId,
      qualityStatus: plan.commitment.qualityStatus,
    });
    const currentSourceExpected = projectedExpectedByKey.get(sourceNaturalKey) ?? 0;
    projectedExpectedByKey.set(
      sourceNaturalKey,
      Math.max(0, currentSourceExpected - plan.commitment.quantity),
    );
    const nextDestinationExpected =
      (projectedExpectedByKey.get(destinationNaturalKey) ?? 0) + plan.commitment.quantity;
    const int4Check = validateQuantBalanceWithinInt4(nextDestinationExpected, "quantity");
    if (!int4Check.ok) {
      return int4Check;
    }
    projectedExpectedByKey.set(destinationNaturalKey, nextDestinationExpected);
  }

  const missingDestinationKeys = sortAndDeduplicateLockKeys(destinationKeys).filter(
    (key) => !quantByNaturalKey.has(quantKey(key)),
  );
  if (missingDestinationKeys.length > 0) {
    const ensuredQuants = await ports.stockQuants.ensureAndLockQuantsInTx(
      input.transaction,
      input.warehouseId,
      missingDestinationKeys,
    );
    for (const quant of ensuredQuants) {
      quantByNaturalKey.set(
        quantKey({
          locationType: quant.locationType,
          locationId: quant.locationId,
          skuId: quant.skuId,
          batchId: quant.batchId,
          qualityStatus: quant.qualityStatus,
        }),
        quant,
      );
    }
  }

  const updatedCommitments: ExpectedCommitmentRecord[] = [];
  let redirectedCount = 0;
  let unplacedCount = 0;

  for (const plan of resolvedPlans) {
    const { commitment, match } = plan;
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

    const sourceKey = quantKey({
      locationType: "bin",
      locationId: commitment.binId,
      skuId: commitment.skuId,
      batchId: commitment.batchId,
      qualityStatus: commitment.qualityStatus,
    });
    const destinationKey = quantKey({
      locationType: "bin",
      locationId: match.targetBinId,
      skuId: commitment.skuId,
      batchId: commitment.batchId,
      qualityStatus: commitment.qualityStatus,
    });

    const sourceQuant = quantByNaturalKey.get(sourceKey);
    if (sourceQuant) {
      const nextSource = await ports.stockQuants.updateQuantBalancesInTx(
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
      quantByNaturalKey.set(sourceKey, nextSource);
    }

    const destinationQuant = quantByNaturalKey.get(destinationKey);
    if (destinationQuant) {
      const nextDestinationExpected = destinationQuant.quantityExpected + commitment.quantity;
      const int4Check = validateQuantBalanceWithinInt4(nextDestinationExpected, "quantity");
      if (!int4Check.ok) {
        return int4Check;
      }
      const nextDestinationQuant = await ports.stockQuants.updateQuantBalancesInTx(
        input.transaction,
        input.warehouseId,
        destinationQuant.id,
        {
          quantityOnHand: destinationQuant.quantityOnHand,
          quantityAllocated: destinationQuant.quantityAllocated,
          quantityExpected: nextDestinationExpected,
          earliestReceiptAt: destinationQuant.earliestReceiptAt,
        },
      );
      quantByNaturalKey.set(destinationKey, nextDestinationQuant);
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
