import { setCatalogUsageProvider } from "@/modules/catalog";
import { setBinOccupancyProvider, setInventoryFreezeRedirectProvider } from "@/modules/topology";
import { lockWarehouseForUpdate, requireWarehouseContext } from "@/modules/warehouses";
import { type DatabaseTransaction, withTransaction } from "@/shared/db/transaction";
import { type AppError, err, ok, type Result } from "@/shared/errors";
import { generateUuidV7, isValidUuid } from "@/shared/ids";
import {
  type AllocateStockFefoFifoInput,
  allocateStockFefoFifoInTx as allocateStockFefoFifoInTxUseCase,
  allocateStockFefoFifoUseCase,
  type ReleaseStockAllocationInput,
  releaseStockAllocationInTx as releaseStockAllocationInTxUseCase,
  releaseStockAllocationUseCase,
} from "./application/fefo-fifo-use-cases";
import {
  createLostAndFoundAdjustmentUseCase,
  type LostAndFoundAdjustmentInput,
  type StockMutationOutcome,
} from "./application/lost-and-found-use-cases";
import {
  createManualStockMoveUseCase,
  type ManualStockMoveInput,
} from "./application/manual-move-use-cases";
import {
  type ExpectedCommitmentRecord,
  type InventoryAppPorts,
  noopReservationRelocationPort,
  type PutawayRuleRecord,
  type ReservationRelocationPort,
} from "./application/ports";
import {
  type PutawaySuggestionOutcome,
  type RedirectExpectedOnSoftFreezeInTxInput,
  type ReleaseExpectedCommitmentInput,
  redirectExpectedOnSoftFreezeInTx as redirectExpectedOnSoftFreezeInTxUseCase,
  releaseExpectedCommitmentInTx as releaseExpectedCommitmentInTxUseCase,
  releaseExpectedCommitmentUseCase,
  type SoftFreezeRedirectOutcome,
  type SuggestAndCommitPutawayInput,
  suggestAndCommitPutawayInTx as suggestAndCommitPutawayInTxUseCase,
  suggestAndCommitPutawayUseCase,
} from "./application/putaway-expected-use-cases";
import {
  type CreatePutawayRuleInput,
  createPutawayRuleUseCase,
  deletePutawayRuleUseCase,
  type UpdatePutawayRuleInput,
  updatePutawayRuleUseCase,
} from "./application/putaway-rules-use-cases";
import {
  executeAuthorizedWarehouseReadQuery,
  type PreviewFefoFifoInput,
  previewFefoFifoAllocationQuery,
} from "./application/queries";
import {
  type PostVirtualLocationTransferInput,
  postVirtualLocationTransferInTx as postVirtualLocationTransferInTxUseCase,
  postVirtualLocationTransferUseCase,
} from "./application/virtual-posting-use-cases";
import {
  type AllocationMode,
  type AllocationSlice,
  createInventoryNotFoundError,
  type FefoFifoSelectionOutcome,
} from "./domain";
import {
  type BoundaryTotalsSummary,
  type DirectoryCursorPage,
  ExpectedCommitmentRepository,
  InventoryCrossModuleLookupRepository,
  type InventoryFreezeRedirectPort,
  InventoryQueryRepository,
  liveBinOccupancyProvider,
  liveCatalogUsageProvider,
  type PutawayRuleDirectoryItem,
  type PutawayRuleListFilters,
  PutawayRuleRepository,
  type ReconciliationSummary,
  type StockLedgerDirectoryItem,
  type StockLedgerListFilters,
  StockLedgerRepository,
  type StockQuantDirectoryItem,
  type StockQuantListFilters,
  StockQuantRepository,
  WriteRateLimitRepository,
} from "./infrastructure";

let reservationRelocationProvider: ReservationRelocationPort = noopReservationRelocationPort;
let crossModuleProvidersRegistered = false;

export function setReservationRelocationProvider(provider: ReservationRelocationPort): void {
  reservationRelocationProvider = provider;
}

