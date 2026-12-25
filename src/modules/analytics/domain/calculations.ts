import type { AllowedDeadStockDays, AllowedPeriodDays } from "./constants";
import type {
  AbcClassificationItem,
  AbcClassificationResult,
  CycleCountAccuracyResult,
  DailyFlowPoint,
  DailyFlowSeriesResult,
  DeadStockLotItem,
  DeadStockResult,
  ShrinkageAndSurplusResult,
  ShrinkageReasonBreakdown,
  ZoneFillRateItem,
} from "./types";

export interface ZoneFillRateInput {
  readonly zoneId: string;
  readonly zoneCode: string;
  readonly zoneDisplayName: string;
  readonly activeStorageBinCount: number;
  readonly occupiedStorageBinCount: number;
  readonly softFrozenBinCount: number;
}

export function computeZoneFillRates(
  zones: readonly ZoneFillRateInput[],
): readonly ZoneFillRateItem[] {
  return zones.map((zone) => ({
    ...zone,
    fillRatePercent:
      zone.activeStorageBinCount === 0
        ? null
        : Math.round((zone.occupiedStorageBinCount / zone.activeStorageBinCount) * 1000) / 10,
  }));
}

export interface AbcSkuVolumeInput {
  readonly skuId: string;
  readonly skuCode: string;
  readonly skuName: string;
  readonly dispatchedQuantity: number;
}

export function computeAbcClassification(
  skuVolumes: readonly AbcSkuVolumeInput[],
  zeroVolumeActiveSkuCount: number,
  baseUom: string | null = null,
): AbcClassificationResult {
  const positive = skuVolumes
    .filter((item) => item.dispatchedQuantity > 0)
    .sort((left, right) => {
      if (right.dispatchedQuantity !== left.dispatchedQuantity) {
        return right.dispatchedQuantity - left.dispatchedQuantity;
      }
      return left.skuCode.localeCompare(right.skuCode);
    });

  const totalDispatchedQuantity = positive.reduce((sum, item) => sum + item.dispatchedQuantity, 0);
  if (totalDispatchedQuantity <= 0 || positive.length === 0) {
    return {
      baseUom,
      hasShippedVolume: false,
      totalDispatchedQuantity: 0,
      zeroVolumeActiveSkuCount,
      totalActiveSkuCount: zeroVolumeActiveSkuCount,
      classCounts: { a: 0, b: 0, c: 0 },
      items: [],
    };
  }

  let runningSum = 0;
  let crossed80 = false;
  let crossed95 = false;
  const classCounts = { a: 0, b: 0, c: 0 };

  const items: AbcClassificationItem[] = positive.map((item) => {
    const sharePercent =
      Math.round((item.dispatchedQuantity / totalDispatchedQuantity) * 1000) / 10;
    runningSum += item.dispatchedQuantity;
    const cumulativeSharePercent = Math.round((runningSum / totalDispatchedQuantity) * 1000) / 10;

    let classification: "A" | "B" | "C";
    if (!crossed80) {
      classification = "A";
      classCounts.a += 1;
      if (runningSum / totalDispatchedQuantity >= 0.8) {
        crossed80 = true;
      }
    } else if (!crossed95) {
      classification = "B";
      classCounts.b += 1;
      if (runningSum / totalDispatchedQuantity >= 0.95) {
        crossed95 = true;
      }
    } else {
      classification = "C";
      classCounts.c += 1;
    }

    return {
      skuId: item.skuId,
      skuCode: item.skuCode,
      skuName: item.skuName,
      dispatchedQuantity: item.dispatchedQuantity,
      sharePercent,
      cumulativeSharePercent,
      classification,
    };
  });

  return {
    baseUom,
    hasShippedVolume: true,
    totalDispatchedQuantity,
    zeroVolumeActiveSkuCount,
    totalActiveSkuCount: positive.length + zeroVolumeActiveSkuCount,
    classCounts,
    items,
  };
}

export interface DeadStockCandidateInput {
  readonly skuId: string;
  readonly skuCode: string;
  readonly skuName: string;
  readonly baseUom: string;
  readonly batchId: string | null;
  readonly batchCode: string | null;
  readonly expiryDate: string | null;
  readonly binId: string;
  readonly canonicalAddress: string;
  readonly quantityOnHand: number;
  readonly earliestReceiptAt: Date;
  readonly isBatchHold: boolean;
  readonly hadOutboundInWindow?: boolean;
}

export function formatCalendarDayInTimezone(date: Date, timezone: string): string {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return formatter.format(date);
}

function parseCalendarDayUtcMs(day: string): number {
  const [yearPart, monthPart, dayPart] = day.split("-");
  const year = Number(yearPart ?? "1970");
  const month = Number(monthPart ?? "1");
  const dayNumber = Number(dayPart ?? "1");
  return Date.UTC(year, month - 1, dayNumber);
}

