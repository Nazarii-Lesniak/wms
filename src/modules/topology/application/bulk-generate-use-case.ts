import { type AppError, createAppError, err, ok, type Result } from "@/shared/errors";
import {
  type BulkSlotType,
  generateBulkBinsPlan,
  isStorageMode,
  TOPOLOGY_ERROR_REASONS,
  validationFieldError,
} from "../domain";
import type { TopologyExtendedPorts } from "./ports";
import {
  type ActiveBinQuotaSummary,
  assertSystemAdministrator,
  buildQuotaSummary,
  createResourceNotFoundError,
} from "./queries";

export interface BulkGenerateBinsInput {
  readonly zoneId: string;
  readonly aisleFrom: number;
  readonly aisleTo: number;
  readonly rackFrom: number;
  readonly rackTo: number;
  readonly tierFrom: number;
  readonly tierTo: number;
  readonly slotType: BulkSlotType;
  readonly slotFrom: string;
  readonly slotTo: string;
  readonly storageMode: string;
  readonly maxWeightKg: number | null;
  readonly maxLengthCm: number | null;
  readonly maxWidthCm: number | null;
  readonly maxHeightCm: number | null;
}

export interface BulkGenerateBinsResult {
  readonly createdCount: number;
  readonly firstCanonicalAddress: string;
  readonly lastCanonicalAddress: string;
  readonly firstPickSequence: number;
  readonly lastPickSequence: number;
  readonly quotaSummary: ActiveBinQuotaSummary;
}

export function createBulkGenerateUseCase(ports: TopologyExtendedPorts) {
  async function preflightBulkGenerate(
    userId: string,
    warehouseId: string,
  ): Promise<Result<void, AppError>> {
    const memberResult = await ports.requireWarehouseMember(userId, warehouseId);
    if (!memberResult.ok) return memberResult;

    const roleCheck = assertSystemAdministrator(memberResult.value.activeRole);
    if (!roleCheck.ok) return roleCheck;

    // Pre-flight rate-limit transaction commits even if batch validation or collision rejects (ADR-0005).
    const rateLimit = await ports.bulkRateLimit.consumeBulkAttempt(userId);
    if (!rateLimit.allowed) {
      return err(
        createAppError(
          "RATE_LIMITED",
          `Bulk Bin Generator rate limit reached. Wait ${rateLimit.retryAfterSeconds} seconds before retrying.`,
          {
            reason: TOPOLOGY_ERROR_REASONS.BULK_RATE_LIMIT_EXCEEDED,
            retry_after_seconds: rateLimit.retryAfterSeconds,
          },
        ),
      );
    }

    return ok(undefined);
  }

  async function executeBulkGenerate(
    userId: string,
    warehouseId: string,
    input: BulkGenerateBinsInput,
  ): Promise<Result<BulkGenerateBinsResult, AppError>> {
    const memberResult = await ports.requireWarehouseMember(userId, warehouseId);
    if (!memberResult.ok) return memberResult;

    const roleCheck = assertSystemAdministrator(memberResult.value.activeRole);
    if (!roleCheck.ok) return roleCheck;

    if (!isStorageMode(input.storageMode)) {
      return validationFieldError("storageMode", "Storage mode must be static or dynamic.");
    }
    const storageMode = input.storageMode;

    return ports.runInTransaction(async (transaction) => {
      const lockedWarehouse = await ports.lockWarehouseForUpdate(transaction, warehouseId);
      if (!lockedWarehouse) {
        return err(createResourceNotFoundError());
      }

      const zone = await ports.zones.lockZoneForUpdate(transaction, warehouseId, input.zoneId);
      if (!zone) {
        return err(createResourceNotFoundError());
      }

      const [currentActiveBinCount, startingHighestPickSequence] = await Promise.all([
        ports.bins.countActiveBinsInTx(transaction, warehouseId),
        ports.bins.getMaxPickSequenceInTx(transaction, warehouseId),
      ]);

      const planResult = generateBulkBinsPlan({
        zoneCode: zone.code,
        aisleFrom: input.aisleFrom,
        aisleTo: input.aisleTo,
        rackFrom: input.rackFrom,
        rackTo: input.rackTo,
        tierFrom: input.tierFrom,
        tierTo: input.tierTo,
        slotType: input.slotType,
        slotFrom: input.slotFrom,
        slotTo: input.slotTo,
        startingHighestPickSequence,
        storageMode,
        maxWeightKg: input.maxWeightKg,
        maxLengthCm: input.maxLengthCm,
        maxWidthCm: input.maxWidthCm,
        maxHeightCm: input.maxHeightCm,
        currentActiveBinCount,
        isSandbox: lockedWarehouse.isSandbox,
      });
      if (!planResult.ok) return planResult;

      const plannedBins = planResult.value;
      const conflicts = await ports.bins.findConflictingAddressesInTx(
        transaction,
        warehouseId,
        plannedBins.map((item) => item.canonicalAddress),
      );
      if (conflicts.length > 0) {
        const conflictingAddress = conflicts[0] ?? "";
        return err(
          createAppError(
            "CONFLICT",
            `Batch rejected: canonical address ${conflictingAddress} already exists in this warehouse.`,
            {
              reason: TOPOLOGY_ERROR_REASONS.BIN_ADDRESS_DUPLICATE,
              conflictingAddress,
              conflicting_address: conflictingAddress,
            },
          ),
        );
      }

      await ports.bins.insertBinsBatch(
        transaction,
        plannedBins.map((item) => ({
          id: ports.generateId(),
          warehouseId,
          zoneId: zone.id,
          aisle: item.aisle,
          rack: item.rack,
          tier: item.tier,
          slot: item.slot,
          canonicalAddress: item.canonicalAddress,
          tierLevel: item.tierLevel,
          storageMode: item.storageMode,
          pickSequence: item.pickSequence,
          maxWeightKg: item.maxWeightKg,
          maxLengthCm: item.maxLengthCm,
          maxWidthCm: item.maxWidthCm,
          maxHeightCm: item.maxHeightCm,
        })),
      );

      const first = plannedBins[0];
      const last = plannedBins.at(-1);
      if (!first || !last) {
        throw new Error("Expected at least one planned Bin after validation.");
      }

      return ok({
        createdCount: plannedBins.length,
        firstCanonicalAddress: first.canonicalAddress,
        lastCanonicalAddress: last.canonicalAddress,
        firstPickSequence: first.pickSequence,
        lastPickSequence: last.pickSequence,
        quotaSummary: buildQuotaSummary({
          activeBinCount: currentActiveBinCount + plannedBins.length,
          isSandbox: lockedWarehouse.isSandbox,
        }),
      });
    });
  }

  return {
    preflightBulkGenerate,
    executeBulkGenerate,
    async bulkGenerateBins(
      userId: string,
      warehouseId: string,
      input: BulkGenerateBinsInput,
    ): Promise<Result<BulkGenerateBinsResult, AppError>> {
      const preflight = await preflightBulkGenerate(userId, warehouseId);
      if (!preflight.ok) return preflight;
      return executeBulkGenerate(userId, warehouseId, input);
    },
  };
}
