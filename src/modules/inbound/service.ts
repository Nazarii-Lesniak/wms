import { consumeRateLimit } from "@/modules/auth";

export type {
  AsnDetailView,
  AsnDirectoryItem,
  QuarantineDispositionDirectoryItem,
} from "./infrastructure";

import { ensureOrCreateBatchInTx } from "@/modules/catalog";
import {
  convertQualityStatusInTx,
  postVirtualLocationTransferInTx,
  returnToSupplierInTx,
  writeOffToLostAndFoundInTx,
} from "@/modules/inventory";
import { lockWarehouseForUpdate, requireWarehouseContext } from "@/modules/warehouses";
import { type DatabaseTransaction, withResultTransaction } from "@/shared/db/transaction";
import { type AppError, createAppError, err, ok, type Result } from "@/shared/errors";
import { generateUuidV7, isValidUuid } from "@/shared/ids";
import {
  CROSS_MODULE_PROVIDER_KEYS,
  getCrossModuleProvider,
  isStrictRuntimeProviderMode,
  setCrossModuleProvider,
} from "@/shared/runtime";
import {
  type ConfirmReceiptBatchInput,
  type CreateOrUpdateAsnInput,
  cancelAsnUseCase,
  closeDiscrepancyAsnUseCase,
  confirmReceiptBatchUseCase,
  createAsnUseCase,
  createQuarantineDispositionUseCase,
  deleteDraftAsnUseCase,
  finishReceivingAsnUseCase,
  type InboundAppPorts,
  type InboundTaskCreationPort,
  noopInboundTaskCreationPort,
  releaseAsnUseCase,
  reopenDiscrepancyAsnUseCase,
  startReceivingAsnUseCase,
  updateDraftAsnUseCase,
} from "./application";
import type { AsnStatus } from "./domain";
import {
  AsnRepository,
  InboundLookupRepository,
  InboundQueryRepository,
  QuarantineDispositionRepository,
  ReceiptBatchRepository,
} from "./infrastructure";

export function setInboundTaskCreationProvider(provider: InboundTaskCreationPort): void {
  setCrossModuleProvider(CROSS_MODULE_PROVIDER_KEYS.INBOUND_TASK_CREATION, provider);
}

function resolveInboundTaskCreationProvider(): InboundTaskCreationPort {
  const registered = getCrossModuleProvider<InboundTaskCreationPort>(
    CROSS_MODULE_PROVIDER_KEYS.INBOUND_TASK_CREATION,
  );
  if (registered) {
    return registered;
  }
  if (isStrictRuntimeProviderMode()) {
    const missingProviderError = (): never => {
      throw new Error(
        "Cross-module provider 'inbound:taskCreationProvider' is not registered. Ensure src/instrumentation.ts register() has executed.",
      );
    };
    return {
      async createPutawayTaskInTx() {
        return missingProviderError();
      },
      async findSpawnedTaskByReceiptBatchInTx() {
        return missingProviderError();
      },
    };
  }
  return noopInboundTaskCreationPort;
}