export function diffCalendarDays(startDay: string, endDay: string): number {
  return Math.round((parseCalendarDayUtcMs(endDay) - parseCalendarDayUtcMs(startDay)) / 86_400_000);
}

function addCalendarDays(day: string, delta: number): string {
  const target = new Date(parseCalendarDayUtcMs(day) + delta * 86_400_000);
  return target.toISOString().slice(0, 10);
}

/**
 * Computes the UTC instant corresponding to 00:00:00 local midnight in `timezone`
 * `offsetDays` before `now`'s local calendar day.
 */
export function startOfCalendarDayInTimezone(now: Date, timezone: string, offsetDays = 0): Date {
  const targetDay = addCalendarDays(formatCalendarDayInTimezone(now, timezone), -offsetDays);
  const [yearStr, monthStr, dayStr] = targetDay.split("-");
  const utcGuess = Date.UTC(Number(yearStr), Number(monthStr) - 1, Number(dayStr), 0, 0, 0);
  const tzParts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    hour12: false,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  })
    .formatToParts(new Date(utcGuess))
    .reduce<Record<string, number>>((acc, part) => {
      if (part.type !== "literal") {
        acc[part.type] = Number(part.value);
      }
      return acc;
    }, {});
  const hour = tzParts.hour === 24 ? 0 : (tzParts.hour ?? 0);
  const renderedUtc = Date.UTC(
    tzParts.year ?? Number(yearStr),
    (tzParts.month ?? Number(monthStr)) - 1,
    tzParts.day ?? Number(dayStr),
    hour,
    tzParts.minute ?? 0,
    tzParts.second ?? 0,
  );
  const offsetMs = renderedUtc - utcGuess;
  return new Date(utcGuess - offsetMs);
}

export function splitDeadStockLots(
  candidates: readonly DeadStockCandidateInput[],
  thresholdDays: AllowedDeadStockDays,
  timezone: string,
  now: Date = new Date(),
): DeadStockResult {
  const todayDay = formatCalendarDayInTimezone(now, timezone);
  const actionableLots: DeadStockLotItem[] = [];
  const excludedLots: DeadStockLotItem[] = [];

  for (const lot of candidates) {
    if (lot.hadOutboundInWindow) {
      continue;
    }
    const receiptDay = formatCalendarDayInTimezone(lot.earliestReceiptAt, timezone);
    const ageDays = Math.max(0, diffCalendarDays(receiptDay, todayDay));
    if (ageDays < thresholdDays) {
      continue;
    }

    const isExpired = lot.expiryDate !== null && lot.expiryDate <= todayDay;
    const mapped: DeadStockLotItem = {
      skuId: lot.skuId,
      skuCode: lot.skuCode,
      skuName: lot.skuName,
      baseUom: lot.baseUom,
      batchId: lot.batchId,
      batchNumber: lot.batchCode,
      expiryDate: lot.expiryDate,
      binId: lot.binId,
      binCanonicalAddress: lot.canonicalAddress,
      quantityOnHand: lot.quantityOnHand,
      earliestReceiptAt: lot.earliestReceiptAt.toISOString(),
      ageDays,
      isBatchOnHold: lot.isBatchHold,
      isExpired,
    };

    if (lot.isBatchHold || isExpired) {
      excludedLots.push(mapped);
    } else {
      actionableLots.push(mapped);
    }
  }

  return {
    thresholdDays,
    actionableLotCount: actionableLots.length,
    excludedHeldOrExpiredLotCount: excludedLots.length,
    actionableLots,
    excludedLots,
  };
}

export interface DailyFlowBucketInput {
  readonly day: string;
  readonly inboundQuantity: number;
  readonly outboundQuantity: number;
  readonly returnToSupplierQuantity: number;
}

export function buildContinuousDailyFlowSeries(
  periodDays: AllowedPeriodDays,
  timezone: string,
  now: Date,
  buckets: readonly DailyFlowBucketInput[],
  baseUom: string | null = null,
): DailyFlowSeriesResult {
  const todayDay = formatCalendarDayInTimezone(now, timezone);
  const bucketMap = new Map(buckets.map((bucket) => [bucket.day, bucket]));

  const points: DailyFlowPoint[] = [];
  let inboundSupplierReceiptQuantity = 0;
  let outboundDispatchQuantity = 0;
  let quarantineReturnToSupplierQuantity = 0;

  for (let offset = periodDays - 1; offset >= 0; offset--) {
    const date = addCalendarDays(todayDay, -offset);
    const found = bucketMap.get(date);
    const inbound = found?.inboundQuantity ?? 0;
    const outbound = found?.outboundQuantity ?? 0;
    const returns = found?.returnToSupplierQuantity ?? 0;

    inboundSupplierReceiptQuantity += inbound;
    outboundDispatchQuantity += outbound;
    quarantineReturnToSupplierQuantity += returns;

    points.push({
      date,
      isPartialCurrentDay: offset === 0,
      inboundSupplierReceiptQuantity: inbound,
      outboundDispatchQuantity: outbound,
      quarantineReturnToSupplierQuantity: returns,
    });
  }

  return {
    baseUom,
    timezone,
    totals: {
      inboundSupplierReceiptQuantity,
      outboundDispatchQuantity,
      quarantineReturnToSupplierQuantity,
    },
    points,
  };
}

