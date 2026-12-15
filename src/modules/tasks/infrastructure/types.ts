import type { DatabaseTransaction } from "@/shared/db/transaction";
import type {
  PutawayOverrideReasonCode,
  PutawayReclaimReasonCode,
  WarehouseTaskOrigin,
  WarehouseTaskStatus,
  WarehouseTaskType,
} from "../domain";

export function toDrizzleTransaction(transaction: unknown): DatabaseTransaction {
  return transaction as DatabaseTransaction;
}

export const TASK_CURSOR_DEFAULT_LIMIT = 50;
export const TASK_CURSOR_MAX_LIMIT = 100;

export function clampTaskCursorLimit(limit: number | undefined): number {
  if (limit === undefined || !Number.isFinite(limit)) {
    return TASK_CURSOR_DEFAULT_LIMIT;
  }
  return Math.max(1, Math.min(TASK_CURSOR_MAX_LIMIT, Math.trunc(limit)));
}

export function isSingleActiveTaskViolation(error: unknown): boolean {
  if (typeof error !== "object" || error === null) {
    return false;
  }
  const pgError = error as { readonly code?: string; readonly constraint?: string };
  return (
    pgError.code === "23505" && pgError.constraint === "uq_warehouse_tasks_single_active_per_worker"
  );
}

export interface TaskCursorPage<TItem> {
  readonly items: readonly TItem[];
  readonly hasNext: boolean;
  readonly nextCursor: string | null;
}

export interface WarehouseTaskEntity {
  readonly id: string;
  readonly warehouseId: string;
  readonly taskType: WarehouseTaskType;
  readonly status: WarehouseTaskStatus;
  readonly needsTargetBin: boolean;
  readonly sourceOrigin: WarehouseTaskOrigin;
  readonly sourceReceiptBatchId: string | null;
  readonly sourceDispositionId: string | null;
  readonly sourceBinId: string;
  readonly targetBinId: string | null;
  readonly expectedCommitmentId: string | null;
  readonly skuId: string;
  readonly batchId: string | null;
  readonly qualityStatus: "good";
  readonly quantity: number;
  readonly assignedToUserId: string | null;
  readonly claimedAt: Date | null;
  readonly pickedUpAt: Date | null;
  readonly completedAt: Date | null;
  readonly overrideReasonCode: PutawayOverrideReasonCode | null;
  readonly overrideReasonExplanation: string | null;
  readonly lastReclaimedByUserId: string | null;
  readonly lastReclaimedAt: Date | null;
  readonly lastReclaimReasonCode: PutawayReclaimReasonCode | null;
  readonly lastReclaimReasonExplanation: string | null;
  readonly createdByUserId: string;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}
