import { type BinCapacityLimits, checkBinCapacity, type SkuMetricProfile } from "./capacity";
import type { PutawayRuleKind, QualityStatus } from "./errors";

export type PutawayZoneType = "receiving" | "storage" | "quarantine" | "packing" | "expedition";
export type PutawayStorageMode = "static" | "dynamic";

export interface PutawayCandidateBin extends BinCapacityLimits {
  readonly id: string;
  readonly zoneId: string;
  readonly zoneType: PutawayZoneType;
  readonly canonicalAddress: string;
  readonly tierLevel: number;
  readonly storageMode: PutawayStorageMode;
  readonly pickSequence: number | null;
  readonly isActive: boolean;
  readonly isFrozen: boolean;
  readonly existingWeightKg: number;
  readonly hasUnweighedStock?: boolean;
  readonly existingSkuIds: readonly string[];
  readonly existingBatchIds: readonly string[];
}

export interface PutawayRuleCandidate {
  readonly id: string;
  readonly ruleKind: PutawayRuleKind;
  readonly staticBinId: string | null;
  readonly skuId: string | null;
  readonly skuCategoryId: string | null;
  readonly targetZoneId: string | null;
  readonly minTierLevel: number | null;
  readonly maxTierLevel: number | null;
  readonly allowMixedSku: boolean;
  readonly allowMixedBatch: boolean;
  readonly priorityRank: number;
  readonly isActive: boolean;
  readonly createdAt: Date;
}

export interface PutawaySkuContext extends SkuMetricProfile {
  readonly id: string;
  readonly categoryId: string | null;
}

export interface PutawaySuggestionMatch {
  readonly targetBinId: string;
  readonly tierMatched: 1 | 2 | 3 | 4;
  readonly putawayRuleId: string | null;
}

function compareBinPlacementOrder(left: PutawayCandidateBin, right: PutawayCandidateBin): number {
  if (left.tierLevel !== right.tierLevel) {
    return left.tierLevel - right.tierLevel;
  }
  const leftSequence = left.pickSequence ?? Number.MAX_SAFE_INTEGER;
  const rightSequence = right.pickSequence ?? Number.MAX_SAFE_INTEGER;
  if (leftSequence !== rightSequence) {
    return leftSequence - rightSequence;
  }
  if (left.canonicalAddress < right.canonicalAddress) {
    return -1;
  }
  if (left.canonicalAddress > right.canonicalAddress) {
    return 1;
  }
  return left.id.localeCompare(right.id);
}

function compareStaticBinOrder(
  left: { readonly rule: PutawayRuleCandidate; readonly bin: PutawayCandidateBin },
  right: { readonly rule: PutawayRuleCandidate; readonly bin: PutawayCandidateBin },
): number {
  if (left.rule.priorityRank !== right.rule.priorityRank) {
    return left.rule.priorityRank - right.rule.priorityRank;
  }
  const leftSequence = left.bin.pickSequence ?? Number.MAX_SAFE_INTEGER;
  const rightSequence = right.bin.pickSequence ?? Number.MAX_SAFE_INTEGER;
  if (leftSequence !== rightSequence) {
    return leftSequence - rightSequence;
  }
  if (left.bin.canonicalAddress < right.bin.canonicalAddress) {
    return -1;
  }
  if (left.bin.canonicalAddress > right.bin.canonicalAddress) {
    return 1;
  }
  return left.bin.id.localeCompare(right.bin.id);
}

function compareDynamicRuleOrder(left: PutawayRuleCandidate, right: PutawayRuleCandidate): number {
  if (left.priorityRank !== right.priorityRank) {
    return left.priorityRank - right.priorityRank;
  }
  const createdDiff = left.createdAt.getTime() - right.createdAt.getTime();
  if (createdDiff !== 0) {
    return createdDiff;
  }
  return left.id < right.id ? -1 : left.id > right.id ? 1 : 0;
}

export function satisfiesMixingRules(params: {
  readonly bin: PutawayCandidateBin;
  readonly skuId: string;
  readonly batchId: string | null;
  readonly allowMixedSku: boolean;
  readonly allowMixedBatch: boolean;
}): boolean {
  if (!params.allowMixedSku) {
    const hasDifferentSku = params.bin.existingSkuIds.some((id) => id !== params.skuId);
    if (hasDifferentSku) {
      return false;
    }
  }
  if (!params.allowMixedBatch) {
    const hasDifferentBatch = params.bin.existingBatchIds.some((id) => id !== params.batchId);
    if (hasDifferentBatch) {
      return false;
    }
  }
  return true;
}

function binFitsCapacity(
  bin: PutawayCandidateBin,
  sku: PutawaySkuContext,
  incomingQuantity: number,
): boolean {
  if (bin.maxWeightKg !== null && bin.hasUnweighedStock) {
    return false;
  }
  return checkBinCapacity({
    bin,
    sku,
    existingWeightKg: bin.existingWeightKg,
    incomingQuantity,
  }).ok;
}