export function buildDefaultInboundPorts(): InboundAppPorts {
  const asnRepo = new AsnRepository();
  const receiptRepo = new ReceiptBatchRepository();
  const dispositionRepo = new QuarantineDispositionRepository();
  const lookupRepo = new InboundLookupRepository();

  return {
    generateId: () => generateUuidV7(),
    now: () => new Date(),
    runInTransaction: (work) => withResultTransaction((transaction) => work(transaction)),
    requireWarehouseMember: async (userId, warehouseId) => {
      const warehouseContext = await requireWarehouseContext(userId, warehouseId);
      if (!warehouseContext.ok) {
        return err(createAppError("NOT_FOUND", "Warehouse not found."));
      }
      return ok({
        warehouseId: warehouseContext.value.warehouse.id,
        activeRole: warehouseContext.value.activeRole,
      });
    },
    lockWarehouseForUpdate: async (transaction, warehouseId) => {
      const tx = transaction as DatabaseTransaction;
      const locked = await lockWarehouseForUpdate(tx, warehouseId);
      if (!locked) {
        return null;
      }
      return { id: locked.id };
    },
    consumeWriteRateLimit: async (warehouseId, userId) => {
      const result = await consumeRateLimit({
        scope: "inbound_tasks_write",
        rawKey: `${warehouseId}:${userId}`,
      });
      return {
        allowed: result.allowed,
        retryAfterSeconds: result.retryAfterSeconds,
      };
    },
    catalog: {
      findActiveSupplierPartnerInTx: (transaction, warehouseId, partnerId) =>
        lookupRepo.findActiveSupplierPartnerInTx(transaction, warehouseId, partnerId),
      findSkuInTx: (transaction, warehouseId, skuId) =>
        lookupRepo.findSkuInTx(transaction, warehouseId, skuId),
      findPackagingInTx: (transaction, warehouseId, packagingId) =>
        lookupRepo.findPackagingInTx(transaction, warehouseId, packagingId),
      findBatchByCodeInTx: (transaction, warehouseId, skuId, batchNumber) =>
        lookupRepo.findBatchByCodeInTx(transaction, warehouseId, skuId, batchNumber),
      ensureOrCreateBatchInTx: (transaction, input) =>
        ensureOrCreateBatchInTx(transaction as DatabaseTransaction, input),
    },
    topology: {
      findBinByIdInTx: (transaction, warehouseId, binId) =>
        lookupRepo.findBinByIdInTx(transaction, warehouseId, binId),
    },
    inventory: {
      postReceiptInTx: (transaction, input) =>
        postVirtualLocationTransferInTx(transaction as DatabaseTransaction, {
          warehouseId: input.warehouseId,
          actorUserId: input.actorUserId,
          movementKind: "receipt",
          skuId: input.skuId,
          batchId: input.batchId,
          qualityStatus: input.qualityStatus,
          quantity: input.quantity,
          fromLocationType: "external_supplier",
          fromLocationId: null,
          toLocationType: "bin",
          toLocationId: input.toBinId,
          operationReference: input.operationReference,
        }),
      convertQualityStatusInTx: (transaction, input) =>
        convertQualityStatusInTx(transaction as DatabaseTransaction, input),
      returnToSupplierInTx: (transaction, input) =>
        returnToSupplierInTx(transaction as DatabaseTransaction, input),
      writeOffToLostAndFoundInTx: (transaction, input) =>
        writeOffToLostAndFoundInTx(transaction as DatabaseTransaction, input),
    },
    asns: {
      findByIdInTxForUpdate: (tx, warehouseId, asnId) =>
        asnRepo.findByIdInTxForUpdate(tx, warehouseId, asnId),
      listLinesByAsnInTx: (tx, warehouseId, asnId) =>
        asnRepo.listLinesByAsnInTx(tx, warehouseId, asnId),
      insertAsnWithLinesInTx: (tx, input) => asnRepo.insertAsnWithLinesInTx(tx, input),
      updateDraftAsnInTx: (tx, warehouseId, asnId, input) =>
        asnRepo.updateDraftAsnInTx(tx, warehouseId, asnId, input),
      deleteDraftAsnInTx: (tx, warehouseId, asnId) =>
        asnRepo.deleteDraftAsnInTx(tx, warehouseId, asnId),
      updateAsnStatusInTx: (tx, warehouseId, asnId, patch) =>
        asnRepo.updateAsnStatusInTx(tx, warehouseId, asnId, patch),
    },
    receiptBatches: {
      findByIdempotencyKeyInTx: (tx, warehouseId, idempotencyKey) =>
        receiptRepo.findByIdempotencyKeyInTx(tx, warehouseId, idempotencyKey),
      listByAsnInTx: (tx, warehouseId, asnId) => receiptRepo.listByAsnInTx(tx, warehouseId, asnId),
      insertReceiptBatchInTx: (tx, input) => receiptRepo.insertReceiptBatchInTx(tx, input),
    },
    quarantineDispositions: {
      insertDispositionInTx: (tx, input) => dispositionRepo.insertDispositionInTx(tx, input),
    },
    taskCreation: resolveInboundTaskCreationProvider(),
  };
}

