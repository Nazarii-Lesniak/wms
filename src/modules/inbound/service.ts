import { and, eq } from "drizzle-orm";
import { consumeRateLimit } from "@/modules/auth";
import { ensureOrCreateBatchInTx } from "@/modules/catalog";
import {
  convertQualityStatusInTx,
  postVirtualLocationTransferInTx,
  returnToSupplierInTx,
  writeOffToLostAndFoundInTx,
} from "@/modules/inventory";
import { lockWarehouseForUpdate, requireWarehouseContext } from "@/modules/warehouses";
import { getDatabase } from "@/shared/db/client";
import { batches, bins, partners, skuPackaging, skus, warehouses, zones } from "@/shared/db/schema";
import { type DatabaseTransaction, withTransaction } from "@/shared/db/transaction";
import { type AppError, createAppError, err, ok, type Result } from "@/shared/errors";
import { generateUuidV7, isValidUuid } from "@/shared/ids";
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
  InboundQueryRepository,
  QuarantineDispositionRepository,
  ReceiptBatchRepository,
} from "./infrastructure";

let inboundTaskCreationProvider: InboundTaskCreationPort = noopInboundTaskCreationPort;

export function setInboundTaskCreationProvider(provider: InboundTaskCreationPort): void {
  inboundTaskCreationProvider = provider;
}

