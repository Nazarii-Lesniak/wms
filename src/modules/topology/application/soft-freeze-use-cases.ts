import type { OperationalRole } from "@/modules/warehouses";
import { type AppError, createAppError, err, ok, type Result } from "@/shared/errors";
import {
  AUTOMATIC_FREEZE_REASON_CODE,
  TOPOLOGY_ERROR_REASONS,
  validateFreezeNote,
  validateManualFreezeInput,
  validateUnblockInput,
  type ZoneType,
} from "../domain";
import type { TopologyExtendedPorts } from "./ports";
import { type BinDto, type BinFreezeEventDto, createResourceNotFoundError } from "./queries";

export interface BinFreezeMutationResult {
  readonly bin: BinDto;
  readonly freezeEvent: BinFreezeEventDto;
  readonly zoneTypeReadinessWarning: boolean;
  readonly remainingActiveUnfrozenInZoneType: number;
  readonly zoneType: ZoneType;
}

export interface BinUnblockMutationResult {
  readonly bin: BinDto;
  readonly freezeEvent: BinFreezeEventDto;
}

export interface AutomaticShortPickFreezeResult {
  readonly bin: BinDto;
  readonly freezeEvent: BinFreezeEventDto | null;
  readonly zoneTypeReadinessWarning: boolean;
  readonly remainingActiveUnfrozenInZoneType: number;
}

function assertSupervisorRole(activeRole: OperationalRole): Result<void, AppError> {
  if (activeRole !== "warehouse_manager") {
    return err(
      createAppError(
        "FORBIDDEN",
        "Active role Warehouse Manager / Supervisor is required to freeze or unblock Bins.",
        { reason: TOPOLOGY_ERROR_REASONS.SUPERVISOR_REQUIRED },
      ),
    );
  }
  return ok(undefined);
}

