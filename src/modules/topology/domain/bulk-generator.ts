import { type AppError, err, ok, type Result } from "@/shared/errors";
import {
  type BinMetricLimits,
  deriveTierLevel,
  formatCanonicalAddress,
  normalizeAisleOrRackSegment,
  normalizeTierSegment,
  type StorageMode,
  validateBinMetricLimits,
} from "./bins";
import {
  createBinQuotaExceededError,
  TOPOLOGY_FREE_TIER_QUOTAS,
  validationFieldError,
} from "./errors";

export type BulkSlotType = "numeric" | "alpha";

export interface BulkGeneratePlanInput extends BinMetricLimits {
  readonly zoneCode: string;
  readonly aisleFrom: number;
  readonly aisleTo: number;
  readonly rackFrom: number;
  readonly rackTo: number;
  readonly tierFrom: number;
  readonly tierTo: number;
  readonly slotType: BulkSlotType;
  readonly slotFrom: string;
  readonly slotTo: string;
  readonly startingHighestPickSequence: number | null;
  readonly storageMode: StorageMode;
  readonly currentActiveBinCount: number;
  readonly isSandbox: boolean;
}

export interface PlannedBulkBin extends BinMetricLimits {
  readonly aisle: string;
  readonly rack: string;
  readonly tier: number;
  readonly slot: string;
  readonly canonicalAddress: string;
  readonly tierLevel: number;
  readonly storageMode: StorageMode;
  readonly pickSequence: number;
}

const SINGLE_LETTER_REGEX = /^[A-Z]$/;
const POSITIVE_INT_REGEX = /^[1-9][0-9]{0,3}$/;

function expandSlotRange(
  slotType: BulkSlotType,
  rawFrom: string,
  rawTo: string,
): Result<readonly string[], AppError> {
  const fromNorm = rawFrom.trim().toUpperCase();
  const toNorm = rawTo.trim().toUpperCase();

  if (slotType === "alpha") {
    if (!SINGLE_LETTER_REGEX.test(fromNorm)) {
      return validationFieldError("slotFrom", "Alphabetic slot bound must be a single letter A–Z.");
    }
    if (!SINGLE_LETTER_REGEX.test(toNorm)) {
      return validationFieldError("slotTo", "Alphabetic slot bound must be a single letter A–Z.");
    }
    const startCode = fromNorm.charCodeAt(0);
    const endCode = toNorm.charCodeAt(0);
    if (startCode > endCode) {
      return validationFieldError("slotTo", "Slot 'To' letter must not precede 'From' letter.");
    }
    const slots: string[] = [];
    for (let code = startCode; code <= endCode; code += 1) {
      slots.push(String.fromCharCode(code));
    }
    return ok(slots);
  }

  if (!POSITIVE_INT_REGEX.test(fromNorm)) {
    return validationFieldError(
      "slotFrom",
      "Numeric slot bound must be a positive integer 1–9999.",
    );
  }
  if (!POSITIVE_INT_REGEX.test(toNorm)) {
    return validationFieldError("slotTo", "Numeric slot bound must be a positive integer 1–9999.");
  }
  const fromInt = Number.parseInt(fromNorm, 10);
  const toInt = Number.parseInt(toNorm, 10);
  if (fromInt > toInt) {
    return validationFieldError(
      "slotTo",
      "Slot 'To' number must be greater than or equal to 'From'.",
    );
  }
  const slots: string[] = [];
  for (let slotNum = fromInt; slotNum <= toInt; slotNum += 1) {
    slots.push(String(slotNum));
  }
  return ok(slots);
}

function validateIntegerRange(
  fromValue: number,
  toValue: number,
  minBound: number,
  maxBound: number,
  fromField: string,
  toField: string,
  label: string,
): Result<readonly number[], AppError> {
  if (!Number.isInteger(fromValue) || fromValue < minBound || fromValue > maxBound) {
    return validationFieldError(
      fromField,
      `${label} 'From' must be a whole number between ${minBound} and ${maxBound}.`,
    );
  }
  if (!Number.isInteger(toValue) || toValue < minBound || toValue > maxBound) {
    return validationFieldError(
      toField,
      `${label} 'To' must be a whole number between ${minBound} and ${maxBound}.`,
    );
  }
  if (fromValue > toValue) {
    return validationFieldError(toField, `${label} 'To' must be greater than or equal to 'From'.`);
  }
  const values: number[] = [];
  for (let value = fromValue; value <= toValue; value += 1) {
    values.push(value);
  }
  return ok(values);
}