export function buildDefaultInboundPorts(): InboundAppPorts {
  const asnRepo = new AsnRepository();
  const receiptRepo = new ReceiptBatchRepository();
  const dispositionRepo = new QuarantineDispositionRepository();

  return {
    generateId: () => generateUuidV7(),
    now: () => new Date(),
    runInTransaction: (work) => withTransaction((transaction) => work(transaction)),
    requireWarehouseMember: async (userId, warehouseId) => {
      const ctx = await requireWarehouseContext(userId, warehouseId);
      if (!ctx.ok) {
        return err(createAppError("NOT_FOUND", "Warehouse not found."));
      }
      return ok({
        warehouseId: ctx.value.warehouse.id,
        activeRole: ctx.value.activeRole,
        timezone: ctx.value.warehouse.timezone,
      });
    },
    lockWarehouseForUpdate: async (transaction, warehouseId) => {
      const tx = transaction as DatabaseTransaction;
      const locked = await lockWarehouseForUpdate(tx, warehouseId);
      if (!locked) {
        return null;
      }
      const rows = await tx
        .select({ timezone: warehouses.timezone })
        .from(warehouses)
        .where(eq(warehouses.id, warehouseId))
        .limit(1);
      return { id: locked.id, timezone: rows[0]?.timezone ?? "Europe/Kyiv" };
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
      findActiveSupplierPartnerInTx: async (transaction, warehouseId, partnerId) => {
        const tx = transaction as DatabaseTransaction;
        const rows = await tx
          .select({ id: partners.id, isActive: partners.isActive, roleType: partners.roleType })
          .from(partners)
          .where(and(eq(partners.warehouseId, warehouseId), eq(partners.id, partnerId)))
          .limit(1);
        return rows[0] ?? null;
      },
      findSkuInTx: async (transaction, warehouseId, skuId) => {
        const tx = transaction as DatabaseTransaction;
        const rows = await tx
          .select({
            id: skus.id,
            isActive: skus.isActive,
            trackBatches: skus.trackBatches,
            requiresExpiry: skus.requiresExpiry,
          })
          .from(skus)
          .where(and(eq(skus.warehouseId, warehouseId), eq(skus.id, skuId)))
          .limit(1);
        return rows[0] ?? null;
      },
      findPackagingInTx: async (transaction, warehouseId, packagingId) => {
        const tx = transaction as DatabaseTransaction;
        const rows = await tx
          .select({
            id: skuPackaging.id,
            skuId: skuPackaging.skuId,
            isActive: skuPackaging.isActive,
            baseUomMultiplier: skuPackaging.baseUomMultiplier,
          })
          .from(skuPackaging)
          .where(and(eq(skuPackaging.warehouseId, warehouseId), eq(skuPackaging.id, packagingId)))
          .limit(1);
        return rows[0] ?? null;
      },
      findBatchByCodeInTx: async (transaction, warehouseId, skuId, batchNumber) => {
        const tx = transaction as DatabaseTransaction;
        const rows = await tx
          .select({
            id: batches.id,
            expiryDate: batches.expiryDate,
            isHeld: batches.isHeld,
          })
          .from(batches)
          .where(
            and(
              eq(batches.warehouseId, warehouseId),
              eq(batches.skuId, skuId),
              eq(batches.batchNumber, batchNumber),
            ),
          )
          .limit(1);
        return rows[0] ?? null;
      },
      ensureOrCreateBatchInTx: (transaction, input) =>
        ensureOrCreateBatchInTx(transaction as DatabaseTransaction, input),
    },
    topology: {
      findBinByIdInTx: async (transaction, warehouseId, binId) => {
        const tx = transaction as DatabaseTransaction;
        const rows = await tx
          .select({
            id: bins.id,
            canonicalAddress: bins.canonicalAddress,
            zoneType: zones.zoneType,
            isActive: bins.isActive,
            isFrozen: bins.isFrozen,
          })
          .from(bins)
          .innerJoin(zones, and(eq(zones.warehouseId, bins.warehouseId), eq(zones.id, bins.zoneId)))
          .where(and(eq(bins.warehouseId, warehouseId), eq(bins.id, binId)))
          .limit(1);
        return rows[0] ?? null;
      },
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
    taskCreation: inboundTaskCreationProvider,
  };
}

export async function createAsn(input: CreateOrUpdateAsnInput) {
  if (!isValidUuid(input.warehouseId) || !isValidUuid(input.actorUserId)) {
    return err(createAppError("NOT_FOUND", "Warehouse not found."));
  }
  return createAsnUseCase(buildDefaultInboundPorts(), input);
}

export async function updateDraftAsn(asnId: string, input: CreateOrUpdateAsnInput) {
  if (!isValidUuid(asnId) || !isValidUuid(input.warehouseId) || !isValidUuid(input.actorUserId)) {
    return err(createAppError("NOT_FOUND", "ASN not found."));
  }
  return updateDraftAsnUseCase(buildDefaultInboundPorts(), asnId, input);
}

export async function deleteDraftAsn(input: {
  readonly warehouseId: string;
  readonly actorUserId: string;
  readonly asnId: string;
}) {
  if (!isValidUuid(input.asnId) || !isValidUuid(input.warehouseId)) {
    return err(createAppError("NOT_FOUND", "ASN not found."));
  }
  return deleteDraftAsnUseCase(buildDefaultInboundPorts(), input);
}

export async function releaseAsn(input: {
  readonly warehouseId: string;
  readonly actorUserId: string;
  readonly asnId: string;
}) {
  if (!isValidUuid(input.asnId) || !isValidUuid(input.warehouseId)) {
    return err(createAppError("NOT_FOUND", "ASN not found."));
  }
  return releaseAsnUseCase(buildDefaultInboundPorts(), input);
}

export async function cancelAsn(input: {
  readonly warehouseId: string;
  readonly actorUserId: string;
  readonly asnId: string;
}) {
  if (!isValidUuid(input.asnId) || !isValidUuid(input.warehouseId)) {
    return err(createAppError("NOT_FOUND", "ASN not found."));
  }
  return cancelAsnUseCase(buildDefaultInboundPorts(), input);
}

export async function startReceivingAsn(input: {
  readonly warehouseId: string;
  readonly actorUserId: string;
  readonly asnId: string;
}) {
  if (!isValidUuid(input.asnId) || !isValidUuid(input.warehouseId)) {
    return err(createAppError("NOT_FOUND", "ASN not found."));
  }
  return startReceivingAsnUseCase(buildDefaultInboundPorts(), input);
}

export async function confirmReceiptBatch(input: ConfirmReceiptBatchInput) {
  if (!isValidUuid(input.asnId) || !isValidUuid(input.warehouseId)) {
    return err(createAppError("NOT_FOUND", "ASN not found."));
  }
  return confirmReceiptBatchUseCase(buildDefaultInboundPorts(), input);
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
  return finishReceivingAsnUseCase(buildDefaultInboundPorts(), input);
}

export async function reopenDiscrepancyAsn(input: {
  readonly warehouseId: string;
  readonly actorUserId: string;
  readonly asnId: string;
}) {
  if (!isValidUuid(input.asnId) || !isValidUuid(input.warehouseId)) {
    return err(createAppError("NOT_FOUND", "ASN not found."));
  }
  return reopenDiscrepancyAsnUseCase(buildDefaultInboundPorts(), input);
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
  return closeDiscrepancyAsnUseCase(buildDefaultInboundPorts(), input);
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
  return createQuarantineDispositionUseCase(buildDefaultInboundPorts(), input);
}

export async function listAsns(
  userId: string,
  warehouseId: string,
  filters: {
    readonly status?: AsnStatus;
    readonly search?: string;
    readonly cursor?: string;
    readonly limit?: number;
  },
) {
  const ctx = await requireWarehouseContext(userId, warehouseId);
  if (!ctx.ok) {
    return err(createAppError("NOT_FOUND", "Warehouse not found."));
  }
  const page = await new InboundQueryRepository().listAsns(warehouseId, filters);
  return ok(page);
}

export async function getAsnDetail(userId: string, warehouseId: string, asnId: string) {
  if (!isValidUuid(asnId)) {
    return err(createAppError("NOT_FOUND", "ASN not found."));
  }
  const ctx = await requireWarehouseContext(userId, warehouseId);
  if (!ctx.ok) {
    return err(createAppError("NOT_FOUND", "Warehouse not found."));
  }
  const detail = await new InboundQueryRepository().getAsnDetail(warehouseId, asnId);
  if (!detail) {
    return err(createAppError("NOT_FOUND", "ASN not found."));
  }
  return ok(detail);
}

export async function listQuarantineDispositions(
  userId: string,
  warehouseId: string,
  filters: { readonly cursor?: string; readonly limit?: number },
) {
  const ctx = await requireWarehouseContext(userId, warehouseId);
  if (!ctx.ok) {
    return err(createAppError("NOT_FOUND", "Warehouse not found."));
  }
  const page = await new InboundQueryRepository().listQuarantineDispositions(warehouseId, filters);
  return ok(page);
}

export async function listLabelMetadata(
  userId: string,
  warehouseId: string,
  input: { readonly kind?: "sku" | "bin"; readonly search?: string; readonly limit?: number },
): Promise<Result<Awaited<ReturnType<InboundQueryRepository["listLabelMetadata"]>>, AppError>> {
  const ctx = await requireWarehouseContext(userId, warehouseId);
  if (!ctx.ok) {
    return err(createAppError("NOT_FOUND", "Warehouse not found."));
  }
  const items = await new InboundQueryRepository().listLabelMetadata(warehouseId, input);
  return ok(items);
}

// Re-export getDatabase reference check helper for tests.
export { getDatabase };
