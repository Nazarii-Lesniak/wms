import { type AppError, err, ok, type Result } from "@/shared/errors";
import {
  createInventoryConflictError,
  INVENTORY_ERROR_REASONS,
  validatePositiveIntegerQuantity,
} from "./errors";

export interface BinCapacityLimits {
  readonly maxWeightKg: number | null;
  readonly maxLengthCm: number | null;
  readonly maxWidthCm: number | null;
  readonly maxHeightCm: number | null;
}

export interface SkuMetricProfile {
  readonly weightKg: number | null;
  readonly lengthCm: number | null;
  readonly widthCm: number | null;
  readonly heightCm: number | null;
}

// Scale kilograms to integer micrograms to avoid IEEE-754 rounding drift on cumulative additions.
const WEIGHT_SCALE = 1_000_000;

export function checkBinCapacity(params: {
  readonly bin: BinCapacityLimits;
  readonly sku: SkuMetricProfile;
  readonly existingWeightKg: number;
  readonly incomingQuantity: number;
}): Result<void, AppError> {
  const quantityResult = validatePositiveIntegerQuantity(params.incomingQuantity, "quantity");
  if (!quantityResult.ok) {
    return quantityResult;
  }

  const { bin, sku, existingWeightKg, incomingQuantity } = params;

  if (bin.maxWeightKg !== null) {
    if (sku.weightKg === null) {
      return err(
        createInventoryConflictError(
          INVENTORY_ERROR_REASONS.SKU_WEIGHT_REQUIRED_FOR_BIN,
          "Destination bin enforces a weight limit, but the SKU has no configured metric weight.",
        ),
      );
    }
    const totalMicroGrams =
      Math.round(existingWeightKg * WEIGHT_SCALE) +
      Math.round(sku.weightKg * WEIGHT_SCALE) * incomingQuantity;
    const maxMicroGrams = Math.round(bin.maxWeightKg * WEIGHT_SCALE);
    if (totalMicroGrams > maxMicroGrams) {
      const projectedWeightKg = Number((totalMicroGrams / WEIGHT_SCALE).toFixed(4));
      return err(
        createInventoryConflictError(
          INVENTORY_ERROR_REASONS.BIN_WEIGHT_CAPACITY_EXCEEDED,
          `Projected bin weight (${projectedWeightKg} kg) exceeds maximum bin weight (${bin.maxWeightKg} kg).`,
          {
            projectedWeightKg,
            maxWeightKg: bin.maxWeightKg,
          },
        ),
      );
    }
  }

  const dimensionChecks: ReadonlyArray<readonly [string, number | null, number | null]> = [
    ["length", bin.maxLengthCm, sku.lengthCm],
    ["width", bin.maxWidthCm, sku.widthCm],
    ["height", bin.maxHeightCm, sku.heightCm],
  ];

  for (const [axis, maxCm, unitCm] of dimensionChecks) {
    if (maxCm !== null && unitCm !== null && unitCm > maxCm) {
      return err(
        createInventoryConflictError(
          INVENTORY_ERROR_REASONS.BIN_DIMENSION_CAPACITY_EXCEEDED,
          `SKU unit ${axis} (${unitCm} cm) exceeds destination bin ${axis} limit (${maxCm} cm).`,
          { axis, unitCm, maxCm },
        ),
      );
    }
  }

  return ok(undefined);
}