export function createSoftFreezeUseCases(ports: TopologyExtendedPorts) {
  return {
    async softFreezeBin(
      userId: string,
      warehouseId: string,
      binId: string,
      input: { readonly reasonCode: string; readonly note?: string | null },
    ): Promise<Result<BinFreezeMutationResult, AppError>> {
      const memberResult = await ports.requireWarehouseMember(userId, warehouseId);
      if (!memberResult.ok) return memberResult;

      const roleCheck = assertSupervisorRole(memberResult.value.activeRole);
      if (!roleCheck.ok) return roleCheck;

      const validated = validateManualFreezeInput(input);
      if (!validated.ok) return validated;

      return ports.runInTransaction(async (transaction) => {
        // Lock warehouse before bins so soft-freeze redirects cannot AB-BA deadlock against putaway.
        const lockedWarehouse = await ports.lockWarehouseForUpdate(transaction, warehouseId);
        if (!lockedWarehouse) {
          return err(createResourceNotFoundError());
        }

        const lockedBin = await ports.bins.lockBinForUpdate(transaction, warehouseId, binId);
        if (!lockedBin) {
          return err(createResourceNotFoundError());
        }

        if (!lockedBin.isActive) {
          return err(
            createAppError("CONFLICT", "Only active Bins can be placed on Soft Freeze.", {
              reason: TOPOLOGY_ERROR_REASONS.BIN_INACTIVE_FREEZE_BLOCKED,
            }),
          );
        }

        if (lockedBin.isFrozen) {
          return err(
            createAppError("CONFLICT", "This Bin is already on Soft Freeze.", {
              reason: TOPOLOGY_ERROR_REASONS.BIN_ALREADY_FROZEN,
            }),
          );
        }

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
                `Cannot Soft Freeze the last active '${zone.zoneType}' Bin while in-flight outbound work requires it.`,
              { reason: TOPOLOGY_ERROR_REASONS.BIN_HAS_ACTIVE_STOCK },
            ),
          );
        }

        const updatedBin = await ports.bins.updateFrozenState(
          transaction,
          warehouseId,
          binId,
          true,
        );
        if (!updatedBin) {
          return err(createResourceNotFoundError());
        }

        const freezeEvent = await ports.freezeEvents.insertEvent(transaction, {
          id: ports.generateId(),
          warehouseId,
          binId,
          actorUserId: userId,
          action: "freeze",
          reasonCode: validated.value.reasonCode,
          note: validated.value.note,
        });

        await ports.inventoryFreezeRedirectProvider?.redirectExpectedOnSoftFreezeInTx(
          transaction,
          warehouseId,
          binId,
          userId,
        );

        const remainingActiveUnfrozen = await ports.bins.countActiveUnfrozenInZoneTypeInTx(
          transaction,
          warehouseId,
          zone.zoneType,
        );

        return ok({
          bin: updatedBin,
          freezeEvent,
          zoneTypeReadinessWarning: remainingActiveUnfrozen === 0,
          remainingActiveUnfrozenInZoneType: remainingActiveUnfrozen,
          zoneType: zone.zoneType,
        });
      });
    },

    async unblockBin(
      userId: string,
      warehouseId: string,
      binId: string,
      input: { readonly reasonCode: string; readonly note?: string | null },
    ): Promise<Result<BinUnblockMutationResult, AppError>> {
      const memberResult = await ports.requireWarehouseMember(userId, warehouseId);
      if (!memberResult.ok) return memberResult;

      const roleCheck = assertSupervisorRole(memberResult.value.activeRole);
      if (!roleCheck.ok) return roleCheck;

      const validated = validateUnblockInput(input);
      if (!validated.ok) return validated;

      return ports.runInTransaction(async (transaction) => {
        // Lock warehouse before bins so soft-freeze redirects cannot AB-BA deadlock against putaway.
        const lockedWarehouse = await ports.lockWarehouseForUpdate(transaction, warehouseId);
        if (!lockedWarehouse) {
          return err(createResourceNotFoundError());
        }

        const lockedBin = await ports.bins.lockBinForUpdate(transaction, warehouseId, binId);
        if (!lockedBin) {
          return err(createResourceNotFoundError());
        }

        if (!lockedBin.isActive) {
          return err(
            createAppError("CONFLICT", "Only active Bins can have Soft Freeze placed or lifted.", {
              reason: TOPOLOGY_ERROR_REASONS.BIN_INACTIVE_FREEZE_BLOCKED,
            }),
          );
        }

        if (!lockedBin.isFrozen) {
          return err(
            createAppError("CONFLICT", "This Bin is not currently on Soft Freeze.", {
              reason: TOPOLOGY_ERROR_REASONS.BIN_ALREADY_UNFROZEN,
            }),
          );
        }

        const updatedBin = await ports.bins.updateFrozenState(
          transaction,
          warehouseId,
          binId,
          false,
        );
        if (!updatedBin) {
          return err(createResourceNotFoundError());
        }

        const freezeEvent = await ports.freezeEvents.insertEvent(transaction, {
          id: ports.generateId(),
          warehouseId,
          binId,
          actorUserId: userId,
          action: "unblock",
          reasonCode: validated.value.reasonCode,
          note: validated.value.note,
        });

        return ok({
          bin: updatedBin,
          freezeEvent,
        });
      });
    },

    /**
     * System-only transactional Soft Freeze reserved for downstream short-pick discrepancy flows
     * in Steps 7-8 (ADR-0006). Participates directly in the caller's transaction without manual
     * Supervisor RBAC and returns idempotently if already frozen.
     */
    async applyAutomaticShortPickFreeze(
      transaction: unknown,
      input: {
        readonly warehouseId: string;
        readonly binId: string;
        readonly actorUserId: string;
        readonly note?: string | null;
      },
    ): Promise<Result<AutomaticShortPickFreezeResult, AppError>> {
      const noteResult = validateFreezeNote(AUTOMATIC_FREEZE_REASON_CODE, input.note);
      if (!noteResult.ok) return noteResult;

      const lockedWarehouse = await ports.lockWarehouseForUpdate(transaction, input.warehouseId);
      if (!lockedWarehouse) {
        return err(createResourceNotFoundError());
      }

      const lockedBin = await ports.bins.lockBinForUpdate(
        transaction,
        input.warehouseId,
        input.binId,
      );
      if (!lockedBin) {
        return err(createResourceNotFoundError());
      }

      if (!lockedBin.isActive) {
        return err(
          createAppError("CONFLICT", "Only active Bins can be placed on Soft Freeze.", {
            reason: TOPOLOGY_ERROR_REASONS.BIN_INACTIVE_FREEZE_BLOCKED,
          }),
        );
      }

      const zone = await ports.zones.findByIdInTx(transaction, input.warehouseId, lockedBin.zoneId);
      if (!zone) {
        return err(createResourceNotFoundError());
      }

      if (lockedBin.isFrozen) {
        const remaining = await ports.bins.countActiveUnfrozenInZoneTypeInTx(
          transaction,
          input.warehouseId,
          zone.zoneType,
        );
        return ok({
          bin: lockedBin,
          freezeEvent: null,
          zoneTypeReadinessWarning: remaining === 0,
          remainingActiveUnfrozenInZoneType: remaining,
        });
      }

      const updatedBin = await ports.bins.updateFrozenState(
        transaction,
        input.warehouseId,
        input.binId,
        true,
      );
      if (!updatedBin) {
        return err(createResourceNotFoundError());
      }

      const freezeEvent = await ports.freezeEvents.insertEvent(transaction, {
        id: ports.generateId(),
        warehouseId: input.warehouseId,
        binId: input.binId,
        actorUserId: input.actorUserId,
        action: "freeze",
        reasonCode: AUTOMATIC_FREEZE_REASON_CODE,
        note: noteResult.value,
      });

      await ports.inventoryFreezeRedirectProvider?.redirectExpectedOnSoftFreezeInTx(
        transaction,
        input.warehouseId,
        input.binId,
        input.actorUserId,
      );

      const remaining = await ports.bins.countActiveUnfrozenInZoneTypeInTx(
        transaction,
        input.warehouseId,
        zone.zoneType,
      );

      return ok({
        bin: updatedBin,
        freezeEvent,
        zoneTypeReadinessWarning: remaining === 0,
        remainingActiveUnfrozenInZoneType: remaining,
      });
    },
  };
}