export function buildDefaultInventoryPorts(): InventoryAppPorts {
  const lookupRepo = new InventoryCrossModuleLookupRepository();
  const putawayRepo = new PutawayRuleRepository();
  const quantRepo = new StockQuantRepository();
  const ledgerRepo = new StockLedgerRepository();
  const expectedRepo = new ExpectedCommitmentRepository();
  const rateLimitRepo = new WriteRateLimitRepository();
  const queryRepo = new InventoryQueryRepository();

  return {
    generateId: () => generateUuidV7(),
    now: () => new Date(),
    runInTransaction: (work) => withTransaction((transaction) => work(transaction)),
    requireWarehouseMember: async (userId, warehouseId) => {
      const contextResult = await requireWarehouseContext(userId, warehouseId);
      if (!contextResult.ok) {
        return err(createInventoryNotFoundError("Warehouse"));
      }
      return ok({
        warehouseId: contextResult.value.warehouse.id,
        activeRole: contextResult.value.activeRole,
        isSandbox: contextResult.value.warehouse.isSandbox,
        timezone: contextResult.value.warehouse.timezone,
      });
    },
    lockWarehouseForUpdate: async (transaction, warehouseId) => {
      const locked = await lockWarehouseForUpdate(transaction as DatabaseTransaction, warehouseId);
      if (!locked) {
        return null;
      }
      const timezone = await lookupRepo.findWarehouseTimezoneInTx(transaction, warehouseId);
      return {
        id: locked.id,
        timezone: timezone ?? "Europe/Kyiv",
        isSandbox: locked.isSandbox,
      };
    },
    writeRateLimit: {
      consumeWriteAttempt: (warehouseId, userId, now) =>
        rateLimitRepo.consumeWriteAttempt(warehouseId, userId, now),
    },
    topology: {
      findZoneByIdInTx: (tx, wh, zoneId) => lookupRepo.findZoneByIdInTx(tx, wh, zoneId),
      findBinByIdInTx: (tx, wh, binId) => lookupRepo.findBinByIdInTx(tx, wh, binId),
      findBinByIdInTxForUpdate: (tx, wh, binId) =>
        lookupRepo.findBinByIdInTxForUpdate(tx, wh, binId),
    },
    catalog: {
      findSkuByIdInTx: (tx, wh, skuId) => lookupRepo.findSkuByIdInTx(tx, wh, skuId),
      findCategoryByIdInTx: (tx, wh, catId) => lookupRepo.findCategoryByIdInTx(tx, wh, catId),
      findPackagingByIdInTx: (tx, wh, pkgId) => lookupRepo.findPackagingByIdInTx(tx, wh, pkgId),
      findBatchByIdInTx: (tx, wh, batchId) => lookupRepo.findBatchByIdInTx(tx, wh, batchId),
    },
    putawayRules: {
      findByIdInTxForUpdate: (tx, wh, ruleId) => putawayRepo.findByIdInTxForUpdate(tx, wh, ruleId),
      findActiveStaticRuleForBinInTx: (tx, wh, binId, excludeId) =>
        putawayRepo.findActiveStaticRuleForBinInTx(tx, wh, binId, excludeId),
      hasActiveStaticRuleForBinAndSkuInTx: (tx, wh, binId, skuId) =>
        putawayRepo.hasActiveStaticRuleForBinAndSkuInTx(tx, wh, binId, skuId),
      listActiveForCascadeInTx: (tx, wh) => putawayRepo.listActiveForCascadeInTx(tx, wh),
      hasLedgerOrExpectedReferencesInTx: (tx, wh, ruleId) =>
        putawayRepo.hasLedgerOrExpectedReferencesInTx(tx, wh, ruleId),
      insertRule: (tx, input) => putawayRepo.insertRule(tx, input),
      updateRule: (tx, wh, ruleId, patch) => putawayRepo.updateRule(tx, wh, ruleId, patch),
      deleteRule: (tx, wh, ruleId) => putawayRepo.deleteRule(tx, wh, ruleId),
    },
    stockQuants: {
      ensureAndLockQuantsInTx: (tx, wh, keys) => quantRepo.ensureAndLockQuantsInTx(tx, wh, keys),
      lockQuantByNaturalKeyIfExistsInTx: (tx, wh, key) =>
        quantRepo.lockQuantByNaturalKeyIfExistsInTx(tx, wh, key),
      updateQuantBalancesInTx: (tx, wh, quantId, patch) =>
        quantRepo.updateQuantBalancesInTx(tx, wh, quantId, patch),
      listFefoCandidatesInTxForUpdate: (tx, wh, skuId) =>
        quantRepo.listFefoCandidatesInTxForUpdate(tx, wh, skuId),
      listFefoCandidatesReadOnly: (tx, wh, skuId) =>
        quantRepo.listFefoCandidatesReadOnly(tx, wh, skuId),
      listPutawayCandidateBinsInTx: (tx, wh) => quantRepo.listPutawayCandidateBinsInTx(tx, wh),
      getBinLoadTotalsInTx: (tx, wh, binId) => quantRepo.getBinLoadTotalsInTx(tx, wh, binId),
    },
    stockLedger: {
      insertEntryInTx: (tx, input) => ledgerRepo.insertEntryInTx(tx, input),
    },
    expectedCommitments: {
      insertCommitmentInTx: (tx, input) => expectedRepo.insertCommitmentInTx(tx, input),
      findByIdInTxForUpdate: (tx, wh, id) => expectedRepo.findByIdInTxForUpdate(tx, wh, id),
      listActiveByBinInTxForUpdate: (tx, wh, binId) =>
        expectedRepo.listActiveByBinInTxForUpdate(tx, wh, binId),
      updateCommitmentStatusInTx: (tx, wh, id, status, isUnplaced) =>
        expectedRepo.updateCommitmentStatusInTx(tx, wh, id, status, isUnplaced),
      redirectCommitmentBinInTx: (tx, wh, id, patch) =>
        expectedRepo.redirectCommitmentBinInTx(tx, wh, id, patch),
    },
    reservationRelocation: reservationRelocationProvider,
    queries: {
      listStockQuants: (wh, filters) =>
        queryRepo.listStockQuants(wh, filters as unknown as StockQuantListFilters),
      listStockLedgerEntries: (wh, filters) =>
        queryRepo.listStockLedgerEntries(wh, filters as unknown as StockLedgerListFilters),
      listPutawayRules: (wh, filters) =>
        queryRepo.listPutawayRules(wh, filters as unknown as PutawayRuleListFilters),
    },
  };
}