export function suggestPutawayBin(params: {
  readonly sku: PutawaySkuContext;
  readonly batchId: string | null;
  readonly isBatchHeld: boolean;
  readonly qualityStatus: QualityStatus;
  readonly incomingQuantity: number;
  readonly bins: readonly PutawayCandidateBin[];
  readonly rules: readonly PutawayRuleCandidate[];
  readonly excludedBinIds?: ReadonlySet<string>;
}): PutawaySuggestionMatch | null {
  const {
    sku,
    batchId,
    isBatchHeld,
    qualityStatus,
    incomingQuantity,
    bins,
    rules,
    excludedBinIds,
  } = params;

  const eligibleActiveUnfrozen = bins.filter(
    (bin) => bin.isActive && !bin.isFrozen && !excludedBinIds?.has(bin.id),
  );

  // Tier 1: Quarantine Zone bins only for defect/quarantine quality status or Batch Hold lots.
  if (qualityStatus === "defect" || qualityStatus === "quarantine" || isBatchHeld) {
    const quarantineBins = eligibleActiveUnfrozen
      .filter((bin) => bin.zoneType === "quarantine" && binFitsCapacity(bin, sku, incomingQuantity))
      .sort(compareBinPlacementOrder);
    const firstQuarantine = quarantineBins[0];
    return firstQuarantine
      ? { targetBinId: firstQuarantine.id, tierMatched: 1, putawayRuleId: null }
      : null;
  }

  const binsById = new Map(eligibleActiveUnfrozen.map((bin) => [bin.id, bin]));
  const activeRules = rules.filter((rule) => rule.isActive);

  // Tier 2: Bound active static Bin(s) for this SKU.
  const staticPairs = activeRules
    .filter((rule) => rule.ruleKind === "static_bin" && rule.skuId === sku.id && rule.staticBinId)
    .map((rule) => {
      const bin = rule.staticBinId ? binsById.get(rule.staticBinId) : undefined;
      return bin && bin.storageMode === "static" ? { rule, bin } : null;
    })
    .filter(
      (
        entry,
      ): entry is { readonly rule: PutawayRuleCandidate; readonly bin: PutawayCandidateBin } =>
        entry !== null && binFitsCapacity(entry.bin, sku, incomingQuantity),
    )
    .sort(compareStaticBinOrder);

  const firstStatic = staticPairs[0];
  if (firstStatic) {
    return {
      targetBinId: firstStatic.bin.id,
      tierMatched: 2,
      putawayRuleId: firstStatic.rule.id,
    };
  }

  const dynamicStorageBins = eligibleActiveUnfrozen
    .filter(
      (bin) =>
        bin.zoneType === "storage" &&
        bin.storageMode === "dynamic" &&
        binFitsCapacity(bin, sku, incomingQuantity),
    )
    .sort(compareBinPlacementOrder);

  // Tier 3: Active dynamic rules (SKU-scoped ahead of SKU Category-scoped).
  const skuDynamicRules = activeRules
    .filter((rule) => rule.ruleKind === "dynamic" && rule.skuId === sku.id)
    .sort(compareDynamicRuleOrder);
  const categoryDynamicRules = sku.categoryId
    ? activeRules
        .filter(
          (rule) =>
            rule.ruleKind === "dynamic" &&
            rule.skuId === null &&
            rule.skuCategoryId === sku.categoryId,
        )
        .sort(compareDynamicRuleOrder)
    : [];

  const matchingDynamicRules = [...skuDynamicRules, ...categoryDynamicRules];

  for (const rule of matchingDynamicRules) {
    const zoneAndMixingBins = dynamicStorageBins.filter(
      (bin) =>
        (rule.targetZoneId === null || bin.zoneId === rule.targetZoneId) &&
        satisfiesMixingRules({
          bin,
          skuId: sku.id,
          batchId,
          allowMixedSku: rule.allowMixedSku,
          allowMixedBatch: rule.allowMixedBatch,
        }),
    );

    // Check preferred Tier Level range first before falling back across remaining zone-matching bins.
    const tierPreferredBins = zoneAndMixingBins.filter(
      (bin) =>
        (rule.minTierLevel === null || bin.tierLevel >= rule.minTierLevel) &&
        (rule.maxTierLevel === null || bin.tierLevel <= rule.maxTierLevel),
    );
    const preferredMatch = tierPreferredBins[0];
    if (preferredMatch) {
      return {
        targetBinId: preferredMatch.id,
        tierMatched: 3,
        putawayRuleId: rule.id,
      };
    }

    const tierFallbackMatch = zoneAndMixingBins[0];
    if (tierFallbackMatch) {
      return {
        targetBinId: tierFallbackMatch.id,
        tierMatched: 3,
        putawayRuleId: rule.id,
      };
    }
  }

  // Tier 4: Fallback across active dynamic Storage bins, respecting mixing restrictions if any matching rule set them.
  const disallowMixedSku = matchingDynamicRules.some((rule) => !rule.allowMixedSku);
  const disallowMixedBatch = matchingDynamicRules.some((rule) => !rule.allowMixedBatch);
  const tier4Match = dynamicStorageBins.find((bin) =>
    satisfiesMixingRules({
      bin,
      skuId: sku.id,
      batchId,
      allowMixedSku: !disallowMixedSku,
      allowMixedBatch: !disallowMixedBatch,
    }),
  );

  return tier4Match ? { targetBinId: tier4Match.id, tierMatched: 4, putawayRuleId: null } : null;
}
