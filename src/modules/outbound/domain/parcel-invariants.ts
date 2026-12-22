import { type AppError, createAppError, err, ok, type Result } from "@/shared/errors";

export const MAX_SHIPPING_PARCELS_PER_ORDER = 50;
export const LABEL_WIDTH_MM_MIN = 30;
export const LABEL_WIDTH_MM_MAX = 210;
export const LABEL_HEIGHT_MM_MIN = 20;
export const LABEL_HEIGHT_MM_MAX = 297;

export interface ParcelRequirementItem {
  readonly outboundOrderLineId: string;
  readonly skuId: string;
  readonly batchId: string | null;
  readonly quantity: number;
}

export interface ParcelDefinitionInput {
  readonly items: readonly ParcelRequirementItem[];
}

function buildRequirementKey(
  outboundOrderLineId: string,
  skuId: string,
  batchId: string | null,
): string {
  return `${outboundOrderLineId}:${skuId}:${batchId ?? "__null__"}`;
}

export function validateParcelPlan(input: {
  readonly verifiedRequirements: readonly ParcelRequirementItem[];
  readonly parcels: readonly ParcelDefinitionInput[];
  readonly maxParcels?: number;
}): Result<void, AppError> {
  const maxParcels = input.maxParcels ?? MAX_SHIPPING_PARCELS_PER_ORDER;
  if (input.parcels.length === 0) {
    return err(
      createAppError(
        "VALIDATION_ERROR",
        "At least one shipping parcel is required to pack an order.",
      ),
    );
  }
  if (input.parcels.length > maxParcels) {
    return err(
      createAppError("VALIDATION_ERROR", `Orders cannot exceed ${maxParcels} shipping parcels.`, {
        maxParcels,
        count: input.parcels.length,
      }),
    );
  }

  const requiredTotals = new Map<string, { skuId: string; quantity: number }>();
  for (const requirement of input.verifiedRequirements) {
    if (!Number.isInteger(requirement.quantity) || requirement.quantity <= 0) {
      return err(
        createAppError(
          "VALIDATION_ERROR",
          "Verified requirement quantities must be positive integers.",
        ),
      );
    }
    const key = buildRequirementKey(
      requirement.outboundOrderLineId,
      requirement.skuId,
      requirement.batchId,
    );
    const existing = requiredTotals.get(key);
    requiredTotals.set(key, {
      skuId: requirement.skuId,
      quantity: (existing?.quantity ?? 0) + requirement.quantity,
    });
  }

  const assignedTotals = new Map<string, number>();
  for (let index = 0; index < input.parcels.length; index += 1) {
    const parcel = input.parcels[index];
    if (!parcel || parcel.items.length === 0) {
      return err(
        createAppError(
          "VALIDATION_ERROR",
          `Shipping parcel ${index + 1}/${input.parcels.length} must contain at least one item.`,
        ),
      );
    }
    for (const item of parcel.items) {
      if (!Number.isInteger(item.quantity) || item.quantity <= 0) {
        return err(
          createAppError("VALIDATION_ERROR", "Parcel item quantities must be positive integers."),
        );
      }
      const key = buildRequirementKey(item.outboundOrderLineId, item.skuId, item.batchId);
      if (!requiredTotals.has(key)) {
        return err(
          createAppError(
            "VALIDATION_ERROR",
            `Parcel ${index + 1}/${input.parcels.length} references an unverified SKU/batch assignment.`,
            { skuId: item.skuId, batchId: item.batchId },
          ),
        );
      }
      assignedTotals.set(key, (assignedTotals.get(key) ?? 0) + item.quantity);
    }
  }

  for (const [key, requirement] of requiredTotals.entries()) {
    const assigned = assignedTotals.get(key) ?? 0;
    if (assigned !== requirement.quantity) {
      return err(
        createAppError(
          "VALIDATION_ERROR",
          `All verified units must be assigned across parcels (SKU ${requirement.skuId}: expected ${requirement.quantity}, assigned ${assigned}).`,
          { skuId: requirement.skuId, expected: requirement.quantity, assigned },
        ),
      );
    }
  }

  return ok(undefined);
}

export function validateLabelDimensions(input: {
  readonly widthMm: number;
  readonly heightMm: number;
}): Result<void, AppError> {
  if (
    !Number.isFinite(input.widthMm) ||
    !Number.isFinite(input.heightMm) ||
    input.widthMm < LABEL_WIDTH_MM_MIN ||
    input.widthMm > LABEL_WIDTH_MM_MAX ||
    input.heightMm < LABEL_HEIGHT_MM_MIN ||
    input.heightMm > LABEL_HEIGHT_MM_MAX
  ) {
    return err(
      createAppError(
        "VALIDATION_ERROR",
        `Custom label dimensions must stay within ${LABEL_WIDTH_MM_MIN}..${LABEL_WIDTH_MM_MAX} mm width and ${LABEL_HEIGHT_MM_MIN}..${LABEL_HEIGHT_MM_MAX} mm height.`,
        { widthMm: input.widthMm, heightMm: input.heightMm },
      ),
    );
  }
  return ok(undefined);
}

export function assertAllParcelsScanned(input: {
  readonly expectedParcelBarcodes: readonly string[];
  readonly scannedParcelBarcodes: readonly string[];
}): Result<void, AppError> {
  if (input.expectedParcelBarcodes.length === 0) {
    return err(createAppError("CONFLICT", "Order has no active shipping parcels to load."));
  }

  const expectedSet = new Set(input.expectedParcelBarcodes);
  const scannedSet = new Set(input.scannedParcelBarcodes);

  for (const barcode of scannedSet) {
    if (!expectedSet.has(barcode)) {
      return err(
        createAppError(
          "VALIDATION_ERROR",
          `Scanned parcel '${barcode}' does not belong to this outbound order.`,
          { barcode },
        ),
      );
    }
  }

  const missingBarcodes = input.expectedParcelBarcodes.filter(
    (barcode) => !scannedSet.has(barcode),
  );
  if (missingBarcodes.length > 0) {
    return err(
      createAppError(
        "VALIDATION_ERROR",
        `All ${input.expectedParcelBarcodes.length} shipping parcels must be scanned before loading confirmation (missing: ${missingBarcodes.join(", ")}).`,
        { missingBarcodes },
      ),
    );
  }

  return ok(undefined);
}
