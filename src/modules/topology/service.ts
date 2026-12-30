import { lockWarehouseForUpdate, requireWarehouseContext } from "@/modules/warehouses";
import { type DatabaseTransaction, withResultTransaction } from "@/shared/db/transaction";
import { type AppError, err, type Result } from "@/shared/errors";
import { generateUuidV7, isValidUuid } from "@/shared/ids";
import {
  CROSS_MODULE_PROVIDER_KEYS,
  getCrossModuleProviderOrDefault,
  setCrossModuleProvider,
} from "@/shared/runtime";
import {
  type BinDeactivateResult,
  type BinReactivateResult,
  createBinLifecycleUseCases,
  type DeleteBinResult,
} from "./application/bin-lifecycle-use-cases";
import { createBinsUseCases } from "./application/bins-use-cases";
import {
  type BulkGenerateBinsInput,
  type BulkGenerateBinsResult,
  createBulkGenerateUseCase,
} from "./application/bulk-generate-use-case";
import {
  type BinOccupancyPort,
  type InventoryFreezeRedirectPort,
  noopBinOccupancyProvider,
  noopInventoryFreezeRedirectProvider,
  type TopologyExtendedPorts,
} from "./application/ports";
import {
  type ActiveBinQuotaSummary,
  type BinDetailDto,
  type BinDirectoryPageDto,
  type BinDto,
  type BinFreezeEventDto,
  type BinSummaryDto,
  createResourceNotFoundError,
  createTopologyQueriesUseCases,
  type ZoneDto,
  type ZonePageDto,
  type ZoneSummaryDto,
} from "./application/queries";
import {
  type AutomaticShortPickFreezeResult,
  type BinFreezeMutationResult,
  type BinUnblockMutationResult,
  createSoftFreezeUseCases,
} from "./application/soft-freeze-use-cases";
import { createZonesUseCases } from "./application/zones-use-cases";
import { type StorageMode, validationFieldError, type ZoneType } from "./domain";
import {
  BinFreezeEventRepository,
  BinFreezeHoldRepository,
  BinRepository,
  BulkRateLimitRepository,
  ZoneRepository,
} from "./infrastructure";

export { noopBinOccupancyProvider, noopInventoryFreezeRedirectProvider };

export function setBinOccupancyProvider(provider: BinOccupancyPort): void {
  setCrossModuleProvider(CROSS_MODULE_PROVIDER_KEYS.TOPOLOGY_BIN_OCCUPANCY, provider);
}

export function setInventoryFreezeRedirectProvider(provider: InventoryFreezeRedirectPort): void {
  setCrossModuleProvider(CROSS_MODULE_PROVIDER_KEYS.TOPOLOGY_FREEZE_REDIRECT, provider);
}

