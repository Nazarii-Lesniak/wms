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
  wipeOperationalDataInTx(tx: unknown, warehouseId: string): Promise<void>;
  seedBaselineInTx(
    tx: unknown,
    baseline: SandboxBaselinePlan,
  ): Promise<{ readonly ledgerDiscrepancyCount: number }>;
  inspectOwnerActiveWorkInTx(
    tx: unknown,
    warehouseId: string,
    ownerUserId: string,
  ): Promise<{ readonly hasActiveTask: boolean; readonly activeCartItemCount: number }>;
  checkResetCooldown(
    ownerUserId: string,
    now: Date,
  ): Promise<{ readonly allowed: boolean; readonly retryAfterSeconds: number }>;
  recordResetCommitInTx(tx: unknown, ownerUserId: string, now: Date): Promise<void>;
  updateLastVisitedWarehouse(userId: string, warehouseId: string): Promise<void>;
}