export const liveInventoryFreezeRedirectProvider: InventoryFreezeRedirectPort = {
  async redirectExpectedOnSoftFreezeInTx(
    transaction: unknown,
    warehouseId: string,
    frozenBinId: string,
    actorUserId: string,
  ) {
    const result = await redirectExpectedOnSoftFreezeInTxUseCase(buildDefaultInventoryPorts(), {
      transaction,
      warehouseId,
      frozenBinId,
      actorUserId,
    });
    if (!result.ok) {
      return { redirectedCount: 0, unplacedCount: 0 };
    }
    return {
      redirectedCount: result.value.redirectedCount,
      unplacedCount: result.value.unplacedCount,
    };
  },
};

export function registerInventoryCrossModuleProviders(): void {
  if (crossModuleProvidersRegistered) {
    return;
  }
  setBinOccupancyProvider(liveBinOccupancyProvider);
  setInventoryFreezeRedirectProvider(liveInventoryFreezeRedirectProvider);
  setCatalogUsageProvider(liveCatalogUsageProvider);
  crossModuleProvidersRegistered = true;
}

async function withInventoryAuditLog<TValue>(
  operation: string,
  warehouseId: string,
  actorUserId: string,
  work: () => Promise<Result<TValue, AppError>>,
): Promise<Result<TValue, AppError>> {
  const startedAt = Date.now();
  try {
    const result = await work();
    console.info(
      JSON.stringify({
        module: "inventory",
        operation,
        warehouseId,
        actorUserId,
        durationMs: Date.now() - startedAt,
        outcome: result.ok ? "ok" : result.error.code,
      }),
    );
    return result;
  } catch (error) {
    console.error(
      JSON.stringify({
        module: "inventory",
        operation,
        warehouseId,
        actorUserId,
        durationMs: Date.now() - startedAt,
        outcome: "ERROR",
        error: error instanceof Error ? error.message : String(error),
      }),
    );
    throw error;
  }
}

export async function listStockQuants(
  actorUserId: string,
  warehouseId: string,
  filters: StockQuantListFilters,
): Promise<
  Result<
    DirectoryCursorPage<StockQuantDirectoryItem> & {
      readonly reconciliation: ReconciliationSummary;
      readonly unplacedCommitmentsCount: number;
      readonly unplacedCommitments: readonly ExpectedCommitmentRecord[];
    },
    AppError
  >