export function buildDefaultTopologyPorts(): TopologyExtendedPorts {
  const zoneRepository = new ZoneRepository();
  const binRepository = new BinRepository();
  const freezeEventRepository = new BinFreezeEventRepository();
  const freezeHoldRepository = new BinFreezeHoldRepository();
  const bulkRateLimitRepository = new BulkRateLimitRepository();

  return {
    generateId: () => generateUuidV7(),
    runInTransaction: (work) => withResultTransaction((transaction) => work(transaction)),
    requireWarehouseMember: async (userId, warehouseId) => {
      const contextResult = await requireWarehouseContext(userId, warehouseId);
      if (!contextResult.ok) {
        return err(createResourceNotFoundError());
      }
      return {
        ok: true,
        value: {
          warehouseId: contextResult.value.warehouse.id,
          activeRole: contextResult.value.activeRole,
          isSandbox: contextResult.value.warehouse.isSandbox,
        },
      };
    },
    lockWarehouseForUpdate: (transaction, warehouseId) =>
      lockWarehouseForUpdate(transaction as DatabaseTransaction, warehouseId),
    occupancyProvider: getCrossModuleProviderOrDefault<BinOccupancyPort>(
      CROSS_MODULE_PROVIDER_KEYS.TOPOLOGY_BIN_OCCUPANCY,
      noopBinOccupancyProvider,
    ),
    inventoryFreezeRedirectProvider: getCrossModuleProviderOrDefault<InventoryFreezeRedirectPort>(
      CROSS_MODULE_PROVIDER_KEYS.TOPOLOGY_FREEZE_REDIRECT,
      noopInventoryFreezeRedirectProvider,
    ),
    bulkRateLimit: {
      consumeBulkAttempt: (userId, now) => bulkRateLimitRepository.consumeBulkAttempt(userId, now),
    },
    zones: {
      listByWarehouse: (warehouseId, options) =>
        zoneRepository.listByWarehouse(warehouseId, options),
      findById: (warehouseId, zoneId) => zoneRepository.findById(warehouseId, zoneId),
      findByIdInTx: (transaction, warehouseId, zoneId) =>
        zoneRepository.findByIdInTx(transaction as DatabaseTransaction, warehouseId, zoneId),
      lockZoneForUpdate: (transaction, warehouseId, zoneId) =>
        zoneRepository.lockZoneForUpdate(transaction as DatabaseTransaction, warehouseId, zoneId),
      findByCodeInTx: (transaction, warehouseId, normalizedCode) =>
        zoneRepository.findByCodeInTx(
          transaction as DatabaseTransaction,
          warehouseId,
          normalizedCode,
        ),
      countBinsInZoneInTx: (transaction, warehouseId, zoneId) =>
        zoneRepository.countBinsInZoneInTx(transaction as DatabaseTransaction, warehouseId, zoneId),
      insertZone: (transaction, input) =>
        zoneRepository.insertZone(transaction as DatabaseTransaction, input),
      updateZone: (transaction, warehouseId, zoneId, input) =>
        zoneRepository.updateZone(transaction as DatabaseTransaction, warehouseId, zoneId, input),
      deleteZone: (transaction, warehouseId, zoneId) =>
        zoneRepository.deleteZone(transaction as DatabaseTransaction, warehouseId, zoneId),
    },
    bins: {
      listDirectory: (warehouseId, filters) => binRepository.listDirectory(warehouseId, filters),
      findSummaryById: (warehouseId, binId) => binRepository.findSummaryById(warehouseId, binId),
      lockBinForUpdate: (transaction, warehouseId, binId) =>
        binRepository.lockBinForUpdate(transaction as DatabaseTransaction, warehouseId, binId),
      findByCanonicalAddressInTx: (transaction, warehouseId, canonicalAddress) =>
        binRepository.findByCanonicalAddressInTx(
          transaction as DatabaseTransaction,
          warehouseId,
          canonicalAddress,
        ),
      findConflictingAddressesInTx: (transaction, warehouseId, canonicalAddresses) =>
        binRepository.findConflictingAddressesInTx(
          transaction as DatabaseTransaction,
          warehouseId,
          canonicalAddresses,
        ),
      countActiveBinsInTx: (transaction, warehouseId) =>
        binRepository.countActiveBinsInTx(transaction as DatabaseTransaction, warehouseId),
      countActiveBinsReadOnly: (warehouseId) => binRepository.countActiveBinsReadOnly(warehouseId),
      getMaxPickSequenceInTx: (transaction, warehouseId) =>
        binRepository.getMaxPickSequenceInTx(transaction as DatabaseTransaction, warehouseId),
      countActiveUnfrozenInZoneTypeInTx: (transaction, warehouseId, zoneType) =>
        binRepository.countActiveUnfrozenInZoneTypeInTx(
          transaction as DatabaseTransaction,
          warehouseId,
          zoneType,
        ),
      insertBin: (transaction, input) =>
        binRepository.insertBin(transaction as DatabaseTransaction, input),
      insertBinsBatch: (transaction, inputs) =>
        binRepository.insertBinsBatch(transaction as DatabaseTransaction, inputs),
      updateMutableAttributes: (transaction, warehouseId, binId, input) =>
        binRepository.updateMutableAttributes(
          transaction as DatabaseTransaction,
          warehouseId,
          binId,
          input,
        ),
      updateActiveState: (transaction, warehouseId, binId, isActive) =>
        binRepository.updateActiveState(
          transaction as DatabaseTransaction,
          warehouseId,
          binId,
          isActive,
        ),
      updateFrozenState: (transaction, warehouseId, binId, isFrozen) =>
        binRepository.updateFrozenState(
          transaction as DatabaseTransaction,
          warehouseId,
          binId,
          isFrozen,
        ),
      deleteBin: (transaction, warehouseId, binId) =>
        binRepository.deleteBin(transaction as DatabaseTransaction, warehouseId, binId),
    },
    freezeEvents: {
      listByBin: (warehouseId, binId) => freezeEventRepository.listByBin(warehouseId, binId),
      hasFreezeHistory: (transaction, warehouseId, binId) =>
        freezeEventRepository.hasFreezeHistory(
          transaction as DatabaseTransaction,
          warehouseId,
          binId,
        ),
      insertEvent: (transaction, input) =>
        freezeEventRepository.insertEvent(transaction as DatabaseTransaction, input),
    },
    freezeHolds: {
      listByBin: (warehouseId, binId) => freezeHoldRepository.listByBin(warehouseId, binId),
      findActiveByBinInTx: (transaction, warehouseId, binId) =>
        freezeHoldRepository.findActiveByBinInTx(
          transaction as DatabaseTransaction,
          warehouseId,
          binId,
        ),
      findByIdInTx: (transaction, warehouseId, binId, holdId) =>
        freezeHoldRepository.findByIdInTx(
          transaction as DatabaseTransaction,
          warehouseId,
          binId,
          holdId,
        ),
      insertHoldInTx: (transaction, input) =>
        freezeHoldRepository.insertHoldInTx(transaction as DatabaseTransaction, input),
      releaseHoldInTx: (transaction, input) =>
        freezeHoldRepository.releaseHoldInTx(transaction as DatabaseTransaction, input),
      releaseByOriginsInTx: (transaction, input) =>
        freezeHoldRepository.releaseByOriginsInTx(transaction as DatabaseTransaction, input),
    },
  };
}