export function computeHistorySpanDays(
  earliestRecordAt: Date,
  periodDays: number,
  deadStockDays: number,
  timezone: string,
  now: Date = new Date(),
): {
  readonly earliestRecordAt: string;
  readonly recordedCalendarDays: number;
  readonly isShortForPeriod: boolean;
  readonly isShortForDeadStock: boolean;
} {
  const earliestDay = formatCalendarDayInTimezone(earliestRecordAt, timezone);
  const todayDay = formatCalendarDayInTimezone(now, timezone);
  const recordedCalendarDays = Math.max(1, diffCalendarDays(earliestDay, todayDay) + 1);
  return {
    earliestRecordAt: earliestRecordAt.toISOString(),
    recordedCalendarDays,
    isShortForPeriod: recordedCalendarDays < periodDays,
    isShortForDeadStock: recordedCalendarDays < deadStockDays,
  };
}

export function computeCycleCountAccuracy(input: {
  readonly completedTaskCount: number;
  readonly exactMatchTaskCount: number;
  readonly unmatchedFindingTaskCount: number;
  readonly pendingReviewCount: number;
  readonly excludedCancelledTaskCount: number;
  readonly excludedRejectedAttemptCount: number;
}): CycleCountAccuracyResult {
  const varianceOrUnmatchedTaskCount = Math.max(
    0,
    input.completedTaskCount - input.exactMatchTaskCount,
  );
  return {
    completedTaskCount: input.completedTaskCount,
    exactMatchTaskCount: input.exactMatchTaskCount,
    varianceOrUnmatchedTaskCount,
    unmatchedFindingTaskCount: input.unmatchedFindingTaskCount,
    accuracyPercent:
      input.completedTaskCount === 0
        ? null
        : Math.round((input.exactMatchTaskCount / input.completedTaskCount) * 1000) / 10,
    pendingReviewCount: input.pendingReviewCount,
    excludedCancelledTaskCount: input.excludedCancelledTaskCount,
    excludedRejectedAttemptCount: input.excludedRejectedAttemptCount,
  };
}

export interface ShrinkageEntryInput {
  readonly reasonCode: string;
  readonly movementKind: string;
  readonly quantity: number;
  readonly isLoss: boolean;
}

export function summarizeShrinkageAndSurplus(
  entries: readonly ShrinkageEntryInput[],
  baseUom: string | null = null,
): ShrinkageAndSurplusResult {
  let totalWriteOffQuantity = 0;
  let quarantineScrapQuantity = 0;
  let otherWriteOffQuantity = 0;
  let totalSurplusQuantity = 0;
  let excludedOpeningBalanceQuantity = 0;

  const grouped = new Map<
    string,
    { reasonCode: string; direction: ShrinkageReasonBreakdown["direction"]; quantity: number }
  >();

  for (const entry of entries) {
    if (entry.movementKind === "opening_balance" || entry.reasonCode === "opening_balance") {
      excludedOpeningBalanceQuantity += entry.quantity;
      const key = "opening_balance:excluded_opening_balance";
      const existing = grouped.get(key);
      if (!existing) {
        grouped.set(key, {
          reasonCode: "opening_balance",
          direction: "excluded_opening_balance",
          quantity: entry.quantity,
        });
      } else {
        existing.quantity += entry.quantity;
      }
      continue;
    }

    const direction: ShrinkageReasonBreakdown["direction"] = entry.isLoss ? "write_off" : "surplus";
    if (entry.isLoss) {
      totalWriteOffQuantity += entry.quantity;
      if (entry.reasonCode === "quarantine_scrap") {
        quarantineScrapQuantity += entry.quantity;
      } else {
        otherWriteOffQuantity += entry.quantity;
      }
    } else {
      totalSurplusQuantity += entry.quantity;
    }

    const key = `${entry.reasonCode}:${direction}`;
    const existing = grouped.get(key);
    if (!existing) {
      grouped.set(key, {
        reasonCode: entry.reasonCode,
        direction,
        quantity: entry.quantity,
      });
    } else {
      existing.quantity += entry.quantity;
    }
  }

  return {
    baseUom,
    totalWriteOffQuantity,
    quarantineScrapQuantity,
    otherWriteOffQuantity,
    totalSurplusQuantity,
    excludedOpeningBalanceQuantity,
    byReasonCode: Array.from(grouped.values()),
  };
}