> {
  if (!isValidUuid(actorUserId) || !isValidUuid(warehouseId)) {
    return err(createInventoryNotFoundError("Warehouse"));
  }
  const ports = buildDefaultInventoryPorts();
  const queryRepo = new InventoryQueryRepository();
  return withInventoryAuditLog("listStockQuants", warehouseId, actorUserId, () =>
    executeAuthorizedWarehouseReadQuery({
      ports,
      warehouseId,
      actorUserId,
      runQuery: (wh, f) => queryRepo.listStockQuants(wh, f),
      filters,
    }),
  );
}

export async function listStockLedgerEntries(
  actorUserId: string,
  warehouseId: string,
  filters: StockLedgerListFilters,
): Promise<
  Result<
    DirectoryCursorPage<StockLedgerDirectoryItem> & {
      readonly boundaryTotals: BoundaryTotalsSummary;
    },
    AppError
  >
> {
  if (!isValidUuid(actorUserId) || !isValidUuid(warehouseId)) {
    return err(createInventoryNotFoundError("Warehouse"));
  }
  const ports = buildDefaultInventoryPorts();
  const queryRepo = new InventoryQueryRepository();
  return withInventoryAuditLog("listStockLedgerEntries", warehouseId, actorUserId, () =>
    executeAuthorizedWarehouseReadQuery({
      ports,
      warehouseId,
      actorUserId,
      runQuery: (wh, f) => queryRepo.listStockLedgerEntries(wh, f),
      filters,
    }),
  );
}

export async function listPutawayRules(
  actorUserId: string,
  warehouseId: string,
  filters: PutawayRuleListFilters,
): Promise<Result<DirectoryCursorPage<PutawayRuleDirectoryItem>, AppError>> {
  if (!isValidUuid(actorUserId) || !isValidUuid(warehouseId)) {
    return err(createInventoryNotFoundError("Warehouse"));
  }
  const ports = buildDefaultInventoryPorts();
  const queryRepo = new InventoryQueryRepository();
  return withInventoryAuditLog("listPutawayRules", warehouseId, actorUserId, () =>
    executeAuthorizedWarehouseReadQuery({
      ports,
      warehouseId,
      actorUserId,
      runQuery: (wh, f) => queryRepo.listPutawayRules(wh, f),
      filters,
    }),
  );
}

export async function createPutawayRule(
  actorUserId: string,
  warehouseId: string,
  input: Omit<CreatePutawayRuleInput, "actorUserId" | "warehouseId">,
): Promise<Result<PutawayRuleRecord, AppError>> {
  if (!isValidUuid(actorUserId) || !isValidUuid(warehouseId)) {
    return err(createInventoryNotFoundError("Warehouse"));
  }
  return withInventoryAuditLog("createPutawayRule", warehouseId, actorUserId, () =>
    createPutawayRuleUseCase(buildDefaultInventoryPorts(), {
      ...input,
      actorUserId,
      warehouseId,
    }),
  );
}

export async function updatePutawayRule(
  actorUserId: string,
  warehouseId: string,
  ruleId: string,
  input: Omit<UpdatePutawayRuleInput, "actorUserId" | "warehouseId" | "ruleId">,
): Promise<Result<PutawayRuleRecord, AppError>> {
  if (!isValidUuid(actorUserId) || !isValidUuid(warehouseId) || !isValidUuid(ruleId)) {
    return err(createInventoryNotFoundError("Putaway rule"));
  }
  return withInventoryAuditLog("updatePutawayRule", warehouseId, actorUserId, () =>
    updatePutawayRuleUseCase(buildDefaultInventoryPorts(), {
      ...input,
      actorUserId,
      warehouseId,
      ruleId,
    }),
  );
}

export async function deletePutawayRule(
  actorUserId: string,
  warehouseId: string,
  ruleId: string,
): Promise<Result<{ readonly deleted: true; readonly ruleId: string }, AppError>> {
  if (!isValidUuid(actorUserId) || !isValidUuid(warehouseId) || !isValidUuid(ruleId)) {
    return err(createInventoryNotFoundError("Putaway rule"));
  }
  return withInventoryAuditLog("deletePutawayRule", warehouseId, actorUserId, () =>
    deletePutawayRuleUseCase(buildDefaultInventoryPorts(), {
      actorUserId,
      warehouseId,
      ruleId,
    }),
  );
}