async function withTopologyAuditLog<TValue>(
  operation: string,
  warehouseId: string,
  actorUserId: string,
  run: () => Promise<Result<TValue, AppError>>,
): Promise<Result<TValue, AppError>> {
  const startedAt = Date.now();
  const outcome = await run();
  const durationMs = Date.now() - startedAt;
  const logPayload = {
    module: "topology",
    operation,
    warehouseId,
    actorUserId,
    durationMs,
    outcome: outcome.ok ? "ok" : outcome.error.code,
  };
  console.info(JSON.stringify(logPayload));
  return outcome;
}

export async function listZones(
  userId: string,
  warehouseId: string,
  options?: { readonly zoneType?: ZoneType; readonly after?: string; readonly limit?: number },
): Promise<Result<ZonePageDto, AppError>> {
  if (!isValidUuid(userId) || !isValidUuid(warehouseId)) {
    return err(createResourceNotFoundError());
  }
  if (options?.after && !isValidUuid(options.after)) {
    return validationFieldError("after", "Cursor must be a valid UUID.");
  }
  return withTopologyAuditLog("listZones", warehouseId, userId, () =>
    createTopologyQueriesUseCases(buildDefaultTopologyPorts()).listZones(
      userId,
      warehouseId,
      options,
    ),
  );
}

export async function listBins(
  userId: string,
  warehouseId: string,
  filters?: {
    readonly zoneId?: string;
    readonly zoneType?: ZoneType;
    readonly search?: string;
    readonly storageMode?: StorageMode;
    readonly isActive?: boolean;
    readonly isFrozen?: boolean;
    readonly after?: string;
    readonly limit?: number;
  },
): Promise<Result<BinDirectoryPageDto, AppError>> {
  if (!isValidUuid(userId) || !isValidUuid(warehouseId)) {
    return err(createResourceNotFoundError());
  }
  if (filters?.zoneId && !isValidUuid(filters.zoneId)) {
    return validationFieldError("zoneId", "Zone ID filter must be a valid UUID.");
  }
  if (filters?.after && !isValidUuid(filters.after)) {
    return validationFieldError("after", "Cursor must be a valid UUID.");
  }
  return withTopologyAuditLog("listBins", warehouseId, userId, () =>
    createTopologyQueriesUseCases(buildDefaultTopologyPorts()).listBins(
      userId,
      warehouseId,
      filters,
    ),
  );
}

export async function getBinDetail(
  userId: string,
  warehouseId: string,
  binId: string,
): Promise<Result<BinDetailDto, AppError>> {
  if (!isValidUuid(userId) || !isValidUuid(warehouseId) || !isValidUuid(binId)) {
    return err(createResourceNotFoundError());
  }
  return withTopologyAuditLog("getBinDetail", warehouseId, userId, () =>
    createTopologyQueriesUseCases(buildDefaultTopologyPorts()).getBinDetail(
      userId,
      warehouseId,
      binId,
    ),
  );
}

