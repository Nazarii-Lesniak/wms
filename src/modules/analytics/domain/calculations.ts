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
  ZoneFillRateItem,
} from "./types";

export interface ZoneFillRateInput {
  readonly zoneId: string;
  readonly zoneCode: string;
  readonly zoneName: string;
  readonly activeBinsCount: number;
  readonly occupiedBinsCount: number;
  readonly frozenBinsCount: number;
}

export function computeZoneFillRates(
  zones: readonly ZoneFillRateInput[],
): readonly ZoneFillRateItem[] {
  return zones.map((zone) => ({
    ...zone,
    fillRatePercent:
      zone.activeBinsCount === 0
        ? null
        : Math.round((zone.occupiedBinsCount / zone.activeBinsCount) * 1000) / 10,
  }));
}

export interface AbcSkuVolumeInput {
  readonly skuId: string;
  readonly skuCode: string;
  readonly skuName: string;
  readonly shippedQuantity: number;
}

export function computeAbcClassification(
  skuVolumes: readonly AbcSkuVolumeInput[],
  zeroVolumeActiveSkusCount: number,
): AbcClassificationResult {
  const positive = skuVolumes
    .filter((item) => item.shippedQuantity > 0)
    .sort((left, right) => {
      if (right.shippedQuantity !== left.shippedQuantity) {
        return right.shippedQuantity - left.shippedQuantity;
      }
      return left.skuCode.localeCompare(right.skuCode);
    });

  const totalShippedQuantity = positive.reduce((sum, item) => sum + item.shippedQuantity, 0);
  if (totalShippedQuantity <= 0 || positive.length === 0) {
    return {
      hasShippedVolume: false,
      totalShippedQuantity: 0,
      zeroVolumeActiveSkusCount,
      items: [],
    };
  }

  let runningSum = 0;
  let crossed80 = false;
  let crossed95 = false;

  const items: AbcClassificationItem[] = positive.map((item) => {
    const sharePercent = Math.round((item.shippedQuantity / totalShippedQuantity) * 1000) / 10;
    runningSum += item.shippedQuantity;
    const cumulativePercent = Math.round((runningSum / totalShippedQuantity) * 1000) / 10;

    let abcClass: "A" | "B" | "C";
    if (!crossed80) {
      abcClass = "A";
      if (runningSum / totalShippedQuantity >= 0.8) {
        crossed80 = true;
      }
    } else if (!crossed95) {
      abcClass = "B";
      if (runningSum / totalShippedQuantity >= 0.95) {
        crossed95 = true;
      }
    } else {
      abcClass = "C";
    }

    return {
      skuId: item.skuId,
      skuCode: item.skuCode,
      skuName: item.skuName,
      shippedQuantity: item.shippedQuantity,
      sharePercent,
      cumulativePercent,
      abcClass,
    };
  });

  return {
    hasShippedVolume: true,
    totalShippedQuantity,
    zeroVolumeActiveSkusCount,
    items,
  };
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

function parseIsoDayUtcNoon(isoDay: string): Date {
  return new Date(`${isoDay}T12:00:00.000Z`);
}

function diffCalendarDays(earlierDay: string, laterDay: string): number {
  const ms = parseIsoDayUtcNoon(laterDay).getTime() - parseIsoDayUtcNoon(earlierDay).getTime();
  return Math.round(ms / 86_400_000);
}

function addCalendarDays(isoDay: string, deltaDays: number): string {
  const shifted = new Date(parseIsoDayUtcNoon(isoDay).getTime() + deltaDays * 86_400_000);
  return shifted.toISOString().slice(0, 10);
}

export interface DeadStockLotInput {
  readonly skuId: string;
  readonly skuCode: string;
  readonly skuName: string;
  readonly baseUom: string;
  readonly batchId: string | null;
  readonly batchCode: string | null;
  readonly binId: string;
  readonly canonicalAddress: string;
  readonly quantityOnHand: number;
  readonly earliestReceiptAt: Date;
  readonly isBatchHold: boolean;
  readonly expiryDate: string | null;
  readonly hadOutboundInWindow: boolean;
}

export function splitDeadStockLots(
  lots: readonly DeadStockLotInput[],
  thresholdDays: AllowedDeadStockDays,
  timezone: string,
  now: Date = new Date(),
): DeadStockResult {
  const todayDay = formatCalendarDayInTimezone(now, timezone);
  const actionableLots: DeadStockLotItem[] = [];
  const heldOrExpiredLots: DeadStockLotItem[] = [];

  for (const lot of lots) {
    if (lot.quantityOnHand <= 0 || lot.hadOutboundInWindow) {
      continue;
    }
    const receiptDay = formatCalendarDayInTimezone(lot.earliestReceiptAt, timezone);
    const ageDays = diffCalendarDays(receiptDay, todayDay);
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
      batchCode: lot.batchCode,
      binId: lot.binId,
      canonicalAddress: lot.canonicalAddress,
      quantityOnHand: lot.quantityOnHand,
      ageDays,
      isBatchHold: lot.isBatchHold,
      isExpired,
    };

    if (lot.isBatchHold || isExpired) {
      heldOrExpiredLots.push(mapped);
    } else {
      actionableLots.push(mapped);
    }
  }

  return {
    thresholdDays,
    actionableCount: actionableLots.length,
    actionableLots,
    heldOrExpiredCount: heldOrExpiredLots.length,
    heldOrExpiredLots,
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
): DailyFlowSeriesResult {
  const todayDay = formatCalendarDayInTimezone(now, timezone);
  const bucketMap = new Map(buckets.map((bucket) => [bucket.day, bucket]));

  const days: DailyFlowPoint[] = [];
  let totalInboundQuantity = 0;
  let totalOutboundQuantity = 0;
  let totalReturnToSupplierQuantity = 0;

  for (let offset = periodDays - 1; offset >= 0; offset--) {
    const day = addCalendarDays(todayDay, -offset);
    const found = bucketMap.get(day);
    const inboundQuantity = found?.inboundQuantity ?? 0;
    const outboundQuantity = found?.outboundQuantity ?? 0;
    const returnToSupplierQuantity = found?.returnToSupplierQuantity ?? 0;

    totalInboundQuantity += inboundQuantity;
    totalOutboundQuantity += outboundQuantity;
    totalReturnToSupplierQuantity += returnToSupplierQuantity;

    days.push({
      day,
      inboundQuantity,
      outboundQuantity,
      returnToSupplierQuantity,
      isPartialToday: offset === 0,
    });
  }

  return {
    periodDays,
    timezone,
    days,
    totalInboundQuantity,
    totalOutboundQuantity,
    totalReturnToSupplierQuantity,
  };
}

export function computeHistorySpanDays(
  earliestRecordAt: Date,
  selectedWindowDays: number,
  timezone: string,
  now: Date = new Date(),
): { readonly recordedDays: number; readonly isShortHistory: boolean } {
  const earliestDay = formatCalendarDayInTimezone(earliestRecordAt, timezone);
  const todayDay = formatCalendarDayInTimezone(now, timezone);
  const recordedDays = Math.max(1, diffCalendarDays(earliestDay, todayDay) + 1);
  return {
    recordedDays,
    isShortHistory: recordedDays < selectedWindowDays,
  };
}

export function computeCycleCountAccuracy(input: {
  readonly completedTasksCount: number;
  readonly accurateTasksCount: number;
  readonly pendingReviewCount: number;
  readonly selfApprovedCount: number;
}): CycleCountAccuracyResult {
  return {
    completedTasksCount: input.completedTasksCount,
    accurateTasksCount: input.accurateTasksCount,
    accuracyPercent:
      input.completedTasksCount === 0
        ? null
        : Math.round((input.accurateTasksCount / input.completedTasksCount) * 1000) / 10,
    pendingReviewCount: input.pendingReviewCount,
    selfApprovedCount: input.selfApprovedCount,
  };
}

export interface ShrinkageEntryInput {
  readonly reasonCode: string;
  readonly movementKind: string;
  readonly quantity: number;
  readonly isLoss: boolean;
  readonly isSelfApproved: boolean;
}

export function summarizeShrinkageAndSurplus(
  entries: readonly ShrinkageEntryInput[],
): ShrinkageAndSurplusResult {
  let totalWriteOffQuantity = 0;
  let quarantineWriteOffQuantity = 0;
  let totalSurplusQuantity = 0;
  let selfApprovedCount = 0;

  const grouped = new Map<
    string,
    {
      reasonCode: string;
      movementKind: string;
      isLoss: boolean;
      quantity: number;
      selfApprovedCount: number;
    }
  >();

  for (const entry of entries) {
    if (entry.movementKind === "opening_balance" || entry.reasonCode === "opening_balance") {
      continue;
    }

    if (entry.isLoss) {
      totalWriteOffQuantity += entry.quantity;
      if (entry.movementKind === "quarantine_scrap") {
        quarantineWriteOffQuantity += entry.quantity;
      }
    } else {
      totalSurplusQuantity += entry.quantity;
    }

    if (entry.isSelfApproved) {
      selfApprovedCount += 1;
    }

    const key = `${entry.movementKind}:${entry.reasonCode}:${entry.isLoss ? "loss" : "surplus"}`;
    const existing = grouped.get(key);
    if (!existing) {
      grouped.set(key, {
        reasonCode: entry.reasonCode,
        movementKind: entry.movementKind,
        isLoss: entry.isLoss,
        quantity: entry.quantity,
        selfApprovedCount: entry.isSelfApproved ? 1 : 0,
      });
    } else {
      existing.quantity += entry.quantity;
      if (entry.isSelfApproved) {
        existing.selfApprovedCount += 1;
      }
    }
  }

  return {
    totalWriteOffQuantity,
    quarantineWriteOffQuantity,
    totalSurplusQuantity,
    selfApprovedCount,
    byReasonCode: Array.from(grouped.values()),
  };
}
