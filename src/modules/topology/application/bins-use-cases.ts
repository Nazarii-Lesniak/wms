import { type AppError, createAppError, err, ok, type Result } from "@/shared/errors";
import {
  createBinQuotaExceededError,
  deriveTierLevel,
  formatCanonicalAddress,
  isStorageMode,
  normalizeAisleOrRackSegment,
  normalizeSlotSegment,
  normalizeTierSegment,
  resolveActiveBinCap,
  resolveNextPickSequence,
  TOPOLOGY_ERROR_REASONS,
  validateBinMetricLimits,
  validatePickSequence,
  validationFieldError,
} from "../domain";
import type { BinOccupancyPort } from "./ports";
import {
  assertSystemAdministrator,
  type BinDto,
  createResourceNotFoundError,
  type TopologyCorePorts,
} from "./queries";

export function createBinsUseCases(
  ports: TopologyCorePorts & { readonly occupancyProvider?: BinOccupancyPort },
) {
  return {
    async createBin(
      userId: string,
      warehouseId: string,
      input: {
        readonly zoneId: string;
        readonly aisle: string;
        readonly rack: string;
        readonly tier: number;
        readonly slot: string;
        readonly storageMode: string;
        readonly pickSequence: number | null;
        readonly maxWeightKg: number | null;
        readonly maxLengthCm: number | null;
        readonly maxWidthCm: number | null;
        readonly maxHeightCm: number | null;
      },
    ): Promise<Result<BinDto, AppError>> {
      const memberResult = await ports.requireWarehouseMember(userId, warehouseId);
      if (!memberResult.ok) return memberResult;

      const roleCheck = assertSystemAdministrator(memberResult.value.activeRole);
      if (!roleCheck.ok) return roleCheck;

      if (!isStorageMode(input.storageMode)) {
        return validationFieldError("storageMode", "Storage mode must be static or dynamic.");
      }
      const storageMode = input.storageMode;

      const aisleResult = normalizeAisleOrRackSegment(input.aisle, "aisle");
      if (!aisleResult.ok) return aisleResult;

      const rackResult = normalizeAisleOrRackSegment(input.rack, "rack");
      if (!rackResult.ok) return rackResult;

      const tierResult = normalizeTierSegment(input.tier);
      if (!tierResult.ok) return tierResult;

      const slotResult = normalizeSlotSegment(input.slot);
      if (!slotResult.ok) return slotResult;

      const pickSeqResult = validatePickSequence(input.pickSequence);
      if (!pickSeqResult.ok) return pickSeqResult;

      const metricsResult = validateBinMetricLimits({
        maxWeightKg: input.maxWeightKg,
        maxLengthCm: input.maxLengthCm,
        maxWidthCm: input.maxWidthCm,
        maxHeightCm: input.maxHeightCm,
      });
      if (!metricsResult.ok) return metricsResult;

      return ports.runInTransaction(async (transaction) => {
        const lockedWarehouse = await ports.lockWarehouseForUpdate(transaction, warehouseId);
        if (!lockedWarehouse) {
          return err(createResourceNotFoundError());
        }

        const zone = await ports.zones.lockZoneForUpdate(transaction, warehouseId, input.zoneId);
        if (!zone) {
          return err(createResourceNotFoundError());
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

        const canonicalAddress = formatCanonicalAddress({
          zoneCode: zone.code,
          aisle: aisleResult.value,
          rack: rackResult.value,
          tier: tierResult.value,
          slot: slotResult.value,
        });

        const existing = await ports.bins.findByCanonicalAddressInTx(
          transaction,
          warehouseId,
          canonicalAddress,
        );
        if (existing) {
          return err(
            createAppError(
              "CONFLICT",
              `Canonical barcode address ${canonicalAddress} already exists in this warehouse.`,
              {
                reason: TOPOLOGY_ERROR_REASONS.BIN_ADDRESS_DUPLICATE,
                canonical_address: canonicalAddress,
              },
            ),
          );
        }

        let resolvedPickSequence = pickSeqResult.value;
        if (resolvedPickSequence === null) {
          const highestPickSequence = await ports.bins.getMaxPickSequenceInTx(
            transaction,
            warehouseId,
          );
          resolvedPickSequence = resolveNextPickSequence({
            zoneType: zone.zoneType,
            highestPickSequence,
          });
        }

        const created = await ports.bins.insertBin(transaction, {
          id: ports.generateId(),
          warehouseId,
          zoneId: zone.id,
          aisle: aisleResult.value,
          rack: rackResult.value,
          tier: tierResult.value,
          slot: slotResult.value,
          canonicalAddress,
          tierLevel: deriveTierLevel(tierResult.value),
          storageMode,
          pickSequence: resolvedPickSequence,
          maxWeightKg: metricsResult.value.maxWeightKg,
          maxLengthCm: metricsResult.value.maxLengthCm,
          maxWidthCm: metricsResult.value.maxWidthCm,
          maxHeightCm: metricsResult.value.maxHeightCm,
        });

        return ok(created);
      });
    },

    async updateBin(
      userId: string,
      warehouseId: string,
      binId: string,
      input: {
        readonly storageMode: string;
        readonly pickSequence: number | null;
        readonly maxWeightKg: number | null;
        readonly maxLengthCm: number | null;
        readonly maxWidthCm: number | null;
        readonly maxHeightCm: number | null;
      },
    ): Promise<Result<BinDto, AppError>> {
      const memberResult = await ports.requireWarehouseMember(userId, warehouseId);
      if (!memberResult.ok) return memberResult;

      const roleCheck = assertSystemAdministrator(memberResult.value.activeRole);
      if (!roleCheck.ok) return roleCheck;

      if (!isStorageMode(input.storageMode)) {
        return validationFieldError("storageMode", "Storage mode must be static or dynamic.");
      }
      const storageMode = input.storageMode;

      const pickSeqResult = validatePickSequence(input.pickSequence);
      if (!pickSeqResult.ok) return pickSeqResult;

      const metricsResult = validateBinMetricLimits({
        maxWeightKg: input.maxWeightKg,
        maxLengthCm: input.maxLengthCm,
        maxWidthCm: input.maxWidthCm,
        maxHeightCm: input.maxHeightCm,
      });
      if (!metricsResult.ok) return metricsResult;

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
            createAppError(
              "CONFLICT",
              "An inactive Bin must be reactivated before its attributes can be edited.",
              { reason: TOPOLOGY_ERROR_REASONS.BIN_INACTIVE_EDIT_BLOCKED },
            ),
          );
        }

        const updateConstraints = await ports.occupancyProvider?.inspectBinUpdateConstraintsInTx?.(
          transaction,
          warehouseId,
          binId,
        );
        if (updateConstraints) {
          if (
            storageMode !== lockedBin.storageMode &&
            (updateConstraints.hasCurrentStock || updateConstraints.hasHistoricalMovementsOrRules)
          ) {
            return err(
              createAppError(
                "CONFLICT",
                "Cannot switch bin storage mode while stock balances, ledger history, or putaway rules reference this bin.",
                { reason: TOPOLOGY_ERROR_REASONS.BIN_HAS_HISTORY_USE_DEACTIVATE },
              ),
            );
          }

          if (metricsResult.value.maxWeightKg !== null) {
            const proposedMaxWeight = Number(metricsResult.value.maxWeightKg);
            if (
              updateConstraints.hasUnweighedStock ||
              updateConstraints.currentWeightKg > proposedMaxWeight
            ) {
              return err(
                createAppError(
                  "CONFLICT",
                  "Cannot tighten bin weight limit below current on-hand and expected stock weight.",
                  { reason: TOPOLOGY_ERROR_REASONS.BIN_HAS_ACTIVE_STOCK },
                ),
              );
            }
          }

          const maxLength =
            metricsResult.value.maxLengthCm !== null
              ? Number(metricsResult.value.maxLengthCm)
              : null;
          const maxWidth =
            metricsResult.value.maxWidthCm !== null ? Number(metricsResult.value.maxWidthCm) : null;
          const maxHeight =
            metricsResult.value.maxHeightCm !== null
              ? Number(metricsResult.value.maxHeightCm)
              : null;

          if (
            (maxLength !== null &&
              updateConstraints.maxUnitLengthCm !== null &&
              updateConstraints.maxUnitLengthCm > maxLength) ||
            (maxWidth !== null &&
              updateConstraints.maxUnitWidthCm !== null &&
              updateConstraints.maxUnitWidthCm > maxWidth) ||
            (maxHeight !== null &&
              updateConstraints.maxUnitHeightCm !== null &&
              updateConstraints.maxUnitHeightCm > maxHeight)
          ) {
            return err(
              createAppError(
                "CONFLICT",
                "Cannot tighten bin dimension limits below existing stocked SKU unit dimensions.",
                { reason: TOPOLOGY_ERROR_REASONS.BIN_HAS_ACTIVE_STOCK },
              ),
            );
          }
        }

        const updated = await ports.bins.updateMutableAttributes(transaction, warehouseId, binId, {
          storageMode,
          pickSequence: pickSeqResult.value,
          maxWeightKg: metricsResult.value.maxWeightKg,
          maxLengthCm: metricsResult.value.maxLengthCm,
          maxWidthCm: metricsResult.value.maxWidthCm,
          maxHeightCm: metricsResult.value.maxHeightCm,
        });
        if (!updated) {
          return err(createResourceNotFoundError());
        }

        return ok(updated);
      });
    },
  };
}
