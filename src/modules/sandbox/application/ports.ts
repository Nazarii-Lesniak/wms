import type { AppError, Result } from "@/shared/errors";
import type { SandboxBaselinePlan } from "../domain";

export interface SandboxWarehouseRow {
  readonly id: string;
  readonly ownerId: string;
  readonly name: string;
  readonly timezone: string;
  readonly isSandbox: boolean;
  readonly sandboxSeededAt: Date | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface SandboxReconciliationDto {
  readonly ledgerDiscrepancyCount: number;
  readonly ownerInProgressTaskCount: number;
  readonly frozenBinsMissingHoldCount: number;
  readonly openPutawayTasksMissingCommitmentCount: number;
}

export interface SandboxActiveWorkWarningDto {
  readonly hasActiveInProgressTask: boolean;
  readonly activeTaskId: string | null;
  readonly activeTaskType: "putaway" | "pick" | "putback" | "blind_recount" | null;
  readonly hasNonEmptyCart: boolean;
  readonly cartItemCount: number;
}

export interface SandboxCooldownCheckDto {
  readonly canResetNow: boolean;
  readonly shortCooldownSeconds: number;
  readonly shortCooldownRemainingSeconds: number;
  readonly dailyResetsLimit: number;
  readonly dailyResetsUsed: number;
  readonly dailyResetsRemaining: number;
  readonly retryAfterSeconds: number;
  readonly triggeringScope: "sandbox_reset_short" | "sandbox_reset_daily" | null;
}

export interface SandboxPorts {
  now(): Date;
  generateId(): string;
  withTransaction<TResult>(
    fn: (tx: unknown) => Promise<Result<TResult, AppError>>,
  ): Promise<Result<TResult, AppError>>;
  findSandboxByOwner(ownerUserId: string): Promise<SandboxWarehouseRow | null>;
  findWarehouseAndMembershipInTx(
    tx: unknown,
    warehouseId: string,
    userId: string,
  ): Promise<{
    readonly warehouse: SandboxWarehouseRow;
    readonly membership: { readonly isOwner: boolean; readonly activeRole: string };
  } | null>;
  createSandboxWarehouseRowInTx(
    tx: unknown,
    input: {
      readonly warehouseId: string;
      readonly ownerId: string;
      readonly name: string;
      readonly timezone: string;
      readonly now: Date;
    },
  ): Promise<{ readonly created: boolean; readonly warehouse: SandboxWarehouseRow }>;
  tryAcquireExclusiveLockInTx(tx: unknown, warehouseId: string): Promise<boolean>;
  isResetLockedInTx(tx: unknown, warehouseId: string): Promise<boolean>;
  wipeOperationalDataInTx(tx: unknown, warehouseId: string): Promise<void>;
  seedBaselineInTx(tx: unknown, baseline: SandboxBaselinePlan): Promise<SandboxReconciliationDto>;
  inspectOwnerActiveWorkInTx(
    tx: unknown,
    warehouseId: string,
    ownerUserId: string,
  ): Promise<SandboxActiveWorkWarningDto>;
  checkResetCooldown(tx: unknown, ownerUserId: string, now: Date): Promise<SandboxCooldownCheckDto>;
  recordResetCommitInTx(tx: unknown, ownerUserId: string, now: Date): Promise<void>;
  updateLastVisitedWarehouse(userId: string, warehouseId: string): Promise<void>;
}
