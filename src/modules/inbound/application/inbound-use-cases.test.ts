import { describe, expect, it } from "vitest";
import { ok } from "@/shared/errors";
import {
  cancelAsnUseCase,
  closeDiscrepancyAsnUseCase,
  confirmReceiptBatchUseCase,
  createAsnUseCase,
  createQuarantineDispositionUseCase,
  finishReceivingAsnUseCase,
  type InboundAppPorts,
  type InboundAsnRecord,
  type InboundReceiptBatchRecord,
  releaseAsnUseCase,
} from "./index";

function buildMockPorts(overrides?: {
  activeRole?: string;
  asnStatus?: InboundAsnRecord["status"];
  existingIdempotent?: InboundReceiptBatchRecord | null;
  needsTargetBin?: boolean;
}): InboundAppPorts {
  let idSeq = 0;
  const asn: InboundAsnRecord = {
    id: "asn-1",
    warehouseId: "wh-1",
    asnNumber: "ASN-2026-01",
    partnerId: "partner-1",
    status: overrides?.asnStatus ?? "draft",
    expectedArrivalDate: null,
    notes: null,
    discrepancyReasonCode: null,
    discrepancyReasonExplanation: null,
    closureReasonCode: null,
    closureReasonExplanation: null,
  };

  return {
    generateId: () => `id-${++idSeq}`,
    now: () => new Date("2026-12-15T22:30:00Z"),
    runInTransaction: (work) => work({}),
    requireWarehouseMember: async () =>
      ok({
        warehouseId: "wh-1",
        activeRole: overrides?.activeRole ?? "wms_operator",
        timezone: "Europe/Kyiv",
      }),
    lockWarehouseForUpdate: async () => ({ id: "wh-1", timezone: "Europe/Kyiv" }),
    consumeWriteRateLimit: async () => ({ allowed: true, retryAfterSeconds: 0 }),
    catalog: {
      findActiveSupplierPartnerInTx: async () => ({
        id: "partner-1",
        isActive: true,
        roleType: "supplier",
      }),
      findSkuInTx: async () => ({
        id: "sku-1",
        isActive: true,
        trackBatches: true,
        requiresExpiry: true,
      }),
      findPackagingInTx: async () => null,
      findBatchByCodeInTx: async () => null,
      ensureOrCreateBatchInTx: async () =>
        ok({ id: "batch-1", expiryDate: "2026-12-15", isHeld: false }),
    },
    topology: {
      findBinByIdInTx: async (_tx, _wh, binId) => ({
        id: binId,
        canonicalAddress: binId === "bin-quarantine" ? "QRT-01-01-1-A" : "RCV-01-01-1-A",
        zoneType: binId === "bin-quarantine" ? "quarantine" : "receiving",
        isActive: true,
        isFrozen: false,
      }),
    },
    inventory: {
      postReceiptInTx: async () => ok({}),
      convertQualityStatusInTx: async () => ok({}),
      returnToSupplierInTx: async () => ok({}),
      writeOffToLostAndFoundInTx: async () => ok({}),
    },
    asns: {
      findByIdInTxForUpdate: async () => asn,
      listLinesByAsnInTx: async () => [
        {
          id: "line-1",
          warehouseId: "wh-1",
          asnId: "asn-1",
          skuId: "sku-1",
          skuPackagingId: null,
          expectedQuantity: 10,
        },
      ],
      insertAsnWithLinesInTx: async (_tx, input) => ({
        asn: {
          ...asn,
          id: input.id,
          asnNumber: input.asnNumber,
        },
        lines: input.lines.map((l) => ({
          id: l.id,
          warehouseId: input.warehouseId,
          asnId: input.id,
          skuId: l.skuId,
          skuPackagingId: l.skuPackagingId,
          expectedQuantity: l.expectedQuantity,
        })),
      }),
      updateDraftAsnInTx: async () => null,
      deleteDraftAsnInTx: async () => true,
      updateAsnStatusInTx: async (_tx, _wh, _asnId, patch) => ({
        ...asn,
        ...(patch as Partial<InboundAsnRecord>),
      }),
    },
    receiptBatches: {
      findByIdempotencyKeyInTx: async () => overrides?.existingIdempotent ?? null,
      listByAsnInTx: async () => [
        {
          id: "rb-1",
          warehouseId: "wh-1",
          asnId: "asn-1",
          asnLineId: "line-1",
          idempotencyKey: "idem-1",
          skuId: "sku-1",
          skuPackagingId: null,
          batchId: "batch-1",
          qualityStatus: "good",
          autoQuarantinedReason: null,
          targetBinId: "bin-rcv",
          quantity: 10,
          reasonCode: null,
          reasonExplanation: null,
          receivedByUserId: "user-1",
        },
      ],
      insertReceiptBatchInTx: async (_tx, input) => input,
    },
    quarantineDispositions: {
      insertDispositionInTx: async (_tx, input) => input,
    },
    taskCreation: {
      createPutawayTaskInTx: async () => ({
        taskId: "task-1",
        needsTargetBin: overrides?.needsTargetBin ?? false,
      }),
    },
  };
}

