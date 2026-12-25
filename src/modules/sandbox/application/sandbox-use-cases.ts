import { type AppError, createAppError, err, ok, type Result } from "@/shared/errors";
import { isValidUuid } from "@/shared/ids";
import {
  buildDeterministicSandboxBaseline,
  SANDBOX_AGE_NUDGE_THRESHOLD_DAYS,
  SANDBOX_RESET_DAILY_LIMIT,
  SANDBOX_RESET_SHORT_COOLDOWN_SECONDS,
  type SandboxBaselineSummary,
  sandboxNotSandboxWarehouseError,
  sandboxOwnerRequiredError,
  sandboxProvisionFailedError,
  sandboxResetCooldownActiveError,
  sandboxResetFailedError,
  sandboxResetInProgressError,
} from "../domain";
import type {
  SandboxActiveWorkWarningDto,
  SandboxCooldownCheckDto,
  SandboxPorts,
  SandboxReconciliationDto,
  SandboxWarehouseRow,
} from "./ports";

export interface SandboxWarehouseSummaryDto {
  readonly id: string;
  readonly name: string;
  readonly timezone: string;
  readonly isSandbox: true;
  readonly sandboxSeededAt: string | null;
  readonly ageDays: number;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface SandboxCooldownStatusDto {
  readonly canResetNow: boolean;
  readonly shortCooldownSeconds: number;
  readonly shortCooldownRemainingSeconds: number;
  readonly dailyResetsLimit: number;
  readonly dailyResetsUsed: number;
  readonly dailyResetsRemaining: number;
  readonly retryAfterSeconds: number;
}

export interface SandboxStatusDto {
  readonly exists: boolean;
  readonly warehouse: SandboxWarehouseSummaryDto | null;
}

export interface ProvisionSandboxResultDto {
  readonly created: boolean;
  readonly warehouse: SandboxWarehouseSummaryDto;
  readonly initialActiveRole: "warehouse_manager";
  readonly unrestrictedRoleSwitcher: true;
  readonly redirectPath: string;
  readonly baselineSummary: SandboxBaselineSummary | null;
  readonly reconciliation: SandboxReconciliationDto | null;
}

export interface SandboxResetPreflightDto {
  readonly warehouseId: string;
  readonly warehouseName: string;
  readonly sandboxSeededAt: string | null;
  readonly ageDays: number;
  readonly ageNudgeThresholdDays: number;
  readonly requiresVerbatimName: false;
  readonly activeWorkWarning: SandboxActiveWorkWarningDto;
  readonly isResetInProgress: boolean;
  readonly cooldown: SandboxCooldownStatusDto;
}

export interface SandboxResetResultDto {
  readonly warehouse: SandboxWarehouseSummaryDto;
  readonly activeRole: "warehouse_manager";
  readonly clearActiveWorkBanner: true;
  readonly clearClientCache: true;
  readonly redirectPath: string;
  readonly baselineSummary: SandboxBaselineSummary;
  readonly reconciliation: SandboxReconciliationDto;
  readonly cooldown: SandboxCooldownStatusDto;
}

function formatCalendarDayInTimezone(date: Date, timezone: string): string {
  try {
    const formatter = new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
    const parts = formatter.formatToParts(date);
    const year = parts.find((part) => part.type === "year")?.value ?? "1970";
    const month = parts.find((part) => part.type === "month")?.value ?? "01";
    const day = parts.find((part) => part.type === "day")?.value ?? "01";
    return `${year}-${month}-${day}`;
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

function computeAgeDays(warehouse: SandboxWarehouseRow, now: Date): number {
  const reference = warehouse.sandboxSeededAt ?? warehouse.createdAt;
  const startDay = formatCalendarDayInTimezone(reference, warehouse.timezone);
  const endDay = formatCalendarDayInTimezone(now, warehouse.timezone);
  const startUtc = Date.parse(`${startDay}T00:00:00.000Z`);
  const endUtc = Date.parse(`${endDay}T00:00:00.000Z`);
  if (!Number.isFinite(startUtc) || !Number.isFinite(endUtc)) {
    return 0;
  }
  return Math.max(0, Math.round((endUtc - startUtc) / 86_400_000));
}

function hasReconciliationViolation(reconciliation: SandboxReconciliationDto): boolean {
  return (
    reconciliation.ledgerDiscrepancyCount > 0 ||
    reconciliation.ownerInProgressTaskCount > 1 ||
    reconciliation.frozenBinsMissingHoldCount > 0 ||
    reconciliation.openPutawayTasksMissingCommitmentCount > 0
  );
}

function toWarehouseSummaryDto(
  warehouse: SandboxWarehouseRow,
  now: Date,
): SandboxWarehouseSummaryDto {
  return {
    id: warehouse.id,
    name: warehouse.name,
    timezone: warehouse.timezone,
    isSandbox: true,
    sandboxSeededAt: warehouse.sandboxSeededAt?.toISOString() ?? null,
    ageDays: computeAgeDays(warehouse, now),
    createdAt: warehouse.createdAt.toISOString(),
    updatedAt: warehouse.updatedAt.toISOString(),
  };
}

function toPublicCooldownStatus(cooldown: SandboxCooldownCheckDto): SandboxCooldownStatusDto {
  return {
    canResetNow: cooldown.canResetNow,
    shortCooldownSeconds: cooldown.shortCooldownSeconds,
    shortCooldownRemainingSeconds: cooldown.shortCooldownRemainingSeconds,
    dailyResetsLimit: cooldown.dailyResetsLimit,
    dailyResetsUsed: cooldown.dailyResetsUsed,
    dailyResetsRemaining: cooldown.dailyResetsRemaining,
    retryAfterSeconds: cooldown.retryAfterSeconds,
  };
}

export function createSandboxUseCases(ports: SandboxPorts) {
  return {
    async getCurrentSandboxStatus(userId: string): Promise<Result<SandboxStatusDto, AppError>> {
      if (!isValidUuid(userId)) {
        return err(createAppError("UNAUTHORIZED", "Authentication required."));
      }
      const now = ports.now();
      const warehouse = await ports.findSandboxByOwner(userId);
      return ok({
        exists: warehouse !== null,
        warehouse: warehouse ? toWarehouseSummaryDto(warehouse, now) : null,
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
            warehouse: toWarehouseSummaryDto(createdRow.warehouse, now),
            initialActiveRole: "warehouse_manager",
            unrestrictedRoleSwitcher: true,
            redirectPath: `/${locale}/w/${createdRow.warehouse.id}`,
            baselineSummary: null,
            reconciliation: null,
          });
        }

        const baseline = buildDeterministicSandboxBaseline(createdRow.warehouse.id, userId, now);
        const reconciliation = await ports.seedBaselineInTx(tx, baseline);
        if (hasReconciliationViolation(reconciliation)) {
          return err(sandboxProvisionFailedError());
        }

        return ok({
          created: true,
          warehouse: toWarehouseSummaryDto(
            {
              ...createdRow.warehouse,
              sandboxSeededAt: now,
              updatedAt: now,
            },
            now,
          ),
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

        const [activeWorkWarning, isResetInProgress, cooldown] = await Promise.all([
          ports.inspectOwnerActiveWorkInTx(tx, warehouseId, userId),
          ports.isResetLockedInTx(tx, warehouseId),
          ports.checkResetCooldown(tx, userId, now),
        ]);

        return ok({
          warehouseId: found.warehouse.id,
          warehouseName: found.warehouse.name,
          sandboxSeededAt: found.warehouse.sandboxSeededAt?.toISOString() ?? null,
          ageDays: computeAgeDays(found.warehouse, now),
          ageNudgeThresholdDays: SANDBOX_AGE_NUDGE_THRESHOLD_DAYS,
          requiresVerbatimName: false,
          activeWorkWarning,
          isResetInProgress,
          cooldown: toPublicCooldownStatus(cooldown),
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

        const cooldown = await ports.checkResetCooldown(tx, userId, now);
        if (!cooldown.canResetNow) {
          return err(
            sandboxResetCooldownActiveError(
              cooldown.retryAfterSeconds,
              cooldown.triggeringScope ?? "sandbox_reset_short",
            ),
          );
        }

        await ports.wipeOperationalDataInTx(tx, warehouseId);
        const baseline = buildDeterministicSandboxBaseline(warehouseId, userId, now);
        const reconciliation = await ports.seedBaselineInTx(tx, baseline);
        if (hasReconciliationViolation(reconciliation)) {
          return err(sandboxResetFailedError());
        }

        await ports.recordResetCommitInTx(tx, userId, now);

        const nextDailyUsed = Math.min(SANDBOX_RESET_DAILY_LIMIT, cooldown.dailyResetsUsed + 1);
        const nextDailyRemaining = Math.max(0, SANDBOX_RESET_DAILY_LIMIT - nextDailyUsed);

        return ok({
          warehouse: toWarehouseSummaryDto(
            {
              ...found.warehouse,
              sandboxSeededAt: now,
              updatedAt: now,
            },
            now,
          ),
          activeRole: "warehouse_manager",
          clearActiveWorkBanner: true,
          clearClientCache: true,
          redirectPath: `/${locale}/w/${warehouseId}?notice=sandbox_reset`,
          baselineSummary: baseline.summary,
          reconciliation,
          cooldown: {
            canResetNow: false,
            shortCooldownSeconds: SANDBOX_RESET_SHORT_COOLDOWN_SECONDS,
            shortCooldownRemainingSeconds: SANDBOX_RESET_SHORT_COOLDOWN_SECONDS,
            dailyResetsLimit: SANDBOX_RESET_DAILY_LIMIT,
            dailyResetsUsed: nextDailyUsed,
            dailyResetsRemaining: nextDailyRemaining,
            retryAfterSeconds: SANDBOX_RESET_SHORT_COOLDOWN_SECONDS,
          },
        });
      });
    },
  };
}
