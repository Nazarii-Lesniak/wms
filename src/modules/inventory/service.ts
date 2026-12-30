import { setCatalogUsageProvider } from "@/modules/catalog";
import { setBinOccupancyProvider, setInventoryFreezeRedirectProvider } from "@/modules/topology";
import { lockWarehouseForUpdate, requireWarehouseContext } from "@/modules/warehouses";
import { type DatabaseTransaction, withResultTransaction } from "@/shared/db/transaction";
import { type AppError, err, ok, type Result } from "@/shared/errors";
import { generateUuidV7, isValidUuid } from "@/shared/ids";
import {
  CROSS_MODULE_PROVIDER_KEYS,
  getCrossModuleProvider,
  getCrossModuleProviderOrDefault,
  hasCrossModuleProvider,
  setCrossModuleProvider,
} from "@/shared/runtime";
import {
  redactInventoryLedgerForRole,
  redactInventoryQuantsForRole,
  type SettleAuditDiscrepancyInput,
  settleAuditDiscrepancyInTxUseCase,
} from "./application/audit-settlement";
import {
  type AllocateStockFefoFifoInput,
  allocateStockFefoFifoInTx as allocateStockFefoFifoInTxUseCase,
  allocateStockFefoFifoUseCase,
  type ReleaseStockAllocationInput,
  releaseStockAllocationInTx as releaseStockAllocationInTxUseCase,
  releaseStockAllocationUseCase,
} from "./application/fefo-fifo-use-cases";
import {
  type ConvertQualityStatusInTxInput,
  type CreateExpectedCommitmentForBinInTxInput,
  convertQualityStatusInTx as convertQualityStatusInTxUseCase,
  createExpectedCommitmentForBinInTx as createExpectedCommitmentForBinInTxUseCase,
  hasNonEmptyVirtualCartInTx as hasNonEmptyVirtualCartInTxUseCase,
  type QuarantineOutflowInTxInput,
  returnToSupplierInTx as returnToSupplierInTxUseCase,
  writeOffToLostAndFoundInTx as writeOffToLostAndFoundInTxUseCase,
} from "./application/inbound-facade-use-cases";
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
  type DispatchFromExpeditionBinInTxInput,
  dispatchFromExpeditionBinInTxUseCase,
  type MoveAllocatedToQuarantineInTxInput,
  moveAllocatedToQuarantineInTxUseCase,
  type TransferAllocatedToCartInTxInput,
  type TransferBetweenVirtualCartsInTxInput,
  type TransferCartToStagingBinInTxInput,
  type TransferStagingBinToStagingBinInTxInput,
  transferAllocatedToCartInTxUseCase,
  transferBetweenVirtualCartsInTxUseCase,
  transferCartToStagingBinInTxUseCase,
  transferStagingBinToStagingBinInTxUseCase,
  type WriteOffAllocatedShortageInTxInput,
  writeOffAllocatedShortageInTxUseCase,
} from "./application/outbound-transfers";
import {
  type ExpectedCommitmentRecord,
  type InventoryAppPorts,
  noopReservationRelocationPort,
  noopStagedPutawayGuardPort,
  type PutawayRuleRecord,
  type ReservationRelocationPort,
  type StagedPutawayGuardPort,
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
  validationFieldError,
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

export function setReservationRelocationProvider(provider: ReservationRelocationPort): void {
  setCrossModuleProvider(CROSS_MODULE_PROVIDER_KEYS.INVENTORY_RESERVATION_RELOCATION, provider);
}

export function setStagedPutawayGuardProvider(provider: StagedPutawayGuardPort): void {
  setCrossModuleProvider(CROSS_MODULE_PROVIDER_KEYS.INVENTORY_STAGED_PUTAWAY_GUARD, provider);
}

export function buildDefaultInventoryPorts(): InventoryAppPorts {
  const lookupRepository = new InventoryCrossModuleLookupRepository();
  const putawayRepository = new PutawayRuleRepository();
  const quantRepository = new StockQuantRepository();
  const ledgerRepository = new StockLedgerRepository();
  const expectedRepository = new ExpectedCommitmentRepository();
  const rateLimitRepository = new WriteRateLimitRepository();
  const queryRepository = new InventoryQueryRepository();

  return {
    generateId: () => generateUuidV7(),
    now: () => new Date(),
    runInTransaction: (work) => withResultTransaction((transaction) => work(transaction)),
    requireWarehouseMember: async (userId, warehouseId) => {
      const contextResult = await requireWarehouseContext(userId, warehouseId);
      if (!contextResult.ok) {
        return err(createInventoryNotFoundError("Warehouse"));
      }
      return ok({
        warehouseId: contextResult.value.warehouse.id,
        activeRole: contextResult.value.activeRole,
        isSandbox: contextResult.value.warehouse.isSandbox,
      });
    },
    lockWarehouseForUpdate: async (transaction, warehouseId) => {
      const locked = await lockWarehouseForUpdate(transaction as DatabaseTransaction, warehouseId);
      if (!locked) {
        return null;
      }
      return {
        id: locked.id,
        isSandbox: locked.isSandbox,
      };
    },
    writeRateLimit: {
      consumeWriteAttempt: (warehouseId, userId, now) =>
        rateLimitRepository.consumeWriteAttempt(warehouseId, userId, now),
    },
    topology: {
      findZoneByIdInTx: (transaction, warehouseId, zoneId) =>
        lookupRepository.findZoneByIdInTx(transaction, warehouseId, zoneId),
      findBinByIdInTx: (transaction, warehouseId, binId) =>
        lookupRepository.findBinByIdInTx(transaction, warehouseId, binId),
      findBinByIdInTxForUpdate: (transaction, warehouseId, binId) =>
        lookupRepository.findBinByIdInTxForUpdate(transaction, warehouseId, binId),
    },
    catalog: {
      findSkuByIdInTx: (transaction, warehouseId, skuId) =>
        lookupRepository.findSkuByIdInTx(transaction, warehouseId, skuId),
      findCategoryByIdInTx: (transaction, warehouseId, categoryId) =>
        lookupRepository.findCategoryByIdInTx(transaction, warehouseId, categoryId),
      findPackagingByIdInTx: (transaction, warehouseId, packagingId) =>
        lookupRepository.findPackagingByIdInTx(transaction, warehouseId, packagingId),
      findBatchByIdInTx: (transaction, warehouseId, batchId) =>
        lookupRepository.findBatchByIdInTx(transaction, warehouseId, batchId),
    },
    putawayRules: {
      findByIdInTxForUpdate: (transaction, warehouseId, ruleId) =>
        putawayRepository.findByIdInTxForUpdate(transaction, warehouseId, ruleId),
      findActiveStaticRuleForBinInTx: (transaction, warehouseId, binId, excludeRuleId) =>
        putawayRepository.findActiveStaticRuleForBinInTx(
          transaction,
          warehouseId,
          binId,
          excludeRuleId,
        ),
      hasActiveStaticRuleForBinAndSkuInTx: (transaction, warehouseId, binId, skuId) =>
        putawayRepository.hasActiveStaticRuleForBinAndSkuInTx(
          transaction,
          warehouseId,
          binId,
          skuId,
        ),
      listActiveForCascadeInTx: (transaction, warehouseId) =>
        putawayRepository.listActiveForCascadeInTx(transaction, warehouseId),
      hasLedgerOrExpectedReferencesInTx: (transaction, warehouseId, ruleId) =>
        putawayRepository.hasLedgerOrExpectedReferencesInTx(transaction, warehouseId, ruleId),
      insertRule: (transaction, input) => putawayRepository.insertRule(transaction, input),
      updateRule: (transaction, warehouseId, ruleId, patch) =>
        putawayRepository.updateRule(transaction, warehouseId, ruleId, patch),
      deleteRule: (transaction, warehouseId, ruleId) =>
        putawayRepository.deleteRule(transaction, warehouseId, ruleId),
    },
    stockQuants: {
      ensureAndLockQuantsInTx: (transaction, warehouseId, keys) =>
        quantRepository.ensureAndLockQuantsInTx(transaction, warehouseId, keys),
      lockQuantByNaturalKeyIfExistsInTx: (transaction, warehouseId, key) =>
        quantRepository.lockQuantByNaturalKeyIfExistsInTx(transaction, warehouseId, key),
      updateQuantBalancesInTx: (transaction, warehouseId, quantId, patch) =>
        quantRepository.updateQuantBalancesInTx(transaction, warehouseId, quantId, patch),
      listFefoCandidatesInTxForUpdate: (transaction, warehouseId, skuId) =>
        quantRepository.listFefoCandidatesInTxForUpdate(transaction, warehouseId, skuId),
      listFefoCandidatesReadOnly: (transaction, warehouseId, skuId) =>
        quantRepository.listFefoCandidatesReadOnly(transaction, warehouseId, skuId),
      listPutawayCandidateBinsInTx: (transaction, warehouseId) =>
        quantRepository.listPutawayCandidateBinsInTx(transaction, warehouseId),
      getBinLoadTotalsInTx: (transaction, warehouseId, binId) =>
        quantRepository.getBinLoadTotalsInTx(transaction, warehouseId, binId),
      hasNonEmptyCartInTx: (transaction, warehouseId, userId) =>
        quantRepository.hasNonEmptyCartInTx(transaction, warehouseId, userId),
    },
    stockLedger: {
      insertEntryInTx: (transaction, input) => ledgerRepository.insertEntryInTx(transaction, input),
    },
    expectedCommitments: {
      insertCommitmentInTx: (transaction, input) =>
        expectedRepository.insertCommitmentInTx(transaction, input),
      findByIdInTxForUpdate: (transaction, warehouseId, commitmentId) =>
        expectedRepository.findByIdInTxForUpdate(transaction, warehouseId, commitmentId),
      listActiveByBinInTxForUpdate: (transaction, warehouseId, binId) =>
        expectedRepository.listActiveByBinInTxForUpdate(transaction, warehouseId, binId),
      updateCommitmentStatusInTx: (transaction, warehouseId, commitmentId, status, isUnplaced) =>
        expectedRepository.updateCommitmentStatusInTx(
          transaction,
          warehouseId,
          commitmentId,
          status,
          isUnplaced,
        ),
      redirectCommitmentBinInTx: (transaction, warehouseId, commitmentId, patch) =>
        expectedRepository.redirectCommitmentBinInTx(transaction, warehouseId, commitmentId, patch),
    },
    reservationRelocation: getCrossModuleProviderOrDefault<ReservationRelocationPort>(
      CROSS_MODULE_PROVIDER_KEYS.INVENTORY_RESERVATION_RELOCATION,
      noopReservationRelocationPort,
    ),
    stagedPutawayGuard: getCrossModuleProviderOrDefault<StagedPutawayGuardPort>(
      CROSS_MODULE_PROVIDER_KEYS.INVENTORY_STAGED_PUTAWAY_GUARD,
      noopStagedPutawayGuardPort,
    ),
    queries: {
      listStockQuants: (warehouseId, queryFilters) =>
        queryRepository.listStockQuants(
          warehouseId,
          queryFilters as unknown as StockQuantListFilters,
        ),
      listStockLedgerEntries: (warehouseId, queryFilters) =>
        queryRepository.listStockLedgerEntries(
          warehouseId,
          queryFilters as unknown as StockLedgerListFilters,
        ),
      listPutawayRules: (warehouseId, queryFilters) =>
        queryRepository.listPutawayRules(
          warehouseId,
          queryFilters as unknown as PutawayRuleListFilters,
        ),
    },
  };
}

export function createInventoryFreezeRedirectProvider(
  ports: InventoryAppPorts,
): InventoryFreezeRedirectPort {
  return {
    async redirectExpectedOnSoftFreezeInTx(
      transaction: unknown,
      warehouseId: string,
      frozenBinId: string,
      actorUserId: string,
    ) {
      const result = await redirectExpectedOnSoftFreezeInTxUseCase(ports, {
        transaction,
        warehouseId,
        frozenBinId,
        actorUserId,
      });
      if (!result.ok) {
        throw result.error;
      }
      return {
        redirectedCount: result.value.redirectedCount,
        unplacedCount: result.value.unplacedCount,
      };
    },
  };
}

export const liveInventoryFreezeRedirectProvider: InventoryFreezeRedirectPort =
  createInventoryFreezeRedirectProvider(buildDefaultInventoryPorts());

export function registerInventoryCrossModuleProviders(): void {
  if (hasCrossModuleProvider(CROSS_MODULE_PROVIDER_KEYS.INVENTORY_REGISTERED)) {
    return;
  }
  setBinOccupancyProvider(liveBinOccupancyProvider);
  setInventoryFreezeRedirectProvider(liveInventoryFreezeRedirectProvider);
  setCatalogUsageProvider(liveCatalogUsageProvider);
  setCrossModuleProvider(CROSS_MODULE_PROVIDER_KEYS.INVENTORY_REGISTERED, true);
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

export type BalanceViewLogger = (input: {
  readonly warehouseId: string;
  readonly userId: string;
  readonly activeRole: string;
}) => Promise<void>;

export function setBalanceViewLogger(logger: BalanceViewLogger | null): void {
  setCrossModuleProvider(CROSS_MODULE_PROVIDER_KEYS.INVENTORY_BALANCE_VIEW_LOGGER, logger);
}

function getInventoryBalanceViewLogger(): BalanceViewLogger | null {
  return (
    getCrossModuleProvider<BalanceViewLogger | null>(
      CROSS_MODULE_PROVIDER_KEYS.INVENTORY_BALANCE_VIEW_LOGGER,
    ) ?? null
  );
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
  const queryRepository = new InventoryQueryRepository();
  return withInventoryAuditLog("listStockQuants", warehouseId, actorUserId, async () => {
    const memberResult = await ports.requireWarehouseMember(actorUserId, warehouseId);
    if (!memberResult.ok) return memberResult;
    const page = await queryRepository.listStockQuants(warehouseId, {
      ...filters,
      activeRole: memberResult.value.activeRole,
    });
    if (memberResult.value.activeRole === "inventory_auditor") {
      return {
        ok: true,
        value: {
          ...page,
          items: redactInventoryQuantsForRole(
            "inventory_auditor",
            page.items as unknown as never[],
          ) as unknown as typeof page.items,
          reconciliation: {
            ...page.reconciliation,
            totalOnHand: 0,
            totalAllocated: 0,
            totalAvailable: 0,
            totalExpected: 0,
          },
        },
      };
    }
    await getInventoryBalanceViewLogger()?.({
      warehouseId,
      userId: actorUserId,
      activeRole: memberResult.value.activeRole,
    });
    return { ok: true, value: page };
  });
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
  const queryRepository = new InventoryQueryRepository();
  return withInventoryAuditLog("listStockLedgerEntries", warehouseId, actorUserId, async () => {
    const memberResult = await ports.requireWarehouseMember(actorUserId, warehouseId);
    if (!memberResult.ok) return memberResult;
    const page = await queryRepository.listStockLedgerEntries(warehouseId, {
      ...filters,
      activeRole: memberResult.value.activeRole,
    });
    if (memberResult.value.activeRole === "inventory_auditor") {
      return {
        ok: true,
        value: {
          ...page,
          items: redactInventoryLedgerForRole(
            "inventory_auditor",
            page.items as unknown as never[],
          ) as unknown as typeof page.items,
        },
      };
    }
    await getInventoryBalanceViewLogger()?.({
      warehouseId,
      userId: actorUserId,
      activeRole: memberResult.value.activeRole,
    });
    return { ok: true, value: page };
  });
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
  const queryRepository = new InventoryQueryRepository();
  return withInventoryAuditLog("listPutawayRules", warehouseId, actorUserId, () =>
    executeAuthorizedWarehouseReadQuery({
      ports,
      warehouseId,
      actorUserId,
      runQuery: (scopedWarehouseId, queryFilters) =>
        queryRepository.listPutawayRules(scopedWarehouseId, queryFilters),
      filters,
    }),
  );
}

function validateUuidFields(
  entries: ReadonlyArray<readonly [field: string, value: string | null | undefined]>,
): Result<void, AppError> {
  for (const [field, value] of entries) {
    if (value !== undefined && value !== null && !isValidUuid(value)) {
      return validationFieldError(field, `${field} must be a valid UUID.`);
    }
  }
  return ok(undefined);
}

export async function createPutawayRule(
  actorUserId: string,
  warehouseId: string,
  input: Omit<CreatePutawayRuleInput, "actorUserId" | "warehouseId">,
): Promise<Result<PutawayRuleRecord, AppError>> {
  if (!isValidUuid(actorUserId) || !isValidUuid(warehouseId)) {
    return err(createInventoryNotFoundError("Warehouse"));
  }
  const uuidCheck = validateUuidFields([
    ["staticBinId", input.staticBinId],
    ["skuId", input.skuId],
    ["skuCategoryId", input.skuCategoryId],
    ["targetZoneId", input.targetZoneId],
  ]);
  if (!uuidCheck.ok) {
    return uuidCheck;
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
  const uuidCheck = validateUuidFields([["targetZoneId", input.targetZoneId]]);
  if (!uuidCheck.ok) {
    return uuidCheck;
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
  const uuidCheck = validateUuidFields([
    ["binId", input.binId],
    ["skuId", input.skuId],
    ["batchId", input.batchId],
  ]);
  if (!uuidCheck.ok) {
    return uuidCheck;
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
  const uuidCheck = validateUuidFields([
    ["sourceBinId", input.sourceBinId],
    ["destinationBinId", input.destinationBinId],
    ["skuId", input.skuId],
    ["batchId", input.batchId],
    ["packagingId", input.packagingId],
  ]);
  if (!uuidCheck.ok) {
    return uuidCheck;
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
  const uuidCheck = validateUuidFields([["skuId", input.skuId]]);
  if (!uuidCheck.ok) {
    return uuidCheck;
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
  const uuidCheck = validateUuidFields([["skuId", input.skuId]]);
  if (!uuidCheck.ok) {
    return uuidCheck;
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
): Promise<
  Result<
    { readonly releasedCount: number; readonly releasedSlices: readonly AllocationSlice[] },
    AppError
  >
> {
  if (!isValidUuid(actorUserId) || !isValidUuid(warehouseId)) {
    return err(createInventoryNotFoundError("Warehouse"));
  }
  for (const slice of input.slices) {
    const sliceCheck = validateUuidFields([
      ["slices.binId", slice.binId],
      ["slices.skuId", slice.skuId],
      ["slices.batchId", slice.batchId],
    ]);
    if (!sliceCheck.ok) {
      return sliceCheck;
    }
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
  const uuidCheck = validateUuidFields([
    ["skuId", input.skuId],
    ["batchId", input.batchId],
  ]);
  if (!uuidCheck.ok) {
    return uuidCheck;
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
  const uuidCheck = validateUuidFields([
    ["skuId", input.skuId],
    ["batchId", input.batchId],
    ["fromLocationId", input.fromLocationId],
    ["toLocationId", input.toLocationId],
    ["expectedCommitmentId", input.expectedCommitmentId],
  ]);
  if (!uuidCheck.ok) {
    return uuidCheck;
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
  if (!isValidUuid(input.warehouseId)) {
    return err(createInventoryNotFoundError("Warehouse"));
  }
  const uuidCheck = validateUuidFields([["skuId", input.skuId]]);
  if (!uuidCheck.ok) {
    return uuidCheck;
  }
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
): Promise<
  Result<
    { readonly releasedCount: number; readonly releasedSlices: readonly AllocationSlice[] },
    AppError
  >
> {
  if (!isValidUuid(input.warehouseId)) {
    return err(createInventoryNotFoundError("Warehouse"));
  }
  for (const slice of input.slices) {
    const sliceCheck = validateUuidFields([
      ["slices.binId", slice.binId],
      ["slices.skuId", slice.skuId],
      ["slices.batchId", slice.batchId],
    ]);
    if (!sliceCheck.ok) {
      return sliceCheck;
    }
  }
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
  if (!isValidUuid(input.warehouseId) || !isValidUuid(input.actorUserId)) {
    return err(createInventoryNotFoundError("Warehouse"));
  }
  const uuidCheck = validateUuidFields([
    ["skuId", input.skuId],
    ["batchId", input.batchId],
  ]);
  if (!uuidCheck.ok) {
    return uuidCheck;
  }
  return suggestAndCommitPutawayInTxUseCase(buildDefaultInventoryPorts(), {
    transaction,
    ...input,
  });
}

export async function releaseExpectedCommitmentInTx(
  transaction: DatabaseTransaction,
  input: { readonly warehouseId: string; readonly commitmentId: string },
): Promise<Result<ExpectedCommitmentRecord, AppError>> {
  if (!isValidUuid(input.warehouseId) || !isValidUuid(input.commitmentId)) {
    return err(createInventoryNotFoundError("Expected commitment"));
  }
  return releaseExpectedCommitmentInTxUseCase(buildDefaultInventoryPorts(), {
    transaction,
    ...input,
  });
}

export async function redirectExpectedOnSoftFreezeInTx(
  transaction: DatabaseTransaction,
  input: Omit<RedirectExpectedOnSoftFreezeInTxInput, "transaction">,
): Promise<Result<SoftFreezeRedirectOutcome, AppError>> {
  if (!isValidUuid(input.warehouseId) || !isValidUuid(input.actorUserId)) {
    return err(createInventoryNotFoundError("Warehouse"));
  }
  const uuidCheck = validateUuidFields([["frozenBinId", input.frozenBinId]]);
  if (!uuidCheck.ok) {
    return uuidCheck;
  }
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
  if (!isValidUuid(input.warehouseId) || !isValidUuid(input.actorUserId)) {
    return err(createInventoryNotFoundError("Warehouse"));
  }
  const uuidCheck = validateUuidFields([
    ["skuId", input.skuId],
    ["batchId", input.batchId],
    ["fromLocationId", input.fromLocationId],
    ["toLocationId", input.toLocationId],
    ["expectedCommitmentId", input.expectedCommitmentId],
  ]);
  if (!uuidCheck.ok) {
    return uuidCheck;
  }
  return postVirtualLocationTransferInTxUseCase(buildDefaultInventoryPorts(), {
    transaction,
    ...input,
  });
}

export async function convertQualityStatusInTx(
  transaction: DatabaseTransaction,
  input: Omit<ConvertQualityStatusInTxInput, "transaction">,
): Promise<Result<StockMutationOutcome, AppError>> {
  if (!isValidUuid(input.warehouseId) || !isValidUuid(input.actorUserId)) {
    return err(createInventoryNotFoundError("Warehouse"));
  }
  const uuidCheck = validateUuidFields([
    ["binId", input.binId],
    ["skuId", input.skuId],
    ["batchId", input.batchId],
  ]);
  if (!uuidCheck.ok) {
    return uuidCheck;
  }
  return convertQualityStatusInTxUseCase(buildDefaultInventoryPorts(), {
    transaction,
    ...input,
  });
}

export async function returnToSupplierInTx(
  transaction: DatabaseTransaction,
  input: Omit<QuarantineOutflowInTxInput, "transaction">,
): Promise<Result<StockMutationOutcome, AppError>> {
  if (!isValidUuid(input.warehouseId) || !isValidUuid(input.actorUserId)) {
    return err(createInventoryNotFoundError("Warehouse"));
  }
  const uuidCheck = validateUuidFields([
    ["binId", input.binId],
    ["skuId", input.skuId],
    ["batchId", input.batchId],
  ]);
  if (!uuidCheck.ok) {
    return uuidCheck;
  }
  return returnToSupplierInTxUseCase(buildDefaultInventoryPorts(), {
    transaction,
    ...input,
  });
}

export async function writeOffToLostAndFoundInTx(
  transaction: DatabaseTransaction,
  input: Omit<QuarantineOutflowInTxInput, "transaction">,
): Promise<Result<StockMutationOutcome, AppError>> {
  if (!isValidUuid(input.warehouseId) || !isValidUuid(input.actorUserId)) {
    return err(createInventoryNotFoundError("Warehouse"));
  }
  const uuidCheck = validateUuidFields([
    ["binId", input.binId],
    ["skuId", input.skuId],
    ["batchId", input.batchId],
  ]);
  if (!uuidCheck.ok) {
    return uuidCheck;
  }
  return writeOffToLostAndFoundInTxUseCase(buildDefaultInventoryPorts(), {
    transaction,
    ...input,
  });
}

export async function hasNonEmptyVirtualCartInTx(
  transaction: DatabaseTransaction,
  warehouseId: string,
  userId: string,
): Promise<boolean> {
  if (!isValidUuid(warehouseId) || !isValidUuid(userId)) {
    return false;
  }
  return hasNonEmptyVirtualCartInTxUseCase(
    buildDefaultInventoryPorts(),
    transaction,
    warehouseId,
    userId,
  );
}

export async function createExpectedCommitmentForBinInTx(
  transaction: DatabaseTransaction,
  input: Omit<CreateExpectedCommitmentForBinInTxInput, "transaction">,
): Promise<Result<ExpectedCommitmentRecord, AppError>> {
  if (!isValidUuid(input.warehouseId) || !isValidUuid(input.actorUserId)) {
    return err(createInventoryNotFoundError("Warehouse"));
  }
  const uuidCheck = validateUuidFields([
    ["binId", input.binId],
    ["skuId", input.skuId],
    ["batchId", input.batchId],
    ["putawayRuleId", input.putawayRuleId],
  ]);
  if (!uuidCheck.ok) {
    return uuidCheck;
  }
  return createExpectedCommitmentForBinInTxUseCase(buildDefaultInventoryPorts(), {
    transaction,
    ...input,
  });
}

export async function transferAllocatedToCartInTx(
  transaction: DatabaseTransaction,
  input: Omit<TransferAllocatedToCartInTxInput, "transaction">,
): Promise<Result<StockMutationOutcome, AppError>> {
  if (!isValidUuid(input.warehouseId) || !isValidUuid(input.actorUserId)) {
    return err(createInventoryNotFoundError("Warehouse"));
  }
  const uuidCheck = validateUuidFields([
    ["sourceBinId", input.sourceBinId],
    ["skuId", input.skuId],
    ["batchId", input.batchId],
  ]);
  if (!uuidCheck.ok) return uuidCheck;
  return transferAllocatedToCartInTxUseCase(buildDefaultInventoryPorts(), {
    transaction,
    ...input,
  });
}

export async function transferCartToStagingBinInTx(
  transaction: DatabaseTransaction,
  input: Omit<TransferCartToStagingBinInTxInput, "transaction">,
): Promise<Result<StockMutationOutcome, AppError>> {
  if (!isValidUuid(input.warehouseId) || !isValidUuid(input.actorUserId)) {
    return err(createInventoryNotFoundError("Warehouse"));
  }
  const uuidCheck = validateUuidFields([
    ["cartUserId", input.cartUserId],
    ["destinationBinId", input.destinationBinId],
    ["skuId", input.skuId],
    ["batchId", input.batchId],
  ]);
  if (!uuidCheck.ok) return uuidCheck;
  return transferCartToStagingBinInTxUseCase(buildDefaultInventoryPorts(), {
    transaction,
    ...input,
  });
}

export async function transferStagingBinToStagingBinInTx(
  transaction: DatabaseTransaction,
  input: Omit<TransferStagingBinToStagingBinInTxInput, "transaction">,
): Promise<Result<StockMutationOutcome, AppError>> {
  if (!isValidUuid(input.warehouseId) || !isValidUuid(input.actorUserId)) {
    return err(createInventoryNotFoundError("Warehouse"));
  }
  const uuidCheck = validateUuidFields([
    ["sourceBinId", input.sourceBinId],
    ["destinationBinId", input.destinationBinId],
    ["skuId", input.skuId],
    ["batchId", input.batchId],
  ]);
  if (!uuidCheck.ok) return uuidCheck;
  return transferStagingBinToStagingBinInTxUseCase(buildDefaultInventoryPorts(), {
    transaction,
    ...input,
  });
}

export async function dispatchFromExpeditionBinInTx(
  transaction: DatabaseTransaction,
  input: Omit<DispatchFromExpeditionBinInTxInput, "transaction">,
): Promise<Result<StockMutationOutcome, AppError>> {
  if (!isValidUuid(input.warehouseId) || !isValidUuid(input.actorUserId)) {
    return err(createInventoryNotFoundError("Warehouse"));
  }
  const uuidCheck = validateUuidFields([
    ["expeditionBinId", input.expeditionBinId],
    ["skuId", input.skuId],
    ["batchId", input.batchId],
  ]);
  if (!uuidCheck.ok) return uuidCheck;
  return dispatchFromExpeditionBinInTxUseCase(buildDefaultInventoryPorts(), {
    transaction,
    ...input,
  });
}

export async function transferBetweenVirtualCartsInTx(
  transaction: DatabaseTransaction,
  input: Omit<TransferBetweenVirtualCartsInTxInput, "transaction">,
): Promise<Result<StockMutationOutcome, AppError>> {
  if (!isValidUuid(input.warehouseId) || !isValidUuid(input.actorUserId)) {
    return err(createInventoryNotFoundError("Warehouse"));
  }
  const uuidCheck = validateUuidFields([
    ["fromCartUserId", input.fromCartUserId],
    ["toCartUserId", input.toCartUserId],
    ["skuId", input.skuId],
    ["batchId", input.batchId],
  ]);
  if (!uuidCheck.ok) return uuidCheck;
  return transferBetweenVirtualCartsInTxUseCase(buildDefaultInventoryPorts(), {
    transaction,
    ...input,
  });
}

export async function writeOffAllocatedShortageInTx(
  transaction: DatabaseTransaction,
  input: Omit<WriteOffAllocatedShortageInTxInput, "transaction">,
): Promise<Result<StockMutationOutcome, AppError>> {
  if (!isValidUuid(input.warehouseId) || !isValidUuid(input.actorUserId)) {
    return err(createInventoryNotFoundError("Warehouse"));
  }
  const uuidCheck = validateUuidFields([
    ["binId", input.binId],
    ["skuId", input.skuId],
    ["batchId", input.batchId],
  ]);
  if (!uuidCheck.ok) return uuidCheck;
  return writeOffAllocatedShortageInTxUseCase(buildDefaultInventoryPorts(), {
    transaction,
    ...input,
  });
}

export async function moveAllocatedToQuarantineInTx(
  transaction: DatabaseTransaction,
  input: Omit<MoveAllocatedToQuarantineInTxInput, "transaction">,
): Promise<Result<StockMutationOutcome, AppError>> {
  if (!isValidUuid(input.warehouseId) || !isValidUuid(input.actorUserId)) {
    return err(createInventoryNotFoundError("Warehouse"));
  }
  const uuidCheck = validateUuidFields([
    ["sourceLocationId", input.sourceLocationId],
    ["quarantineBinId", input.quarantineBinId],
    ["skuId", input.skuId],
    ["batchId", input.batchId],
  ]);
  if (!uuidCheck.ok) return uuidCheck;
  return moveAllocatedToQuarantineInTxUseCase(buildDefaultInventoryPorts(), {
    transaction,
    ...input,
  });
}

export async function settleAuditDiscrepancyInTx(
  transaction: DatabaseTransaction,
  input: SettleAuditDiscrepancyInput,
) {
  if (
    !isValidUuid(input.warehouseId) ||
    !isValidUuid(input.actorUserId) ||
    !isValidUuid(input.binId)
  ) {
    return err(createInventoryNotFoundError("Warehouse"));
  }
  const ports = buildDefaultInventoryPorts();
  return settleAuditDiscrepancyInTxUseCase(
    {
      lockWarehouseForUpdate: ports.lockWarehouseForUpdate,
      lockBinForUpdate: ports.topology.findBinByIdInTxForUpdate,
      findQuarantineBinForUpdate: ports.topology.findBinByIdInTxForUpdate,
      ensureAndLockQuantsInTx: ports.stockQuants.ensureAndLockQuantsInTx,
      updateQuantBalancesInTx: ports.stockQuants.updateQuantBalancesInTx,
      insertLedgerEntryInTx: ports.stockLedger.insertEntryInTx,
      generateId: ports.generateId,
      now: ports.now,
    },
    input,
    transaction,
  );
}

export async function listBinOnHandBaselineInTx(
  transaction: DatabaseTransaction,
  warehouseId: string,
  binId: string,
) {
  if (!isValidUuid(warehouseId) || !isValidUuid(binId)) {
    return [];
  }
  return new InventoryQueryRepository().listBinOnHandBaselineInTx(transaction, warehouseId, binId);
}

export async function listActiveStorageBinIdsForSkusInTx(
  transaction: DatabaseTransaction,
  warehouseId: string,
  skuIds: readonly string[],
) {
  if (!isValidUuid(warehouseId) || skuIds.length === 0) {
    return [];
  }
  return new InventoryQueryRepository().listActiveStorageBinIdsForSkusInTx(
    transaction,
    warehouseId,
    skuIds,
  );
}

export async function inspectBinsAllocatedExpectedInTx(
  transaction: DatabaseTransaction,
  warehouseId: string,
  binIds: readonly string[],
) {
  if (!isValidUuid(warehouseId) || binIds.length === 0) {
    return new Map<string, { readonly hasAllocated: boolean; readonly hasExpected: boolean }>();
  }
  return new InventoryQueryRepository().inspectBinsAllocatedExpectedInTx(
    transaction,
    warehouseId,
    binIds,
  );
}

export async function evaluateAuditAdvisoryWarningsInTx(
  transaction: DatabaseTransaction,
  warehouseId: string,
  binId: string,
  countedSkuIds: readonly string[],
) {
  if (!isValidUuid(warehouseId) || !isValidUuid(binId)) {
    return { exceedsBinMaxWeight: false, staticBinPrimarySkuMismatch: false };
  }
  return new InventoryQueryRepository().evaluateAuditAdvisoryWarningsInTx(
    transaction,
    warehouseId,
    binId,
    countedSkuIds,
  );
}

export type {
  BoundaryTotalsSummary,
  ConvertQualityStatusInTxInput,
  CreateExpectedCommitmentForBinInTxInput,
  CreatePutawayRuleInput,
  DirectoryCursorPage,
  DispatchFromExpeditionBinInTxInput,
  ExpectedCommitmentRecord,
  LostAndFoundAdjustmentInput,
  ManualStockMoveInput,
  MoveAllocatedToQuarantineInTxInput,
  PostVirtualLocationTransferInput,
  PreviewFefoFifoInput,
  PutawayRuleDirectoryItem,
  PutawayRuleListFilters,
  PutawayRuleRecord,
  PutawaySuggestionOutcome,
  QuarantineOutflowInTxInput,
  ReconciliationSummary,
  ReleaseExpectedCommitmentInput,
  ReleaseStockAllocationInput,
  ReservationRelocationPort,
  SoftFreezeRedirectOutcome,
  StagedPutawayGuardPort,
  StockLedgerDirectoryItem,
  StockLedgerListFilters,
  StockMutationOutcome,
  StockQuantDirectoryItem,
  StockQuantListFilters,
  SuggestAndCommitPutawayInput,
  TransferAllocatedToCartInTxInput,
  TransferBetweenVirtualCartsInTxInput,
  TransferCartToStagingBinInTxInput,
  TransferStagingBinToStagingBinInTxInput,
  UpdatePutawayRuleInput,
  WriteOffAllocatedShortageInTxInput,
};
export { liveBinOccupancyProvider, liveCatalogUsageProvider };