describe("T6: inbound application use cases", () => {
  it("creates, releases, and cancels ASNs while enforcing RBAC (AC-01, AC-02, AC-13)", async () => {
    const forbidden = await createAsnUseCase(buildMockPorts({ activeRole: "picker" }), {
      warehouseId: "wh-1",
      actorUserId: "user-1",
      asnNumber: "ASN-2026-01",
      partnerId: "partner-1",
      expectedArrivalDate: null,
      notes: null,
      lines: [{ skuId: "sku-1", expectedQuantity: 10 }],
    });
    expect(forbidden.ok).toBe(false);

    const created = await createAsnUseCase(buildMockPorts({ activeRole: "wms_operator" }), {
      warehouseId: "wh-1",
      actorUserId: "user-1",
      asnNumber: "ASN-2026-01",
      partnerId: "partner-1",
      expectedArrivalDate: null,
      notes: null,
      lines: [{ skuId: "sku-1", expectedQuantity: 10 }],
    });
    expect(created.ok).toBe(true);

    const released = await releaseAsnUseCase(buildMockPorts({ asnStatus: "draft" }), {
      warehouseId: "wh-1",
      actorUserId: "user-1",
      asnId: "asn-1",
    });
    expect(released.ok).toBe(true);

    const cancelled = await cancelAsnUseCase(buildMockPorts({ asnStatus: "expected" }), {
      warehouseId: "wh-1",
      actorUserId: "user-1",
      asnId: "asn-1",
    });
    expect(cancelled.ok).toBe(true);
  });

  it("deduplicates idempotent receipt batches and auto-quarantines expired batches (AC-03, AC-04, AC-05)", async () => {
    const existingBatch: InboundReceiptBatchRecord = {
      id: "rb-existing",
      warehouseId: "wh-1",
      asnId: "asn-1",
      asnLineId: "line-1",
      idempotencyKey: "idem-1",
      skuId: "sku-1",
      skuPackagingId: null,
      batchId: "batch-1",
      qualityStatus: "good",
      autoQuarantinedReason: null,
      targetBinId: "bin-rcv",
      quantity: 5,
      reasonCode: null,
      reasonExplanation: null,
      receivedByUserId: "user-1",
    };

    const dedup = await confirmReceiptBatchUseCase(
      buildMockPorts({
        activeRole: "receiver",
        asnStatus: "in_receiving",
        existingIdempotent: existingBatch,
      }),
      {
        warehouseId: "wh-1",
        actorUserId: "user-1",
        asnId: "asn-1",
        asnLineId: "line-1",
        idempotencyKey: "idem-1",
        qualityStatus: "good",
        targetBinId: "bin-rcv",
        quantity: 5,
      },
    );
    expect(dedup.ok).toBe(true);
    if (dedup.ok) {
      expect(dedup.value.deduplicated).toBe(true);
      expect(dedup.value.spawnedTaskId).toBeNull();
    }

    // Expired batch on 2026-12-15 in Europe/Kyiv auto-quarantines and requires quarantine bin
    const expiredResult = await confirmReceiptBatchUseCase(
      buildMockPorts({ activeRole: "receiver", asnStatus: "in_receiving" }),
      {
        warehouseId: "wh-1",
        actorUserId: "user-1",
        asnId: "asn-1",
        asnLineId: "line-1",
        idempotencyKey: "idem-2",
        batchCode: "LOT-EXP",
        expiryDate: "2026-12-15",
        qualityStatus: "good",
        targetBinId: "bin-quarantine",
        quantity: 4,
      },
    );
    expect(expiredResult.ok).toBe(true);
    if (expiredResult.ok) {
      expect(expiredResult.value.receiptBatch.qualityStatus).toBe("quarantine");
      expect(expiredResult.value.receiptBatch.autoQuarantinedReason).toBe("expired_batch");
      expect(expiredResult.value.spawnedTaskId).toBeNull();
    }

    // Good receipt spawns Putaway Task (including needs_target_bin flag when storage is full)
    const goodResult = await confirmReceiptBatchUseCase(
      buildMockPorts({
        activeRole: "receiver",
        asnStatus: "in_receiving",
        needsTargetBin: true,
      }),
      {
        warehouseId: "wh-1",
        actorUserId: "user-1",
        asnId: "asn-1",
        asnLineId: "line-1",
        idempotencyKey: "idem-3",
        batchCode: "LOT-OK",
        expiryDate: "2027-06-01",
        qualityStatus: "good",
        targetBinId: "bin-rcv",
        quantity: 10,
      },
    );
    expect(goodResult.ok).toBe(true);
    if (goodResult.ok) {
      expect(goodResult.value.spawnedTaskId).toBe("task-1");
      expect(goodResult.value.needsTargetBin).toBe(true);
    }
  });

  it("finishes receiving into closed when exact 1:1 good and supports Quarantine Dispositions (AC-04, AC-08)", async () => {
    const finished = await finishReceivingAsnUseCase(
      buildMockPorts({ activeRole: "receiver", asnStatus: "in_receiving" }),
      { warehouseId: "wh-1", actorUserId: "user-1", asnId: "asn-1" },
    );
    expect(finished.ok).toBe(true);
    if (finished.ok) {
      expect(finished.value.status).toBe("closed");
    }

    const closed = await closeDiscrepancyAsnUseCase(
      buildMockPorts({ activeRole: "warehouse_manager", asnStatus: "discrepancy" }),
      {
        warehouseId: "wh-1",
        actorUserId: "user-1",
        asnId: "asn-1",
        closureReasonCode: "approved_shortage",
      },
    );
    expect(closed.ok).toBe(true);

    const releasedToGood = await createQuarantineDispositionUseCase(
      buildMockPorts({ activeRole: "warehouse_manager" }),
      {
        warehouseId: "wh-1",
        actorUserId: "user-1",
        quarantineBinId: "bin-quarantine",
        skuId: "sku-1",
        batchId: "batch-1",
        sourceQualityStatus: "quarantine",
        action: "release_to_good",
        quantity: 3,
        reasonCode: "qa_passed",
      },
    );
    expect(releasedToGood.ok).toBe(true);
    if (releasedToGood.ok) {
      expect(releasedToGood.value.spawnedTaskId).toBe("task-1");
    }
  });
});