export function generateBulkBinsPlan(
  input: BulkGeneratePlanInput,
): Result<readonly PlannedBulkBin[], AppError> {
  const aisles = validateIntegerRange(
    input.aisleFrom,
    input.aisleTo,
    1,
    9999,
    "aisleFrom",
    "aisleTo",
    "Aisle",
  );
  if (!aisles.ok) return aisles;

  const racks = validateIntegerRange(
    input.rackFrom,
    input.rackTo,
    1,
    9999,
    "rackFrom",
    "rackTo",
    "Rack",
  );
  if (!racks.ok) return racks;

  const tiers = validateIntegerRange(
    input.tierFrom,
    input.tierTo,
    1,
    99,
    "tierFrom",
    "tierTo",
    "Tier",
  );
  if (!tiers.ok) return tiers;

  const slots = expandSlotRange(input.slotType, input.slotFrom, input.slotTo);
  if (!slots.ok) return slots;

  const validatedMetrics = validateBinMetricLimits({
    maxWeightKg: input.maxWeightKg,
    maxLengthCm: input.maxLengthCm,
    maxWidthCm: input.maxWidthCm,
    maxHeightCm: input.maxHeightCm,
  });
  if (!validatedMetrics.ok) return validatedMetrics;

  const totalCount =
    aisles.value.length * racks.value.length * tiers.value.length * slots.value.length;

  if (totalCount < 1 || totalCount > TOPOLOGY_FREE_TIER_QUOTAS.bulkMaxBatchSize) {
    return validationFieldError(
      "slotTo",
      `Bulk Bin Generator batch size must be between 1 and ${TOPOLOGY_FREE_TIER_QUOTAS.bulkMaxBatchSize} Bins (requested: ${totalCount}).`,
    );
  }

  const quotaError = createBinQuotaExceededError({
    isSandbox: input.isSandbox,
    activeBinCount: input.currentActiveBinCount,
    requestedAdditionalBins: totalCount,
  });
  const activeBinCap = input.isSandbox
    ? TOPOLOGY_FREE_TIER_QUOTAS.sandboxActiveBinCap
    : TOPOLOGY_FREE_TIER_QUOTAS.customActiveBinCap;

  if (input.currentActiveBinCount + totalCount > activeBinCap) {
    return err(quotaError);
  }

  const planned: PlannedBulkBin[] = [];
  let nextPickSequence = (input.startingHighestPickSequence ?? 0) + 10;

  for (const aisleNumber of aisles.value) {
    const aisleResult = normalizeAisleOrRackSegment(String(aisleNumber), "aisle");
    if (!aisleResult.ok) return aisleResult;

    // Snake-route traversal: odd aisles walk racks ascending, even aisles descend (AC-05).
    const orderedRacks = aisleNumber % 2 === 1 ? racks.value : [...racks.value].reverse();

    for (const rackNumber of orderedRacks) {
      const rackResult = normalizeAisleOrRackSegment(String(rackNumber), "rack");
      if (!rackResult.ok) return rackResult;

      for (const tierNumber of tiers.value) {
        const tierResult = normalizeTierSegment(tierNumber);
        if (!tierResult.ok) return tierResult;

        for (const slotCode of slots.value) {
          planned.push({
            aisle: aisleResult.value,
            rack: rackResult.value,
            tier: tierResult.value,
            slot: slotCode,
            canonicalAddress: formatCanonicalAddress({
              zoneCode: input.zoneCode,
              aisle: aisleResult.value,
              rack: rackResult.value,
              tier: tierResult.value,
              slot: slotCode,
            }),
            tierLevel: deriveTierLevel(tierResult.value),
            storageMode: input.storageMode,
            pickSequence: nextPickSequence,
            maxWeightKg: validatedMetrics.value.maxWeightKg,
            maxLengthCm: validatedMetrics.value.maxLengthCm,
            maxWidthCm: validatedMetrics.value.maxWidthCm,
            maxHeightCm: validatedMetrics.value.maxHeightCm,
          });
          nextPickSequence += 10;
        }
      }
    }
  }

  return ok(planned);
}