async function withInboundAuditLog<TData>(
  operation: string,
  warehouseId: string,
  actorUserId: string,
  work: () => Promise<Result<TData, AppError>>,
): Promise<Result<TData, AppError>> {
  const startedAt = Date.now();
  try {
    const result = await work();
    console.info(
      JSON.stringify({
        module: "inbound",
        operation,
        warehouseId,
        actorUserId,
        durationMs: Date.now() - startedAt,
        outcome: result.ok ? "OK" : result.error.code,
      }),
    );
    return result;
  } catch (error) {
    console.error(
      JSON.stringify({
        module: "inbound",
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

export async function createAsn(input: CreateOrUpdateAsnInput) {
  if (!isValidUuid(input.warehouseId) || !isValidUuid(input.actorUserId)) {
    return err(createAppError("NOT_FOUND", "Warehouse not found."));
  }
  return withInboundAuditLog("createAsn", input.warehouseId, input.actorUserId, () =>
    createAsnUseCase(buildDefaultInboundPorts(), input),
  );
}

export async function updateDraftAsn(asnId: string, input: CreateOrUpdateAsnInput) {
  if (!isValidUuid(asnId) || !isValidUuid(input.warehouseId) || !isValidUuid(input.actorUserId)) {
    return err(createAppError("NOT_FOUND", "ASN not found."));
  }
  return withInboundAuditLog("updateDraftAsn", input.warehouseId, input.actorUserId, () =>
    updateDraftAsnUseCase(buildDefaultInboundPorts(), asnId, input),
  );
}

export async function deleteDraftAsn(input: {
  readonly warehouseId: string;
  readonly actorUserId: string;
  readonly asnId: string;
}) {
  if (!isValidUuid(input.asnId) || !isValidUuid(input.warehouseId)) {
    return err(createAppError("NOT_FOUND", "ASN not found."));
  }
  return withInboundAuditLog("deleteDraftAsn", input.warehouseId, input.actorUserId, () =>
    deleteDraftAsnUseCase(buildDefaultInboundPorts(), input),
  );
}

export async function releaseAsn(input: {
  readonly warehouseId: string;
  readonly actorUserId: string;
  readonly asnId: string;
}) {
  if (!isValidUuid(input.asnId) || !isValidUuid(input.warehouseId)) {
    return err(createAppError("NOT_FOUND", "ASN not found."));
  }
  return withInboundAuditLog("releaseAsn", input.warehouseId, input.actorUserId, () =>
    releaseAsnUseCase(buildDefaultInboundPorts(), input),
  );
}

export async function cancelAsn(input: {
  readonly warehouseId: string;
  readonly actorUserId: string;
  readonly asnId: string;
}) {
  if (!isValidUuid(input.asnId) || !isValidUuid(input.warehouseId)) {
    return err(createAppError("NOT_FOUND", "ASN not found."));
  }
  return withInboundAuditLog("cancelAsn", input.warehouseId, input.actorUserId, () =>
    cancelAsnUseCase(buildDefaultInboundPorts(), input),
  );
}

export async function startReceivingAsn(input: {
  readonly warehouseId: string;
  readonly actorUserId: string;
  readonly asnId: string;
}) {
  if (!isValidUuid(input.asnId) || !isValidUuid(input.warehouseId)) {
    return err(createAppError("NOT_FOUND", "ASN not found."));
  }
  return withInboundAuditLog("startReceivingAsn", input.warehouseId, input.actorUserId, () =>
    startReceivingAsnUseCase(buildDefaultInboundPorts(), input),
  );
}

export async function confirmReceiptBatch(input: ConfirmReceiptBatchInput) {
  if (!isValidUuid(input.asnId) || !isValidUuid(input.warehouseId)) {
    return err(createAppError("NOT_FOUND", "ASN not found."));
  }
  return withInboundAuditLog("confirmReceiptBatch", input.warehouseId, input.actorUserId, () =>
    confirmReceiptBatchUseCase(buildDefaultInboundPorts(), input),
  );
}

export async function finishReceivingAsn(input: {
  readonly warehouseId: string;
  readonly actorUserId: string;
  readonly asnId: string;
  readonly discrepancyReasonCode?: string | null;
  readonly discrepancyReasonExplanation?: string | null;
}) {
  if (!isValidUuid(input.asnId) || !isValidUuid(input.warehouseId)) {
    return err(createAppError("NOT_FOUND", "ASN not found."));
  }
  return withInboundAuditLog("finishReceivingAsn", input.warehouseId, input.actorUserId, () =>
    finishReceivingAsnUseCase(buildDefaultInboundPorts(), input),
  );
}

export async function reopenDiscrepancyAsn(input: {
  readonly warehouseId: string;
  readonly actorUserId: string;
  readonly asnId: string;
}) {
  if (!isValidUuid(input.asnId) || !isValidUuid(input.warehouseId)) {
    return err(createAppError("NOT_FOUND", "ASN not found."));
  }
  return withInboundAuditLog("reopenDiscrepancyAsn", input.warehouseId, input.actorUserId, () =>
    reopenDiscrepancyAsnUseCase(buildDefaultInboundPorts(), input),
  );
}

export async function closeDiscrepancyAsn(input: {
  readonly warehouseId: string;
  readonly actorUserId: string;
  readonly asnId: string;
  readonly closureReasonCode: string;
  readonly closureReasonExplanation?: string | null;
}) {
  if (!isValidUuid(input.asnId) || !isValidUuid(input.warehouseId)) {
    return err(createAppError("NOT_FOUND", "ASN not found."));
  }
  return withInboundAuditLog("closeDiscrepancyAsn", input.warehouseId, input.actorUserId, () =>
    closeDiscrepancyAsnUseCase(buildDefaultInboundPorts(), input),
  );
}

export async function createQuarantineDisposition(input: {
  readonly warehouseId: string;
  readonly actorUserId: string;
  readonly quarantineBinId: string;
  readonly skuId: string;
  readonly batchId: string | null;
  readonly sourceQualityStatus: "defect" | "quarantine";
  readonly action: string;
  readonly quantity: number;
  readonly reasonCode: string;
  readonly reasonExplanation?: string | null;
}) {
  if (!isValidUuid(input.warehouseId) || !isValidUuid(input.quarantineBinId)) {
    return err(createAppError("NOT_FOUND", "Warehouse or bin not found."));
  }
  return withInboundAuditLog(
    "createQuarantineDisposition",
    input.warehouseId,
    input.actorUserId,
    () => createQuarantineDispositionUseCase(buildDefaultInboundPorts(), input),
  );
}

export type InboundBalanceViewLogger = (input: {
  readonly warehouseId: string;
  readonly userId: string;
  readonly activeRole: string;
}) => Promise<void>;

export function setBalanceViewLogger(logger: InboundBalanceViewLogger | null): void {
  setCrossModuleProvider(CROSS_MODULE_PROVIDER_KEYS.INBOUND_BALANCE_VIEW_LOGGER, logger);
}

function getInboundBalanceViewLogger(): InboundBalanceViewLogger | null {
  return (
    getCrossModuleProvider<InboundBalanceViewLogger | null>(
      CROSS_MODULE_PROVIDER_KEYS.INBOUND_BALANCE_VIEW_LOGGER,
    ) ?? null
  );
}

export async function listAsns(
  userId: string,
  warehouseId: string,
  filters: {
    readonly status?: AsnStatus;
    readonly partnerId?: string;
    readonly skuId?: string;
    readonly search?: string;
    readonly cursor?: string;
    readonly limit?: number;
  },
) {
  const warehouseContext = await requireWarehouseContext(userId, warehouseId);
  if (!warehouseContext.ok) {
    return err(createAppError("NOT_FOUND", "Warehouse not found."));
  }
  return withInboundAuditLog("listAsns", warehouseId, userId, async () => {
    const page = await new InboundQueryRepository().listAsns(warehouseId, filters);
    if (warehouseContext.value.activeRole !== "inventory_auditor") {
      await getInboundBalanceViewLogger()?.({
        warehouseId,
        userId,
        activeRole: warehouseContext.value.activeRole,
      });
    }
    return ok(page);
  });
}

export async function getAsnDetail(userId: string, warehouseId: string, asnId: string) {
  if (!isValidUuid(asnId)) {
    return err(createAppError("NOT_FOUND", "ASN not found."));
  }
  const warehouseContext = await requireWarehouseContext(userId, warehouseId);
  if (!warehouseContext.ok) {
    return err(createAppError("NOT_FOUND", "Warehouse not found."));
  }
  return withInboundAuditLog("getAsnDetail", warehouseId, userId, async () => {
    const detail = await new InboundQueryRepository().getAsnDetail(warehouseId, asnId);
    if (!detail) {
      return err(createAppError("NOT_FOUND", "ASN not found."));
    }
    if (warehouseContext.value.activeRole !== "inventory_auditor") {
      await getInboundBalanceViewLogger()?.({
        warehouseId,
        userId,
        activeRole: warehouseContext.value.activeRole,
      });
    }
    return ok(detail);
  });
}

export async function listQuarantineDispositions(
  userId: string,
  warehouseId: string,
  filters: {
    readonly skuId?: string;
    readonly quarantineBinId?: string;
    readonly cursor?: string;
    readonly limit?: number;
  },
) {
  const warehouseContext = await requireWarehouseContext(userId, warehouseId);
  if (!warehouseContext.ok) {
    return err(createAppError("NOT_FOUND", "Warehouse not found."));
  }
  return withInboundAuditLog("listQuarantineDispositions", warehouseId, userId, async () => {
    const page = await new InboundQueryRepository().listQuarantineDispositions(
      warehouseId,
      filters,
    );
    if (warehouseContext.value.activeRole !== "inventory_auditor") {
      await getInboundBalanceViewLogger()?.({
        warehouseId,
        userId,
        activeRole: warehouseContext.value.activeRole,
      });
    }
    return ok(page);
  });
}

const LABEL_METADATA_ROLES = new Set(["receiver", "wms_operator", "picker"]);

export async function listLabelMetadata(
  userId: string,
  warehouseId: string,
  input: {
    readonly kind?: "sku" | "bin";
    readonly entityType?: "sku" | "bin" | "batch";
    readonly entityIds?: readonly string[];
    readonly batchId?: string;
    readonly search?: string;
    readonly limit?: number;
  },
): Promise<Result<Awaited<ReturnType<InboundQueryRepository["listLabelMetadata"]>>, AppError>> {
  const warehouseContext = await requireWarehouseContext(userId, warehouseId);
  if (!warehouseContext.ok) {
    return err(createAppError("NOT_FOUND", "Warehouse not found."));
  }
  if (!LABEL_METADATA_ROLES.has(warehouseContext.value.activeRole)) {
    return err(
      createAppError(
        "FORBIDDEN",
        "Only Receiver, Dispatcher, or Picker / Storekeeper can query label metadata.",
      ),
    );
  }
  return withInboundAuditLog("listLabelMetadata", warehouseId, userId, async () => {
    const items = await new InboundQueryRepository().listLabelMetadata(warehouseId, input);
    return ok(items);
  });
}

export async function hasInboundReferencesForPartnerInTx(
  transaction: unknown,
  warehouseId: string,
  partnerId: string,
): Promise<boolean> {
  return new AsnRepository().hasAsnReferencesForPartnerInTx(transaction, warehouseId, partnerId);
}

export async function hasInboundReferencesForSkuInTx(
  transaction: unknown,
  warehouseId: string,
  skuId: string,
): Promise<{ readonly hasOpenDocuments: boolean; readonly hasDocumentReferences: boolean }> {
  return new AsnRepository().hasAsnReferencesForSkuInTx(transaction, warehouseId, skuId);
}

export async function hasInboundReferencesForPackagingInTx(
  transaction: unknown,
  warehouseId: string,
  packagingId: string,
): Promise<boolean> {
  return new AsnRepository().hasAsnReferencesForPackagingInTx(
    transaction,
    warehouseId,
    packagingId,
  );
}

export async function hasInboundReferencesForBatchInTx(
  transaction: unknown,
  warehouseId: string,
  batchId: string,
): Promise<boolean> {
  return new AsnRepository().hasAsnReferencesForBatchInTx(transaction, warehouseId, batchId);
}

export async function listActiveSkuPackaging(userId: string, warehouseId: string) {
  const warehouseContext = await requireWarehouseContext(userId, warehouseId);
  if (!warehouseContext.ok) {
    return err(createAppError("NOT_FOUND", "Warehouse not found."));
  }
  const items = await new InboundQueryRepository().listActiveSkuPackaging(warehouseId);
  return ok(items);
}
