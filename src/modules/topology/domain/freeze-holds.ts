export const HOLD_ORIGINS = ["manual", "short_pick", "cycle_count"] as const;
export type HoldOrigin = (typeof HOLD_ORIGINS)[number];

export const FREEZE_HOLD_RELEASE_MODES = ["manual_only", "full_unblock"] as const;
export type FreezeHoldReleaseMode = (typeof FREEZE_HOLD_RELEASE_MODES)[number];

export interface BinFreezeHoldDto {
  readonly id: string;
  readonly warehouseId: string;
  readonly binId: string;
  readonly holdOrigin: HoldOrigin;
  readonly reasonCode: string;
  readonly note: string | null;
  readonly isActive: boolean;
  readonly placedByUserId: string | null;
  readonly placedAt: Date;
  readonly releasedByUserId: string | null;
  readonly releasedAt: Date | null;
  readonly releaseReasonCode: string | null;
  readonly releaseNote: string | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface BinFreezeHoldsResponse {
  readonly binId: string;
  readonly isFrozen: boolean;
  readonly activeRecountTaskId: string | null;
  readonly pendingAdjustmentId: string | null;
  readonly holds: readonly BinFreezeHoldDto[];
}

export interface BinFreezeHoldMutationResult {
  readonly hold: BinFreezeHoldDto;
  readonly isFrozen: boolean;
  readonly remainingActiveHoldOrigins: readonly HoldOrigin[];
}