export async function createZone(
  userId: string,
  warehouseId: string,
  input: { readonly code: string; readonly displayName: string; readonly zoneType: string },
): Promise<Result<ZoneDto, AppError>> {
  if (!isValidUuid(userId) || !isValidUuid(warehouseId)) {
    return err(createResourceNotFoundError());
  }
  return withTopologyAuditLog("createZone", warehouseId, userId, () =>
    createZonesUseCases(buildDefaultTopologyPorts()).createZone(userId, warehouseId, input),
  );
}

export async function updateZone(
  userId: string,
  warehouseId: string,
  zoneId: string,
  input: { readonly code?: string; readonly displayName: string; readonly zoneType?: string },
): Promise<Result<ZoneDto, AppError>> {
  if (!isValidUuid(userId) || !isValidUuid(warehouseId) || !isValidUuid(zoneId)) {
    return err(createResourceNotFoundError());
  }
  return withTopologyAuditLog("updateZone", warehouseId, userId, () =>
    createZonesUseCases(buildDefaultTopologyPorts()).updateZone(userId, warehouseId, zoneId, input),
  );
}

export async function deleteZone(
  userId: string,
  warehouseId: string,
  zoneId: string,
): Promise<Result<{ readonly deletedZoneId: string }, AppError>> {
  if (!isValidUuid(userId) || !isValidUuid(warehouseId) || !isValidUuid(zoneId)) {
    return err(createResourceNotFoundError());
  }
  return withTopologyAuditLog("deleteZone", warehouseId, userId, () =>
    createZonesUseCases(buildDefaultTopologyPorts()).deleteZone(userId, warehouseId, zoneId),
  );
}

export async function createBin(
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
  if (!isValidUuid(userId) || !isValidUuid(warehouseId) || !isValidUuid(input.zoneId)) {
    return err(createResourceNotFoundError());
  }
  return withTopologyAuditLog("createBin", warehouseId, userId, () =>
    createBinsUseCases(buildDefaultTopologyPorts()).createBin(userId, warehouseId, input),
  );
}

export async function updateBin(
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
  if (!isValidUuid(userId) || !isValidUuid(warehouseId) || !isValidUuid(binId)) {
    return err(createResourceNotFoundError());
  }
  return withTopologyAuditLog("updateBin", warehouseId, userId, () =>
    createBinsUseCases(buildDefaultTopologyPorts()).updateBin(userId, warehouseId, binId, input),
  );
}

export async function preflightBulkGenerateBins(
  userId: string,
  warehouseId: string,
): Promise<Result<void, AppError>> {
  if (!isValidUuid(userId) || !isValidUuid(warehouseId)) {
    return err(createResourceNotFoundError());
  }
  return withTopologyAuditLog("preflightBulkGenerateBins", warehouseId, userId, () =>
    createBulkGenerateUseCase(buildDefaultTopologyPorts()).preflightBulkGenerate(
      userId,
      warehouseId,
    ),
  );
}

export async function executeBulkGenerateBinsAfterPreflight(
  userId: string,
  warehouseId: string,
  input: BulkGenerateBinsInput,
): Promise<Result<BulkGenerateBinsResult, AppError>> {
  if (!isValidUuid(userId) || !isValidUuid(warehouseId) || !isValidUuid(input.zoneId)) {
    return err(createResourceNotFoundError());
  }
  return withTopologyAuditLog("bulkGenerateBins", warehouseId, userId, () =>
    createBulkGenerateUseCase(buildDefaultTopologyPorts()).executeBulkGenerate(
      userId,
      warehouseId,
      input,
    ),
  );
}

export async function bulkGenerateBins(
  userId: string,
  warehouseId: string,
  input: BulkGenerateBinsInput,
): Promise<Result<BulkGenerateBinsResult, AppError>> {
  if (!isValidUuid(userId) || !isValidUuid(warehouseId) || !isValidUuid(input.zoneId)) {
    return err(createResourceNotFoundError());
  }
  return withTopologyAuditLog("bulkGenerateBins", warehouseId, userId, () =>
    createBulkGenerateUseCase(buildDefaultTopologyPorts()).bulkGenerateBins(
      userId,
      warehouseId,
      input,
    ),
  );
}

