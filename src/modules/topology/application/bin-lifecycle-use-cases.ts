import { type AppError, createAppError, err, ok, type Result } from "@/shared/errors";
import {
  createBinQuotaExceededError,
  isBinEligibleForDeactivation,
  isBinEligibleForHardDelete,
  resolveActiveBinCap,
  TOPOLOGY_ERROR_REASONS,
  type ZoneType,
} from "../domain";
import type { TopologyExtendedPorts } from "./ports";
import {
  type ActiveBinQuotaSummary,
  assertSystemAdministrator,
  type BinDto,
  buildQuotaSummary,
  createResourceNotFoundError,
} from "./queries";

export interface BinDeactivateResult {
  readonly bin: BinDto;
  readonly zoneTypeReadinessWarning: boolean;
  readonly remainingActiveUnfrozenInZoneType: number;
  readonly zoneType: ZoneType;
  readonly quotaSummary: ActiveBinQuotaSummary;
}

export interface BinReactivateResult {
  readonly bin: BinDto;
  readonly quotaSummary: ActiveBinQuotaSummary;
}

export interface DeleteBinResult {
  readonly deletedBinId: string;
  readonly zoneTypeReadinessWarning: boolean;
  readonly remainingActiveUnfrozenInZoneType: number;
  readonly zoneType: ZoneType;
  readonly quotaSummary: ActiveBinQuotaSummary;
}

