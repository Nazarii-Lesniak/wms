import { err, ok, type Result } from "@/shared/errors";
import {
  ALLOWED_DEAD_STOCK_DAYS,
  ALLOWED_PERIOD_DAYS,
  type AllowedDeadStockDays,
  type AllowedPeriodDays,
} from "./constants";
import { analyticsUnsupportedFilterError } from "./errors";

export interface DashboardFilterInput {
  readonly periodDays?: unknown;
  readonly deadStockDays?: unknown;
  readonly baseUom?: unknown;
  readonly availableUoms: readonly string[];
}

export interface ValidatedDashboardFilters {
  readonly periodDays: AllowedPeriodDays;
  readonly deadStockDays: AllowedDeadStockDays;
  readonly baseUom: string;
}

export interface BaseUomSkuCount {
  readonly baseUom: string;
  readonly activeSkuCount: number;
}

export function pickDefaultBaseUom(counts: readonly BaseUomSkuCount[]): string {
  if (counts.length === 0) {
    return "piece";
  }
  const sorted = [...counts].sort((left, right) => {
    if (right.activeSkuCount !== left.activeSkuCount) {
      return right.activeSkuCount - left.activeSkuCount;
    }
    return left.baseUom.localeCompare(right.baseUom);
  });
  return sorted[0]?.baseUom ?? "piece";
}

export function parseDashboardFilters(
  input: DashboardFilterInput,
): Result<ValidatedDashboardFilters> {
  const rawPeriod = input.periodDays ?? 30;
  const parsedPeriod = typeof rawPeriod === "string" ? Number(rawPeriod) : rawPeriod;
  if (
    typeof parsedPeriod !== "number" ||
    !Number.isInteger(parsedPeriod) ||
    !(ALLOWED_PERIOD_DAYS as readonly number[]).includes(parsedPeriod)
  ) {
    return err(analyticsUnsupportedFilterError("periodDays"));
  }

  const rawDeadStock = input.deadStockDays ?? 30;
  const parsedDeadStock = typeof rawDeadStock === "string" ? Number(rawDeadStock) : rawDeadStock;
  if (
    typeof parsedDeadStock !== "number" ||
    !Number.isInteger(parsedDeadStock) ||
    !(ALLOWED_DEAD_STOCK_DAYS as readonly number[]).includes(parsedDeadStock)
  ) {
    return err(analyticsUnsupportedFilterError("deadStockDays"));
  }

  const resolvedUom =
    input.baseUom === undefined || input.baseUom === null || input.baseUom === ""
      ? (input.availableUoms[0] ?? "piece")
      : String(input.baseUom);

  if (input.availableUoms.length > 0 && !input.availableUoms.includes(resolvedUom)) {
    return err(
      analyticsUnsupportedFilterError(
        "baseUom",
        `Unsupported Base UoM filter "${resolvedUom}" for this warehouse.`,
      ),
    );
  }

  return ok({
    periodDays: parsedPeriod as AllowedPeriodDays,
    deadStockDays: parsedDeadStock as AllowedDeadStockDays,
    baseUom: resolvedUom,
  });
}