export async function deactivateBin(
  userId: string,
  warehouseId: string,
  binId: string,
): Promise<Result<BinDeactivateResult, AppError>> {
  if (!isValidUuid(userId) || !isValidUuid(warehouseId) || !isValidUuid(binId)) {
    return err(createResourceNotFoundError());
  }
  return withTopologyAuditLog("deactivateBin", warehouseId, userId, () =>
    createBinLifecycleUseCases(buildDefaultTopologyPorts()).deactivateBin(
      userId,
      warehouseId,
      binId,
    ),
  );
}

export async function deleteBin(
  userId: string,
  warehouseId: string,
  binId: string,
): Promise<Result<DeleteBinResult, AppError>> {
  if (!isValidUuid(userId) || !isValidUuid(warehouseId) || !isValidUuid(binId)) {
    return err(createResourceNotFoundError());
  }
  return withTopologyAuditLog("deleteBin", warehouseId, userId, () =>
    createBinLifecycleUseCases(buildDefaultTopologyPorts()).deleteBin(userId, warehouseId, binId),
  );
}

export async function reactivateBin(
  userId: string,
  warehouseId: string,
  binId: string,
): Promise<Result<BinReactivateResult, AppError>> {
  if (!isValidUuid(userId) || !isValidUuid(warehouseId) || !isValidUuid(binId)) {
    return err(createResourceNotFoundError());
  }
  return withTopologyAuditLog("reactivateBin", warehouseId, userId, () =>
    createBinLifecycleUseCases(buildDefaultTopologyPorts()).reactivateBin(
      userId,
      warehouseId,
      binId,
    ),
  );
}

export async function softFreezeBin(
  userId: string,
  warehouseId: string,
  binId: string,
  input: { readonly reasonCode: string; readonly note?: string | null },
): Promise<Result<BinFreezeMutationResult, AppError>> {
  if (!isValidUuid(userId) || !isValidUuid(warehouseId) || !isValidUuid(binId)) {
    return err(createResourceNotFoundError());
  }
  return withTopologyAuditLog("softFreezeBin", warehouseId, userId, () =>
    createSoftFreezeUseCases(buildDefaultTopologyPorts()).softFreezeBin(
      userId,
      warehouseId,
      binId,
      input,
    ),
  );
}

export async function unblockBin(
  userId: string,
  warehouseId: string,
  binId: string,
  input: { readonly reasonCode: string; readonly note?: string | null },
): Promise<Result<BinUnblockMutationResult, AppError>> {
  if (!isValidUuid(userId) || !isValidUuid(warehouseId) || !isValidUuid(binId)) {
    return err(createResourceNotFoundError());
  }
  return withTopologyAuditLog("unblockBin", warehouseId, userId, () =>
    createSoftFreezeUseCases(buildDefaultTopologyPorts()).unblockBin(
      userId,
      warehouseId,
      binId,
      input,
    ),
  );
}

/**
 * Isolated internal transactional Soft Freeze for downstream Steps 7-8 short-pick discrepancies
 * (ADR-0006). Never exposed as a Server Action or UI manual option.
 */
export async function applyAutomaticShortPickFreeze(
  transaction: DatabaseTransaction,
  input: {
    readonly warehouseId: string;
    readonly binId: string;
    readonly actorUserId: string;
    readonly note?: string | null;
  },
): Promise<Result<AutomaticShortPickFreezeResult, AppError>> {
  if (
    !isValidUuid(input.warehouseId) ||
    !isValidUuid(input.binId) ||
    !isValidUuid(input.actorUserId)
  ) {
    return err(createResourceNotFoundError());
  }
  return withTopologyAuditLog(
    "applyAutomaticShortPickFreeze",
    input.warehouseId,
    input.actorUserId,
    () =>
      createSoftFreezeUseCases(buildDefaultTopologyPorts()).applyAutomaticShortPickFreeze(
        transaction,
        input,
      ),
  );
}

/**
 * Narrow transactional lookup consumed by `catalog` (ADR-0002) to block SKU or
 * packaging barcodes that match any active or inactive Bin canonical address.
 */
export async function hasBinCanonicalAddressInTx(
  transaction: DatabaseTransaction,
  warehouseId: string,
  normalizedBarcode: string,
): Promise<boolean> {
  if (!isValidUuid(warehouseId)) {
    return false;
  }
  const binRepository = new BinRepository();
  return binRepository.existsByCanonicalAddressInTx(transaction, warehouseId, normalizedBarcode);
}

