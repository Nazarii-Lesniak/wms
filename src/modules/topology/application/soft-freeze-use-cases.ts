import type { OperationalRole } from "@/modules/warehouses";
import { type AppError, createAppError, err, ok, type Result } from "@/shared/errors";
import {
  AUTOMATIC_FREEZE_REASON_CODE,
  type BinFreezeHoldDto,
  type BinFreezeHoldMutationResult,
  type BinFreezeHoldsResponse,
  type FreezeHoldReleaseMode,
  type HoldOrigin,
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
  async function acquireFreezeHoldInTx(
    transaction: unknown,
    input: {
      readonly warehouseId: string;
      readonly binId: string;
      readonly actorUserId: string;
      readonly holdOrigin: HoldOrigin;
      readonly reasonCode: string;
      readonly note?: string | null;
    },
  ): Promise<
    Result<
      {
        readonly bin: BinDto;
        readonly hold: BinFreezeHoldDto | null;
        readonly freezeEvent: BinFreezeEventDto;
        readonly remainingActiveHoldOrigins: readonly HoldOrigin[];
        readonly zoneType: ZoneType;
        readonly remainingActiveUnfrozenInZoneType: number;
      },
      AppError
    >
  > {
    // Lock warehouse before bins so soft-freeze redirects cannot AB-BA deadlock against putaway.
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

    const activeHolds = ports.freezeHolds
      ? await ports.freezeHolds.findActiveByBinInTx(transaction, input.warehouseId, input.binId)
      : [];

    if (input.holdOrigin === "manual") {
      const hasManual =
        activeHolds.some((h) => h.holdOrigin === "manual") ||
        (!ports.freezeHolds && lockedBin.isFrozen);
      if (hasManual) {
        return err(
          createAppError(
            "LOCATION_FROZEN",
            "This Bin already carries an active manual Freeze Hold.",
            {
              rule: "duplicate_manual_freeze_hold",
              reason: TOPOLOGY_ERROR_REASONS.BIN_ALREADY_FROZEN,
            },
          ),
        );
      }
    }

    const zone = await ports.zones.findByIdInTx(transaction, input.warehouseId, lockedBin.zoneId);
    if (!zone) {
      return err(createResourceNotFoundError());
    }

    if (!lockedBin.isFrozen) {
      const currentActiveUnfrozen = await ports.bins.countActiveUnfrozenInZoneTypeInTx(
        transaction,
        input.warehouseId,
        zone.zoneType,
      );
      const projectedRemainingActiveUnfrozen = Math.max(0, currentActiveUnfrozen - 1);
      const lastBinGuard = await ports.occupancyProvider.inspectZoneTypeLastBinGuardInTx?.(
        transaction,
        input.warehouseId,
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
    }

    const hold = ports.freezeHolds
      ? await ports.freezeHolds.insertHoldInTx(transaction, {
          id: ports.generateId(),
          warehouseId: input.warehouseId,
          binId: input.binId,
          holdOrigin: input.holdOrigin,
          reasonCode: input.reasonCode,
          note: input.note ?? null,
          placedByUserId: input.actorUserId,
        })
      : null;

    const updatedBin = lockedBin.isFrozen
      ? lockedBin
      : await ports.bins.updateFrozenState(transaction, input.warehouseId, input.binId, true);
    if (!updatedBin) {
      return err(createResourceNotFoundError());
    }

    const freezeEvent = await ports.freezeEvents.insertEvent(transaction, {
      id: ports.generateId(),
      warehouseId: input.warehouseId,
      binId: input.binId,
      actorUserId: input.actorUserId,
      action: "freeze",
      reasonCode: input.reasonCode,
      note: input.note ?? null,
    });

    if (!lockedBin.isFrozen) {
      await ports.inventoryFreezeRedirectProvider?.redirectExpectedOnSoftFreezeInTx(
        transaction,
        input.warehouseId,
        input.binId,
        input.actorUserId,
      );
    }

    const remainingHolds = ports.freezeHolds
      ? await ports.freezeHolds.findActiveByBinInTx(transaction, input.warehouseId, input.binId)
      : [];
    const remainingActiveHoldOrigins = Array.from(
      new Set(remainingHolds.map((item) => item.holdOrigin)),
    );
    const remainingActiveUnfrozen = await ports.bins.countActiveUnfrozenInZoneTypeInTx(
      transaction,
      input.warehouseId,
      zone.zoneType,
    );

    return ok({
      bin: updatedBin,
      hold,
      freezeEvent,
      remainingActiveHoldOrigins,
      zoneType: zone.zoneType,
      remainingActiveUnfrozenInZoneType: remainingActiveUnfrozen,
    });
  }

  async function releaseFreezeHoldsByOriginInTx(
    transaction: unknown,
    input: {
      readonly warehouseId: string;
      readonly binId: string;
      readonly actorUserId: string;
      readonly origins: readonly HoldOrigin[];
      readonly releaseReasonCode: string;
      readonly releaseNote?: string | null;
    },
  ): Promise<
    Result<
      {
        readonly isFrozen: boolean;
        readonly releasedCount: number;
        readonly manualHoldRemainedActive: boolean;
        readonly remainingActiveHoldOrigins: readonly HoldOrigin[];
      },
      AppError
    >
  > {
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

    const released = ports.freezeHolds
      ? await ports.freezeHolds.releaseByOriginsInTx(transaction, {
          warehouseId: input.warehouseId,
          binId: input.binId,
          origins: input.origins,
          releasedByUserId: input.actorUserId,
          releaseReasonCode: input.releaseReasonCode,
          releaseNote: input.releaseNote ?? null,
        })
      : [];

    const remainingHolds = ports.freezeHolds
      ? await ports.freezeHolds.findActiveByBinInTx(transaction, input.warehouseId, input.binId)
      : [];
    const remainingActiveHoldOrigins = Array.from(
      new Set(remainingHolds.map((item) => item.holdOrigin)),
    );
    const shouldStayFrozen = remainingHolds.length > 0;
    const manualHoldRemainedActive = remainingActiveHoldOrigins.includes("manual");

    if (lockedBin.isFrozen !== shouldStayFrozen) {
      await ports.bins.updateFrozenState(
        transaction,
        input.warehouseId,
        input.binId,
        shouldStayFrozen,
      );
    }

    if (released.length > 0) {
      await ports.freezeEvents.insertEvent(transaction, {
        id: ports.generateId(),
        warehouseId: input.warehouseId,
        binId: input.binId,
        actorUserId: input.actorUserId,
        action: "unblock",
        reasonCode: input.releaseReasonCode,
        note: input.releaseNote ?? null,
      });
    }

    return ok({
      isFrozen: shouldStayFrozen,
      releasedCount: released.length,
      manualHoldRemainedActive,
      remainingActiveHoldOrigins,
    });
  }

  return {
    acquireFreezeHoldInTx,
    releaseFreezeHoldsByOriginInTx,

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
        const result = await acquireFreezeHoldInTx(transaction, {
          warehouseId,
          binId,
          actorUserId: userId,
          holdOrigin: "manual",
          reasonCode: validated.value.reasonCode,
          note: validated.value.note,
        });
        if (!result.ok) {
          if (result.error.code === "LOCATION_FROZEN") {
            return err(
              createAppError("CONFLICT", "This Bin is already on Soft Freeze.", {
                reason: TOPOLOGY_ERROR_REASONS.BIN_ALREADY_FROZEN,
              }),
            );
          }
          return result;
        }
        return ok({
          bin: result.value.bin,
          freezeEvent: result.value.freezeEvent,
          zoneTypeReadinessWarning: result.value.remainingActiveUnfrozenInZoneType === 0,
          remainingActiveUnfrozenInZoneType: result.value.remainingActiveUnfrozenInZoneType,
          zoneType: result.value.zoneType,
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

        const blockers = await ports.occupancyProvider.inspectActiveAuditBlockersInTx?.(
          transaction,
          warehouseId,
          binId,
        );
        if (blockers && (blockers.activeRecountTaskId || blockers.pendingAdjustmentId)) {
          return err(
            createAppError(
              "CONFLICT",
              "Cannot fully unblock this Bin while an active Blind Recount Task or Pending Review Discrepancy Adjustment exists.",
              { rule: "audit_blocker_active" },
            ),
          );
        }

        if (ports.freezeHolds) {
          await ports.freezeHolds.releaseByOriginsInTx(transaction, {
            warehouseId,
            binId,
            origins: ["manual"],
            releasedByUserId: userId,
            releaseReasonCode: validated.value.reasonCode,
            releaseNote: validated.value.note,
          });
        }

        const remainingHolds = ports.freezeHolds
          ? await ports.freezeHolds.findActiveByBinInTx(transaction, warehouseId, binId)
          : [];
        const nextFrozen = remainingHolds.length > 0;
        const updatedBin = await ports.bins.updateFrozenState(
          transaction,
          warehouseId,
          binId,
          nextFrozen,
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

      const activeHolds = ports.freezeHolds
        ? await ports.freezeHolds.findActiveByBinInTx(transaction, input.warehouseId, input.binId)
        : [];
      const hasShortPickHold = activeHolds.some((h) => h.holdOrigin === "short_pick");

      if (lockedBin.isFrozen && (hasShortPickHold || !ports.freezeHolds)) {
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

      if (ports.freezeHolds && !hasShortPickHold) {
        await ports.freezeHolds.insertHoldInTx(transaction, {
          id: ports.generateId(),
          warehouseId: input.warehouseId,
          binId: input.binId,
          holdOrigin: "short_pick",
          reasonCode: AUTOMATIC_FREEZE_REASON_CODE,
          note: noteResult.value,
          placedByUserId: input.actorUserId,
        });
      }

      const updatedBin = lockedBin.isFrozen
        ? lockedBin
        : await ports.bins.updateFrozenState(transaction, input.warehouseId, input.binId, true);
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

      if (!lockedBin.isFrozen) {
        await ports.inventoryFreezeRedirectProvider?.redirectExpectedOnSoftFreezeInTx(
          transaction,
          input.warehouseId,
          input.binId,
          input.actorUserId,
        );
      }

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

    async listBinFreezeHolds(
      userId: string,
      warehouseId: string,
      binId: string,
    ): Promise<Result<BinFreezeHoldsResponse, AppError>> {
      const memberResult = await ports.requireWarehouseMember(userId, warehouseId);
      if (!memberResult.ok) return memberResult;

      const bin = await ports.bins.findSummaryById(warehouseId, binId);
      if (!bin) {
        return err(createResourceNotFoundError());
      }

      const holds = ports.freezeHolds ? await ports.freezeHolds.listByBin(warehouseId, binId) : [];
      const blockers = await ports.runInTransaction(async (tx) =>
        ports.occupancyProvider.inspectActiveAuditBlockersInTx?.(tx, warehouseId, binId),
      );

      return ok({
        binId: bin.id,
        isFrozen: bin.isFrozen,
        activeRecountTaskId: blockers?.activeRecountTaskId ?? null,
        pendingAdjustmentId: blockers?.pendingAdjustmentId ?? null,
        holds,
      });
    },

    async layerManualFreezeHold(
      userId: string,
      warehouseId: string,
      binId: string,
      input: { readonly reasonCode: string; readonly note?: string | null },
    ): Promise<Result<BinFreezeHoldMutationResult, AppError>> {
      const memberResult = await ports.requireWarehouseMember(userId, warehouseId);
      if (!memberResult.ok) return memberResult;

      const roleCheck = assertSupervisorRole(memberResult.value.activeRole);
      if (!roleCheck.ok) return roleCheck;

      const validated = validateManualFreezeInput(input);
      if (!validated.ok) return validated;

      return ports.runInTransaction(async (transaction) => {
        const result = await acquireFreezeHoldInTx(transaction, {
          warehouseId,
          binId,
          actorUserId: userId,
          holdOrigin: "manual",
          reasonCode: validated.value.reasonCode,
          note: validated.value.note,
        });
        if (!result.ok) {
          return result;
        }
        if (!result.value.hold) {
          return err(createResourceNotFoundError());
        }
        return ok({
          hold: result.value.hold,
          isFrozen: true,
          remainingActiveHoldOrigins: result.value.remainingActiveHoldOrigins,
        });
      });
    },

    async releaseManualFreezeHold(
      userId: string,
      warehouseId: string,
      binId: string,
      holdId: string,
      input: {
        readonly mode: FreezeHoldReleaseMode;
        readonly releaseReasonCode: string;
        readonly releaseNote?: string | null;
      },
    ): Promise<Result<BinFreezeHoldMutationResult, AppError>> {
      const memberResult = await ports.requireWarehouseMember(userId, warehouseId);
      if (!memberResult.ok) return memberResult;

      const roleCheck = assertSupervisorRole(memberResult.value.activeRole);
      if (!roleCheck.ok) return roleCheck;

      const validated = validateUnblockInput({
        reasonCode: input.releaseReasonCode,
        note: input.releaseNote,
      });
      if (!validated.ok) return validated;

      return ports.runInTransaction(async (transaction) => {
        const lockedWarehouse = await ports.lockWarehouseForUpdate(transaction, warehouseId);
        if (!lockedWarehouse) {
          return err(createResourceNotFoundError());
        }

        const lockedBin = await ports.bins.lockBinForUpdate(transaction, warehouseId, binId);
        if (!lockedBin) {
          return err(createResourceNotFoundError());
        }

        if (!ports.freezeHolds) {
          return err(createResourceNotFoundError());
        }

        const targetHold = await ports.freezeHolds.findByIdInTx(
          transaction,
          warehouseId,
          binId,
          holdId,
        );
        if (!targetHold) {
          return err(createResourceNotFoundError());
        }
        if (!targetHold.isActive || targetHold.holdOrigin !== "manual") {
          return err(
            createAppError("CONFLICT", "Only active manual Freeze Hold records can be released.", {
              rule: "not_active_manual_hold",
            }),
          );
        }

        if (input.mode === "full_unblock") {
          const blockers = await ports.occupancyProvider.inspectActiveAuditBlockersInTx?.(
            transaction,
            warehouseId,
            binId,
          );
          if (blockers && (blockers.activeRecountTaskId || blockers.pendingAdjustmentId)) {
            return err(
              createAppError(
                "CONFLICT",
                "Cannot fully unblock this Bin while an active Blind Recount Task or Pending Review Discrepancy Adjustment exists.",
                { rule: "audit_blocker_active" },
              ),
            );
          }
        }

        const released = await ports.freezeHolds.releaseHoldInTx(transaction, {
          warehouseId,
          binId,
          holdId,
          releasedByUserId: userId,
          releaseReasonCode: validated.value.reasonCode,
          releaseNote: validated.value.note,
        });
        if (!released) {
          return err(createResourceNotFoundError());
        }

        const remainingHolds = await ports.freezeHolds.findActiveByBinInTx(
          transaction,
          warehouseId,
          binId,
        );
        const remainingActiveHoldOrigins = Array.from(
          new Set(remainingHolds.map((item) => item.holdOrigin)),
        );
        const nextFrozen = remainingHolds.length > 0;

        if (lockedBin.isFrozen !== nextFrozen) {
          await ports.bins.updateFrozenState(transaction, warehouseId, binId, nextFrozen);
        }

        await ports.freezeEvents.insertEvent(transaction, {
          id: ports.generateId(),
          warehouseId,
          binId,
          actorUserId: userId,
          action: "unblock",
          reasonCode: validated.value.reasonCode,
          note: validated.value.note,
        });

        return ok({
          hold: released,
          isFrozen: nextFrozen,
          remainingActiveHoldOrigins,
        });
      });
    },
  };
}
