import { type AppError, createAppError, err, ok, type Result } from "@/shared/errors";
import { isValidUuid } from "@/shared/ids";
import {
  buildDeterministicSandboxBaseline,
  SANDBOX_AGE_NUDGE_THRESHOLD_DAYS,
  SANDBOX_RESET_SHORT_COOLDOWN_SECONDS,
  type SandboxBaselineSummary,
  sandboxNotSandboxWarehouseError,
  sandboxOwnerRequiredError,
  sandboxProvisionFailedError,
  sandboxResetCooldownActiveError,
  sandboxResetFailedError,
  sandboxResetInProgressError,
} from "../domain";
import type { SandboxPorts, SandboxWarehouseRow } from "./ports";

export interface SandboxStatusDto {
  readonly exists: boolean;
  readonly warehouse: SandboxWarehouseRow | null;
}

export interface ProvisionSandboxResultDto {
  readonly created: boolean;
  readonly warehouse: SandboxWarehouseRow;
  readonly initialActiveRole: "warehouse_manager";
  readonly unrestrictedRoleSwitcher: true;
  readonly redirectPath: string;
  readonly baselineSummary: SandboxBaselineSummary | null;
  readonly reconciliation: { readonly ledgerDiscrepancyCount: number } | null;
}

export interface SandboxResetPreflightDto {
  readonly warehouseId: string;
  readonly warehouseName: string;
  readonly sandboxSeededAt: string | null;
  readonly ageDays: number;
  readonly ageNudgeThresholdDays: number;
  readonly requiresVerbatimName: false;
  readonly activeWorkWarning: {
    readonly hasActiveTask: boolean;
    readonly activeCartItemCount: number;
  };
  readonly isResetInProgress: boolean;
  readonly cooldown: {
    readonly allowed: boolean;
    readonly retryAfterSeconds: number;
    readonly cooldownSeconds: number;
  };
}

export interface SandboxResetResultDto {
  readonly warehouse: SandboxWarehouseRow;
  readonly activeRole: "warehouse_manager";
  readonly clearActiveWorkBanner: true;
  readonly clearClientCache: true;
  readonly redirectPath: string;
  readonly baselineSummary: SandboxBaselineSummary;
  readonly reconciliation: { readonly ledgerDiscrepancyCount: number };
  readonly cooldown: {
    readonly cooldownSeconds: number;
  };
}

function computeAgeDays(warehouse: SandboxWarehouseRow, now: Date): number {
  const reference = warehouse.sandboxSeededAt ?? warehouse.createdAt;
  return Math.max(0, Math.floor((now.getTime() - reference.getTime()) / 86_400_000));
}