export async function createLostAndFoundAdjustment(
  actorUserId: string,
  warehouseId: string,
  input: Omit<LostAndFoundAdjustmentInput, "actorUserId" | "warehouseId">,
): Promise<Result<StockMutationOutcome, AppError>> {
  if (!isValidUuid(actorUserId) || !isValidUuid(warehouseId)) {
    return err(createInventoryNotFoundError("Warehouse"));
  }
  return withInventoryAuditLog("createLostAndFoundAdjustment", warehouseId, actorUserId, () =>
    createLostAndFoundAdjustmentUseCase(buildDefaultInventoryPorts(), {
      ...input,
      actorUserId,
      warehouseId,
    }),
  );
}

export async function createManualStockMove(
  actorUserId: string,
  warehouseId: string,
  input: Omit<ManualStockMoveInput, "actorUserId" | "warehouseId">,
): Promise<Result<StockMutationOutcome, AppError>> {
  if (!isValidUuid(actorUserId) || !isValidUuid(warehouseId)) {
    return err(createInventoryNotFoundError("Warehouse"));
  }
  return withInventoryAuditLog("createManualStockMove", warehouseId, actorUserId, () =>
    createManualStockMoveUseCase(buildDefaultInventoryPorts(), {
      ...input,
      actorUserId,
      warehouseId,
    }),
  );
}

export async function previewFefoFifoAllocation(
  actorUserId: string,
  warehouseId: string,
  input: Omit<PreviewFefoFifoInput, "actorUserId" | "warehouseId">,
): Promise<Result<FefoFifoSelectionOutcome, AppError>> {
  if (!isValidUuid(actorUserId) || !isValidUuid(warehouseId)) {
    return err(createInventoryNotFoundError("Warehouse"));
  }
  return withInventoryAuditLog("previewFefoFifoAllocation", warehouseId, actorUserId, () =>
    previewFefoFifoAllocationQuery(buildDefaultInventoryPorts(), {
      ...input,
      actorUserId,
      warehouseId,
    }),
  );
}

export async function allocateStockFefoFifo(
  actorUserId: string,
  warehouseId: string,
  input: Omit<AllocateStockFefoFifoInput, "actorUserId" | "warehouseId">,
): Promise<Result<FefoFifoSelectionOutcome, AppError>> {
  if (!isValidUuid(actorUserId) || !isValidUuid(warehouseId)) {
    return err(createInventoryNotFoundError("Warehouse"));
  }
  return withInventoryAuditLog("allocateStockFefoFifo", warehouseId, actorUserId, () =>
    allocateStockFefoFifoUseCase(buildDefaultInventoryPorts(), {
      ...input,
      actorUserId,
      warehouseId,
    }),
  );
}

export async function releaseStockAllocation(
  actorUserId: string,
  warehouseId: string,
  input: Omit<ReleaseStockAllocationInput, "actorUserId" | "warehouseId">,
): Promise<Result<{ readonly releasedSlices: readonly AllocationSlice[] }, AppError>> {
  if (!isValidUuid(actorUserId) || !isValidUuid(warehouseId)) {
    return err(createInventoryNotFoundError("Warehouse"));
  }
  return withInventoryAuditLog("releaseStockAllocation", warehouseId, actorUserId, () =>
    releaseStockAllocationUseCase(buildDefaultInventoryPorts(), {
      ...input,
      actorUserId,
      warehouseId,
    }),
  );
}

export async function suggestAndCommitPutaway(
  actorUserId: string,
  warehouseId: string,
  input: Omit<SuggestAndCommitPutawayInput, "actorUserId" | "warehouseId">,
): Promise<Result<PutawaySuggestionOutcome, AppError>> {
  if (!isValidUuid(actorUserId) || !isValidUuid(warehouseId)) {
    return err(createInventoryNotFoundError("Warehouse"));
  }
  return withInventoryAuditLog("suggestAndCommitPutaway", warehouseId, actorUserId, () =>
    suggestAndCommitPutawayUseCase(buildDefaultInventoryPorts(), {
      ...input,
      actorUserId,
      warehouseId,
    }),
  );
}

export async function releaseExpectedCommitment(
  actorUserId: string,
  warehouseId: string,
  commitmentId: string,
): Promise<Result<ExpectedCommitmentRecord, AppError>> {
  if (!isValidUuid(actorUserId) || !isValidUuid(warehouseId) || !isValidUuid(commitmentId)) {
    return err(createInventoryNotFoundError("Expected commitment"));
  }
  return withInventoryAuditLog("releaseExpectedCommitment", warehouseId, actorUserId, () =>
    releaseExpectedCommitmentUseCase(buildDefaultInventoryPorts(), {
      actorUserId,
      warehouseId,
      commitmentId,
    }),
  );
}

