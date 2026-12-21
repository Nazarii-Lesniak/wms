import { type AppError, createAppError, err, ok, type Result } from "@/shared/errors";

export const ASN_STATUSES = [
  "draft",
  "expected",
  "in_receiving",
  "received",
  "discrepancy",
  "closed",
  "cancelled",
] as const;

export type AsnStatus = (typeof ASN_STATUSES)[number];

export interface AsnLineValidationItem {
  skuId: string;
  expectedQuantity: number;
}

export interface AsnLineReceivingSummary {
  expectedQuantity: number;
  goodQuantity: number;
  defectQuantity: number;
  quarantineQuantity: number;
}

export interface FinishReceivingEvaluation {
  nextStatus: "received" | "discrepancy";
  totalExpected: number;
  totalReceived: number;
  totalShortage: number;
  totalSurplus: number;
  hasQualityException: boolean;
  requiresDiscrepancyReason: boolean;
}

const ALLOWED_TRANSITIONS: Record<AsnStatus, readonly AsnStatus[]> = {
  draft: ["expected"],
  expected: ["in_receiving", "cancelled"],
  in_receiving: ["received", "discrepancy"],
  received: [],
  discrepancy: ["closed"],
  closed: [],
  cancelled: [],
};

export function canEditAsn(status: AsnStatus): boolean {
  return status === "draft";
}

export function canDeleteAsn(status: AsnStatus): boolean {
  return status === "draft";
}

export function canReleaseAsn(status: AsnStatus): boolean {
  return status === "draft";
}

export function canCancelAsn(status: AsnStatus): boolean {
  return status === "expected";
}

export function canStartReceiving(status: AsnStatus): boolean {
  return status === "expected";
}

export function canReceiveAgainstAsn(status: AsnStatus): boolean {
  return status === "in_receiving";
}

export function canFinishReceiving(status: AsnStatus): boolean {
  return status === "in_receiving";
}

export function canCloseDiscrepancy(status: AsnStatus): boolean {
  return status === "discrepancy";
}

export function assertAsnTransition(
  currentStatus: AsnStatus,
  targetStatus: AsnStatus,
): Result<AsnStatus, AppError> {
  if (!ALLOWED_TRANSITIONS[currentStatus].includes(targetStatus)) {
    return err(
      createAppError(
        "CONFLICT",
        `ASN cannot transition from '${currentStatus}' to '${targetStatus}'.`,
        { currentStatus, targetStatus },
      ),
    );
  }
  return ok(targetStatus);
}

export function validateAsnNumber(asnNumber: string): Result<string, AppError> {
  const normalized = asnNumber.trim().toUpperCase();
  if (!/^[A-Z0-9_-]{1,40}$/.test(normalized)) {
    return err(
      createAppError(
        "VALIDATION_ERROR",
        "ASN number must be 1..40 uppercase alphanumeric, underscore, or hyphen characters.",
        { field: "asnNumber" },
      ),
    );
  }
  return ok(normalized);
}

export function validateAsnLinesInput(
  lines: readonly AsnLineValidationItem[],
): Result<readonly AsnLineValidationItem[], AppError> {
  if (lines.length === 0) {
    return err(
      createAppError("VALIDATION_ERROR", "ASN must contain at least one SKU line.", {
        field: "lines",
      }),
    );
  }

  const seenSkuIds = new Set<string>();
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (!line) {
      continue;
    }
    if (seenSkuIds.has(line.skuId)) {
      return err(
        createAppError("VALIDATION_ERROR", "Duplicate SKU lines are not allowed on the same ASN.", {
          field: `lines.${index}.skuId`,
          skuId: line.skuId,
        }),
      );
    }
    seenSkuIds.add(line.skuId);

    if (!Number.isInteger(line.expectedQuantity) || line.expectedQuantity <= 0) {
      return err(
        createAppError(
          "VALIDATION_ERROR",
          "Expected quantity must be a positive integer in Base UoM.",
          { field: `lines.${index}.expectedQuantity` },
        ),
      );
    }
  }

  return ok(lines);
}

export function evaluateFinishReceiving(input: {
  lines: readonly AsnLineReceivingSummary[];
}): FinishReceivingEvaluation {
  let totalExpected = 0;
  let totalReceived = 0;
  let totalShortage = 0;
  let totalSurplus = 0;
  let hasQualityException = false;

  for (const line of input.lines) {
    // Defect and quarantine units count toward physically unloaded total so they do not fabricate a shortage.
    const lineReceived = line.goodQuantity + line.defectQuantity + line.quarantineQuantity;
    totalExpected += line.expectedQuantity;
    totalReceived += lineReceived;
    if (lineReceived < line.expectedQuantity) {
      totalShortage += line.expectedQuantity - lineReceived;
    } else if (lineReceived > line.expectedQuantity) {
      totalSurplus += lineReceived - line.expectedQuantity;
    }
    if (line.defectQuantity > 0 || line.quarantineQuantity > 0) {
      hasQualityException = true;
    }
  }

  const requiresDiscrepancyReason = totalShortage > 0 || totalSurplus > 0;
  const hasDiscrepancy = requiresDiscrepancyReason || hasQualityException;

  return {
    nextStatus: hasDiscrepancy ? "discrepancy" : "received",
    totalExpected,
    totalReceived,
    totalShortage,
    totalSurplus,
    hasQualityException,
    requiresDiscrepancyReason,
  };
}

function unwrapPgError(error: unknown): { code?: string; constraint?: string } | null {
  let current: unknown = error;
  for (let depth = 0; depth < 4 && current && typeof current === "object"; depth += 1) {
    const candidate = current as { code?: unknown; constraint?: unknown; cause?: unknown };
    if (typeof candidate.code === "string") {
      return {
        code: candidate.code,
        constraint: typeof candidate.constraint === "string" ? candidate.constraint : undefined,
      };
    }
    current = candidate.cause;
  }
  return null;
}

export function isDuplicateAsnNumberError(error: unknown): boolean {
  const pgError = unwrapPgError(error);
  if (!pgError) {
    return false;
  }
  return (
    pgError.code === "23505" &&
    (!pgError.constraint || pgError.constraint === "uq_asns_warehouse_asn_number")
  );
}