export async function listBinFreezeHolds(userId: string, warehouseId: string, binId: string) {
  if (!isValidUuid(userId) || !isValidUuid(warehouseId) || !isValidUuid(binId)) {
    return err(createResourceNotFoundError());
  }
  return withTopologyAuditLog("listBinFreezeHolds", warehouseId, userId, () =>
    createSoftFreezeUseCases(buildDefaultTopologyPorts()).listBinFreezeHolds(
      userId,
      warehouseId,
      binId,
    ),
  );
}

export async function layerManualFreezeHold(
  userId: string,
  warehouseId: string,
  binId: string,
  input: { readonly reasonCode: string; readonly note?: string | null },
) {
  if (!isValidUuid(userId) || !isValidUuid(warehouseId) || !isValidUuid(binId)) {
    return err(createResourceNotFoundError());
  }
  return withTopologyAuditLog("layerManualFreezeHold", warehouseId, userId, () =>
    createSoftFreezeUseCases(buildDefaultTopologyPorts()).layerManualFreezeHold(
      userId,
      warehouseId,
      binId,
      input,
    ),
  );
}

export async function releaseManualFreezeHold(
  userId: string,
  warehouseId: string,
  binId: string,
  holdId: string,
  input: {
    readonly mode: "manual_only" | "full_unblock";
    readonly releaseReasonCode: string;
    readonly releaseNote?: string | null;
  },
) {
  if (
    !isValidUuid(userId) ||
    !isValidUuid(warehouseId) ||
    !isValidUuid(binId) ||
    !isValidUuid(holdId)
  ) {
    return err(createResourceNotFoundError());
  }
  return withTopologyAuditLog("releaseManualFreezeHold", warehouseId, userId, () =>
    createSoftFreezeUseCases(buildDefaultTopologyPorts()).releaseManualFreezeHold(
      userId,
      warehouseId,
      binId,
      holdId,
      input,
    ),
  );
}

export async function acquireFreezeHoldInTx(
  transaction: DatabaseTransaction,
  input: {
    readonly warehouseId: string;
    readonly binId: string;
    readonly actorUserId: string;
    readonly holdOrigin: "manual" | "short_pick" | "cycle_count";
    readonly reasonCode: string;
    readonly note?: string | null;
  },
) {
  if (
    !isValidUuid(input.warehouseId) ||
    !isValidUuid(input.binId) ||
    !isValidUuid(input.actorUserId)
  ) {
    return err(createResourceNotFoundError());
  }
  return createSoftFreezeUseCases(buildDefaultTopologyPorts()).acquireFreezeHoldInTx(
    transaction,
    input,
  );
}

export async function releaseFreezeHoldsByOriginInTx(
  transaction: DatabaseTransaction,
  input: {
    readonly warehouseId: string;
    readonly binId: string;
    readonly actorUserId: string;
    readonly origins: readonly ("manual" | "short_pick" | "cycle_count")[];
    readonly releaseReasonCode: string;
    readonly releaseNote?: string | null;
  },
) {
  if (
    !isValidUuid(input.warehouseId) ||
    !isValidUuid(input.binId) ||
    !isValidUuid(input.actorUserId)
  ) {
    return err(createResourceNotFoundError());
  }
  return createSoftFreezeUseCases(buildDefaultTopologyPorts()).releaseFreezeHoldsByOriginInTx(
    transaction,
    input,
  );
}

export async function listActiveFreezeHoldsForBinInTx(
  transaction: DatabaseTransaction,
  warehouseId: string,
  binId: string,
) {
  if (!isValidUuid(warehouseId) || !isValidUuid(binId)) {
    return [];
  }
  return new BinFreezeHoldRepository().findActiveByBinInTx(transaction, warehouseId, binId);
}

export type {
  ActiveBinQuotaSummary,
  AutomaticShortPickFreezeResult,
  BinDeactivateResult,
  BinDetailDto,
  BinDirectoryPageDto,
  BinDto,
  BinFreezeEventDto,
  BinFreezeMutationResult,
  BinOccupancyPort,
  BinReactivateResult,
  BinSummaryDto,
  BinUnblockMutationResult,
  BulkGenerateBinsInput,
  BulkGenerateBinsResult,
  DeleteBinResult,
  InventoryFreezeRedirectPort,
  ZoneDto,
  ZonePageDto,
  ZoneSummaryDto,
};