export function createBinLifecycleUseCases(ports: TopologyExtendedPorts) {
  return {
    async deactivateBin(
      userId: string,
      warehouseId: string,
      binId: string,
    ): Promise<Result<BinDeactivateResult, AppError>> {
      const memberResult = await ports.requireWarehouseMember(userId, warehouseId);
      if (!memberResult.ok) return memberResult;

      const roleCheck = assertSystemAdministrator(memberResult.value.activeRole);
      if (!roleCheck.ok) return roleCheck;

      return ports.runInTransaction(async (transaction) => {
        const lockedWarehouse = await ports.lockWarehouseForUpdate(transaction, warehouseId);
        if (!lockedWarehouse) {
          return err(createResourceNotFoundError());
        }

        const lockedBin = await ports.bins.lockBinForUpdate(transaction, warehouseId, binId);
        if (!lockedBin) {
          return err(createResourceNotFoundError());
        }

        if (lockedBin.isFrozen) {
          return err(
            createAppError(
              "LOCATION_FROZEN",
              "A Warehouse Manager / Supervisor must lift the Soft Freeze before this Bin can be modified, deactivated, or deleted.",
              { reason: TOPOLOGY_ERROR_REASONS.BIN_FROZEN_BLOCKED },
            ),
          );
        }

        if (!lockedBin.isActive) {
          return err(
            createAppError("CONFLICT", "This Bin is already inactive.", {
              reason: TOPOLOGY_ERROR_REASONS.BIN_ALREADY_INACTIVE,
            }),
          );
        }

        const occupancy = await ports.occupancyProvider.inspectBinOccupancy(
          transaction,
          warehouseId,
          binId,
        );
        const eligibility = isBinEligibleForDeactivation(occupancy);
        if (!eligibility.ok) return eligibility;

        const zone = await ports.zones.findByIdInTx(transaction, warehouseId, lockedBin.zoneId);
        if (!zone) {
          return err(createResourceNotFoundError());
        }

        const currentActiveUnfrozen = await ports.bins.countActiveUnfrozenInZoneTypeInTx(
          transaction,
          warehouseId,
          zone.zoneType,
        );
        const projectedRemainingActiveUnfrozen = Math.max(
          0,
          currentActiveUnfrozen - (lockedBin.isActive && !lockedBin.isFrozen ? 1 : 0),
        );
        const lastBinGuard = await ports.occupancyProvider.inspectZoneTypeLastBinGuardInTx?.(
          transaction,
          warehouseId,
          zone.zoneType,
          projectedRemainingActiveUnfrozen,
        );
        if (lastBinGuard?.blocked) {
          return err(
            createAppError(
              "CONFLICT",
              lastBinGuard.message ??
                `Cannot deactivate the last active '${zone.zoneType}' Bin while in-flight outbound work requires it.`,
              { reason: TOPOLOGY_ERROR_REASONS.BIN_HAS_ACTIVE_STOCK },
            ),
          );
        }

        const updatedBin = await ports.bins.updateActiveState(
          transaction,
          warehouseId,
          binId,
          false,
        );
        if (!updatedBin) {
          return err(createResourceNotFoundError());
        }

        const [activeBinCount, remainingActiveUnfrozen] = await Promise.all([
          ports.bins.countActiveBinsInTx(transaction, warehouseId),
          ports.bins.countActiveUnfrozenInZoneTypeInTx(transaction, warehouseId, zone.zoneType),
        ]);

        return ok({
          bin: updatedBin,
          zoneTypeReadinessWarning: remainingActiveUnfrozen === 0,
          remainingActiveUnfrozenInZoneType: remainingActiveUnfrozen,
          zoneType: zone.zoneType,
          quotaSummary: buildQuotaSummary({
            activeBinCount,
            isSandbox: lockedWarehouse.isSandbox,
          }),
        });
      });
    },

    async deleteBin(
      userId: string,
      warehouseId: string,
      binId: string,
    ): Promise<Result<DeleteBinResult, AppError>> {
      const memberResult = await ports.requireWarehouseMember(userId, warehouseId);
      if (!memberResult.ok) return memberResult;

      const roleCheck = assertSystemAdministrator(memberResult.value.activeRole);
      if (!roleCheck.ok) return roleCheck;

      return ports.runInTransaction(async (transaction) => {
        const lockedWarehouse = await ports.lockWarehouseForUpdate(transaction, warehouseId);
        if (!lockedWarehouse) {
          return err(createResourceNotFoundError());
        }

        const lockedBin = await ports.bins.lockBinForUpdate(transaction, warehouseId, binId);
        if (!lockedBin) {
          return err(createResourceNotFoundError());
        }

        if (lockedBin.isFrozen) {
          return err(
            createAppError(
              "LOCATION_FROZEN",
              "A Warehouse Manager / Supervisor must lift the Soft Freeze before this Bin can be modified, deactivated, or deleted.",
              { reason: TOPOLOGY_ERROR_REASONS.BIN_FROZEN_BLOCKED },
            ),
          );
        }

        const [occupancy, hasFreezeEvents] = await Promise.all([
          ports.occupancyProvider.inspectBinOccupancy(transaction, warehouseId, binId),
          ports.freezeEvents.hasFreezeHistory(transaction, warehouseId, binId),
        ]);

        const eligibility = isBinEligibleForHardDelete(occupancy, hasFreezeEvents ? 1 : 0);
        if (!eligibility.ok) return eligibility;

        const zone = await ports.zones.findByIdInTx(transaction, warehouseId, lockedBin.zoneId);
        if (!zone) {
          return err(createResourceNotFoundError());
        }

        const currentActiveUnfrozen = await ports.bins.countActiveUnfrozenInZoneTypeInTx(
          transaction,
          warehouseId,
          zone.zoneType,
        );
        const projectedRemainingActiveUnfrozen = Math.max(
          0,
          currentActiveUnfrozen - (lockedBin.isActive && !lockedBin.isFrozen ? 1 : 0),
        );
        const lastBinGuard = await ports.occupancyProvider.inspectZoneTypeLastBinGuardInTx?.(
          transaction,
          warehouseId,
          zone.zoneType,
          projectedRemainingActiveUnfrozen,
        );
        if (lastBinGuard?.blocked) {
          return err(
            createAppError(
              "CONFLICT",
              lastBinGuard.message ??
                `Cannot delete the last active '${zone.zoneType}' Bin while in-flight outbound work requires it.`,
              { reason: TOPOLOGY_ERROR_REASONS.BIN_HAS_ACTIVE_STOCK },
            ),
          );
        }

        const deleted = await ports.bins.deleteBin(transaction, warehouseId, binId);
        if (!deleted) {
          return err(createResourceNotFoundError());
        }

        const [activeBinCount, remainingActiveUnfrozen] = await Promise.all([
          ports.bins.countActiveBinsInTx(transaction, warehouseId),
          ports.bins.countActiveUnfrozenInZoneTypeInTx(transaction, warehouseId, zone.zoneType),
        ]);

        return ok({
          deletedBinId: binId,
          zoneTypeReadinessWarning: remainingActiveUnfrozen === 0,
          remainingActiveUnfrozenInZoneType: remainingActiveUnfrozen,
          zoneType: zone.zoneType,
          quotaSummary: buildQuotaSummary({
            activeBinCount,
            isSandbox: lockedWarehouse.isSandbox,
          }),
        });
      });
    },

    async reactivateBin(
      userId: string,
      warehouseId: string,
      binId: string,
    ): Promise<Result<BinReactivateResult, AppError>> {
      const memberResult = await ports.requireWarehouseMember(userId, warehouseId);
      if (!memberResult.ok) return memberResult;

      const roleCheck = assertSystemAdministrator(memberResult.value.activeRole);
      if (!roleCheck.ok) return roleCheck;

      return ports.runInTransaction(async (transaction) => {
        const lockedWarehouse = await ports.lockWarehouseForUpdate(transaction, warehouseId);
        if (!lockedWarehouse) {
          return err(createResourceNotFoundError());
        }

        const lockedBin = await ports.bins.lockBinForUpdate(transaction, warehouseId, binId);
        if (!lockedBin) {
          return err(createResourceNotFoundError());
        }

        if (lockedBin.isActive) {
          return err(
            createAppError("CONFLICT", "This Bin is already active.", {
              reason: TOPOLOGY_ERROR_REASONS.BIN_ALREADY_ACTIVE,
            }),
          );
        }

        const activeBinCount = await ports.bins.countActiveBinsInTx(transaction, warehouseId);
        const activeBinCap = resolveActiveBinCap(lockedWarehouse.isSandbox);
        if (activeBinCount >= activeBinCap) {
          return err(
            createBinQuotaExceededError({
              isSandbox: lockedWarehouse.isSandbox,
              activeBinCount,
              requestedAdditionalBins: 1,
            }),
          );
        }

        const updatedBin = await ports.bins.updateActiveState(
          transaction,
          warehouseId,
          binId,
          true,
        );
        if (!updatedBin) {
          return err(createResourceNotFoundError());
        }

        return ok({
          bin: updatedBin,
          quotaSummary: buildQuotaSummary({
            activeBinCount: activeBinCount + 1,
            isSandbox: lockedWarehouse.isSandbox,
          }),
        });
      });
    },
  };
}