export function createSandboxUseCases(ports: SandboxPorts) {
  return {
    async getCurrentSandboxStatus(userId: string): Promise<Result<SandboxStatusDto, AppError>> {
      if (!isValidUuid(userId)) {
        return err(createAppError("UNAUTHORIZED", "Authentication required."));
      }
      const warehouse = await ports.findSandboxByOwner(userId);
      return ok({
        exists: warehouse !== null,
        warehouse,
      });
    },

    async provisionSandboxWarehouse(
      userId: string,
      locale = "uk",
    ): Promise<Result<ProvisionSandboxResultDto, AppError>> {
      if (!isValidUuid(userId)) {
        return err(createAppError("UNAUTHORIZED", "Authentication required."));
      }
      const now = ports.now();
      const candidateWarehouseId = ports.generateId();

      const outcome = await ports.withTransaction<ProvisionSandboxResultDto>(async (tx) => {
        const createdRow = await ports.createSandboxWarehouseRowInTx(tx, {
          warehouseId: candidateWarehouseId,
          ownerId: userId,
          name: "Sandbox Warehouse",
          timezone: "Europe/Kyiv",
          now,
        });

        if (!createdRow.created) {
          return ok({
            created: false,
            warehouse: createdRow.warehouse,
            initialActiveRole: "warehouse_manager",
            unrestrictedRoleSwitcher: true,
            redirectPath: `/${locale}/w/${createdRow.warehouse.id}`,
            baselineSummary: null,
            reconciliation: null,
          });
        }

        const baseline = buildDeterministicSandboxBaseline(createdRow.warehouse.id, userId, now);
        const reconciliation = await ports.seedBaselineInTx(tx, baseline);
        if (reconciliation.ledgerDiscrepancyCount > 0) {
          return err(sandboxProvisionFailedError());
        }

        return ok({
          created: true,
          warehouse: {
            ...createdRow.warehouse,
            sandboxSeededAt: now,
          },
          initialActiveRole: "warehouse_manager",
          unrestrictedRoleSwitcher: true,
          redirectPath: `/${locale}/w/${createdRow.warehouse.id}`,
          baselineSummary: baseline.summary,
          reconciliation,
        });
      });

      if (outcome.ok) {
        await ports.updateLastVisitedWarehouse(userId, outcome.value.warehouse.id);
      }
      return outcome;
    },

    async getSandboxResetPreflight(
      userId: string,
      warehouseId: string,
    ): Promise<Result<SandboxResetPreflightDto, AppError>> {
      if (!isValidUuid(userId)) {
        return err(createAppError("UNAUTHORIZED", "Authentication required."));
      }
      if (!isValidUuid(warehouseId)) {
        return err(createAppError("NOT_FOUND", "Warehouse not found."));
      }
      const now = ports.now();
      const cooldown = await ports.checkResetCooldown(userId, now);

      return ports.withTransaction<SandboxResetPreflightDto>(async (tx) => {
        const found = await ports.findWarehouseAndMembershipInTx(tx, warehouseId, userId);
        if (!found) {
          return err(createAppError("NOT_FOUND", "Warehouse not found."));
        }
        if (!found.membership.isOwner) {
          return err(sandboxOwnerRequiredError());
        }
        if (!found.warehouse.isSandbox) {
          return err(sandboxNotSandboxWarehouseError());
        }

        const activeWorkWarning = await ports.inspectOwnerActiveWorkInTx(tx, warehouseId, userId);

        return ok({
          warehouseId: found.warehouse.id,
          warehouseName: found.warehouse.name,
          sandboxSeededAt: found.warehouse.sandboxSeededAt?.toISOString() ?? null,
          ageDays: computeAgeDays(found.warehouse, now),
          ageNudgeThresholdDays: SANDBOX_AGE_NUDGE_THRESHOLD_DAYS,
          requiresVerbatimName: false,
          activeWorkWarning,
          isResetInProgress: false,
          cooldown: {
            allowed: cooldown.allowed,
            retryAfterSeconds: cooldown.retryAfterSeconds,
            cooldownSeconds: SANDBOX_RESET_SHORT_COOLDOWN_SECONDS,
          },
        });
      });
    },

    async resetSandboxWarehouse(
      userId: string,
      warehouseId: string,
      locale = "uk",
    ): Promise<Result<SandboxResetResultDto, AppError>> {
      if (!isValidUuid(userId)) {
        return err(createAppError("UNAUTHORIZED", "Authentication required."));
      }
      if (!isValidUuid(warehouseId)) {
        return err(createAppError("NOT_FOUND", "Warehouse not found."));
      }

      const now = ports.now();
      const cooldown = await ports.checkResetCooldown(userId, now);
      if (!cooldown.allowed) {
        return err(sandboxResetCooldownActiveError(cooldown.retryAfterSeconds));
      }

      return ports.withTransaction<SandboxResetResultDto>(async (tx) => {
        const found = await ports.findWarehouseAndMembershipInTx(tx, warehouseId, userId);
        if (!found) {
          return err(createAppError("NOT_FOUND", "Warehouse not found."));
        }
        if (!found.membership.isOwner) {
          return err(sandboxOwnerRequiredError());
        }
        if (!found.warehouse.isSandbox) {
          return err(sandboxNotSandboxWarehouseError());
        }

        const acquired = await ports.tryAcquireExclusiveLockInTx(tx, warehouseId);
        if (!acquired) {
          return err(sandboxResetInProgressError());
        }

        await ports.wipeOperationalDataInTx(tx, warehouseId);
        const baseline = buildDeterministicSandboxBaseline(warehouseId, userId, now);
        const reconciliation = await ports.seedBaselineInTx(tx, baseline);
        if (reconciliation.ledgerDiscrepancyCount > 0) {
          return err(sandboxResetFailedError());
        }

        await ports.recordResetCommitInTx(tx, userId, now);

        return ok({
          warehouse: {
            ...found.warehouse,
            sandboxSeededAt: now,
          },
          activeRole: "warehouse_manager",
          clearActiveWorkBanner: true,
          clearClientCache: true,
          redirectPath: `/${locale}/w/${warehouseId}`,
          baselineSummary: baseline.summary,
          reconciliation,
          cooldown: {
            cooldownSeconds: SANDBOX_RESET_SHORT_COOLDOWN_SECONDS,
          },
        });
      });
    },
  };
}