export async function postVirtualLocationTransfer(
  actorUserId: string,
  warehouseId: string,
  input: Omit<PostVirtualLocationTransferInput, "actorUserId" | "warehouseId">,
): Promise<Result<StockMutationOutcome, AppError>> {
  if (!isValidUuid(actorUserId) || !isValidUuid(warehouseId)) {
    return err(createInventoryNotFoundError("Warehouse"));
  }
  return withInventoryAuditLog("postVirtualLocationTransfer", warehouseId, actorUserId, () =>
    postVirtualLocationTransferUseCase(buildDefaultInventoryPorts(), {
      ...input,
      actorUserId,
      warehouseId,
    }),
  );
}

// Trusted Step 6-9 in-transaction primitives (bypass external write rate limiting).
export async function allocateStockFefoFifoInTx(
  transaction: DatabaseTransaction,
  input: {
    readonly warehouseId: string;
    readonly skuId: string;
    readonly quantity: number;
    readonly mode: AllocationMode;
  },
): Promise<Result<FefoFifoSelectionOutcome, AppError>> {
  return allocateStockFefoFifoInTxUseCase(buildDefaultInventoryPorts(), {
    transaction,
    ...input,
  });
}

export async function releaseStockAllocationInTx(
  transaction: DatabaseTransaction,
  input: {
    readonly warehouseId: string;
    readonly slices: readonly AllocationSlice[];
  },
): Promise<Result<{ readonly releasedSlices: readonly AllocationSlice[] }, AppError>> {
  return releaseStockAllocationInTxUseCase(buildDefaultInventoryPorts(), {
    transaction,
    ...input,
  });
}

export async function suggestAndCommitPutawayInTx(
  transaction: DatabaseTransaction,
  input: Omit<SuggestAndCommitPutawayInput, "warehouseId" | "actorUserId"> & {
    readonly warehouseId: string;
    readonly actorUserId: string;
  },
): Promise<Result<PutawaySuggestionOutcome, AppError>> {
  return suggestAndCommitPutawayInTxUseCase(buildDefaultInventoryPorts(), {
    transaction,
    ...input,
  });
}

export async function releaseExpectedCommitmentInTx(
  transaction: DatabaseTransaction,
  input: { readonly warehouseId: string; readonly commitmentId: string },
): Promise<Result<ExpectedCommitmentRecord, AppError>> {
  return releaseExpectedCommitmentInTxUseCase(buildDefaultInventoryPorts(), {
    transaction,
    ...input,
  });
}

export async function redirectExpectedOnSoftFreezeInTx(
  transaction: DatabaseTransaction,
  input: Omit<RedirectExpectedOnSoftFreezeInTxInput, "transaction">,
): Promise<Result<SoftFreezeRedirectOutcome, AppError>> {
  return redirectExpectedOnSoftFreezeInTxUseCase(buildDefaultInventoryPorts(), {
    transaction,
    ...input,
  });
}

export async function postVirtualLocationTransferInTx(
  transaction: DatabaseTransaction,
  input: Omit<PostVirtualLocationTransferInput, "warehouseId" | "actorUserId"> & {
    readonly warehouseId: string;
    readonly actorUserId: string;
  },
): Promise<Result<StockMutationOutcome, AppError>> {
  return postVirtualLocationTransferInTxUseCase(buildDefaultInventoryPorts(), {
    transaction,
    ...input,
  });
}

export type {
  BoundaryTotalsSummary,
  CreatePutawayRuleInput,
  DirectoryCursorPage,
  ExpectedCommitmentRecord,
  LostAndFoundAdjustmentInput,
  ManualStockMoveInput,
  PostVirtualLocationTransferInput,
  PreviewFefoFifoInput,
  PutawayRuleDirectoryItem,
  PutawayRuleListFilters,
  PutawayRuleRecord,
  PutawaySuggestionOutcome,
  ReconciliationSummary,
  ReleaseExpectedCommitmentInput,
  ReleaseStockAllocationInput,
  ReservationRelocationPort,
  SoftFreezeRedirectOutcome,
  StockLedgerDirectoryItem,
  StockLedgerListFilters,
  StockMutationOutcome,
  StockQuantDirectoryItem,
  StockQuantListFilters,
  SuggestAndCommitPutawayInput,
  UpdatePutawayRuleInput,
};
