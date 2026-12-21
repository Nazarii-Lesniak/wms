import { describe, expect, it } from "vitest";
import { ok } from "@/shared/errors";
import {
  cancelAsnUseCase,
  closeDiscrepancyAsnUseCase,
  confirmReceiptBatchUseCase,
  createAsnUseCase,
  createQuarantineDispositionUseCase,
  deleteDraftAsnUseCase,
  finishReceivingAsnUseCase,
  type InboundAppPorts,
  type InboundAsnRecord,
  type InboundReceiptBatchRecord,
  releaseAsnUseCase,
  reopenDiscrepancyAsnUseCase,
  startReceivingAsnUseCase,
  updateDraftAsnUseCase,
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

  it("enforces strict AC-13 RBAC, in-tx role re-check, packaging multiples, and covers draft edit/delete, startReceiving, reopen, scrap/return (S1-06, S1-07, S1-08, S1-19)", async () => {
    // system_administrator and warehouse_manager cannot manage ASNs (wms_operator only)
    const mgrCreate = await createAsnUseCase(buildMockPorts({ activeRole: "warehouse_manager" }), {
      warehouseId: "wh-1",
      actorUserId: "user-1",
      asnNumber: "ASN-2026-09",
      partnerId: "partner-1",
      expectedArrivalDate: null,
      notes: null,
      lines: [{ skuId: "sku-1", expectedQuantity: 10 }],
    });
    expect(mgrCreate.ok).toBe(false);
    if (!mgrCreate.ok) expect(mgrCreate.error.code).toBe("FORBIDDEN");

    // system_administrator cannot execute supervisor discrepancy/quarantine actions (warehouse_manager only)
    const sysAdminReopen = await reopenDiscrepancyAsnUseCase(
      buildMockPorts({ activeRole: "system_administrator", asnStatus: "discrepancy" }),
      { warehouseId: "wh-1", actorUserId: "user-1", asnId: "asn-1" },
    );
    expect(sysAdminReopen.ok).toBe(false);
    if (!sysAdminReopen.ok) expect(sysAdminReopen.error.code).toBe("FORBIDDEN");

    // updateDraftAsnUseCase & deleteDraftAsnUseCase
    const draftPorts = buildMockPorts({ activeRole: "wms_operator", asnStatus: "draft" });
    draftPorts.asns.updateDraftAsnInTx = async (_tx, _wh, _id, input) => ({
      asn: {
        id: "asn-1",
        warehouseId: "wh-1",
        asnNumber: input.asnNumber,
        partnerId: input.partnerId,
        status: "draft",
        expectedArrivalDate: input.expectedArrivalDate,
        notes: input.notes,
        discrepancyReasonCode: null,
        discrepancyReasonExplanation: null,
        closureReasonCode: null,
        closureReasonExplanation: null,
      },
      lines: input.lines.map((line) => ({
        id: line.id,
        warehouseId: "wh-1",
        asnId: "asn-1",
        skuId: line.skuId,
        skuPackagingId: line.skuPackagingId,
        expectedQuantity: line.expectedQuantity,
      })),
    });
    const updatedDraft = await updateDraftAsnUseCase(draftPorts, "asn-1", {
      warehouseId: "wh-1",
      actorUserId: "user-1",
      asnNumber: "ASN-2026-01-EDITED",
      partnerId: "partner-1",
      expectedArrivalDate: null,
      notes: "updated",
      lines: [{ skuId: "sku-1", expectedQuantity: 12 }],
    });
    expect(updatedDraft.ok).toBe(true);
    const deletedDraft = await deleteDraftAsnUseCase(draftPorts, {
      warehouseId: "wh-1",
      actorUserId: "user-1",
      asnId: "asn-1",
    });
    expect(deletedDraft.ok).toBe(true);

    // Packaging multiple validation on ASN create
    const pkgPorts = buildMockPorts({ activeRole: "wms_operator" });
    pkgPorts.catalog.findPackagingInTx = async () => ({
      id: "pkg-1",
      skuId: "sku-1",
      isActive: true,
      baseUomMultiplier: 6,
    });
    const badMultiple = await createAsnUseCase(pkgPorts, {
      warehouseId: "wh-1",
      actorUserId: "user-1",
      asnNumber: "ASN-2026-10",
      partnerId: "partner-1",
      expectedArrivalDate: null,
      notes: null,
      lines: [{ skuId: "sku-1", skuPackagingId: "pkg-1", expectedQuantity: 10 }],
    });
    expect(badMultiple.ok).toBe(false);
    if (!badMultiple.ok) expect(badMultiple.error.code).toBe("VALIDATION_ERROR");

    // startReceivingAsnUseCase
    const started = await startReceivingAsnUseCase(
      buildMockPorts({ activeRole: "receiver", asnStatus: "expected" }),
      { warehouseId: "wh-1", actorUserId: "user-1", asnId: "asn-1" },
    );
    expect(started.ok).toBe(true);

    // reopenDiscrepancyAsnUseCase
    const reopened = await reopenDiscrepancyAsnUseCase(
      buildMockPorts({ activeRole: "warehouse_manager", asnStatus: "discrepancy" }),
      { warehouseId: "wh-1", actorUserId: "user-1", asnId: "asn-1" },
    );
    expect(reopened.ok).toBe(true);

    // write_off_scrap & return_to_supplier
    const scrap = await createQuarantineDispositionUseCase(
      buildMockPorts({ activeRole: "warehouse_manager" }),
      {
        warehouseId: "wh-1",
        actorUserId: "user-1",
        quarantineBinId: "bin-quarantine",
        skuId: "sku-1",
        batchId: "batch-1",
        sourceQualityStatus: "defect",
        action: "write_off_scrap",
        quantity: 2,
        reasonCode: "damaged_beyond_repair",
      },
    );
    expect(scrap.ok).toBe(true);

    const returned = await createQuarantineDispositionUseCase(
      buildMockPorts({ activeRole: "warehouse_manager" }),
      {
        warehouseId: "wh-1",
        actorUserId: "user-1",
        quarantineBinId: "bin-quarantine",
        skuId: "sku-1",
        batchId: "batch-1",
        sourceQualityStatus: "quarantine",
        action: "return_to_supplier",
        quantity: 2,
        reasonCode: "supplier_rma_approved",
      },
    );
    expect(returned.ok).toBe(true);

    // In-tx role revocation TOCTOU check
    let roleCall = 0;
    const toctouPorts = buildMockPorts({ activeRole: "wms_operator", asnStatus: "draft" });
    toctouPorts.requireWarehouseMember = async () => {
      roleCall += 1;
      return ok({
        warehouseId: "wh-1",
        activeRole: roleCall === 1 ? "wms_operator" : "picker",
        timezone: "Europe/Kyiv",
      });
    };
    const toctouRes = await releaseAsnUseCase(toctouPorts, {
      warehouseId: "wh-1",
      actorUserId: "user-1",
      asnId: "asn-1",
    });
    expect(toctouRes.ok).toBe(false);
    if (!toctouRes.ok) expect(toctouRes.error.code).toBe("FORBIDDEN");
  });

  it("transitions 1:1 good + defect ASN to discrepancy without requiring discrepancyReasonCode (AC-04/AC-08)", async () => {
    const ports = buildMockPorts({ activeRole: "receiver", asnStatus: "in_receiving" });
    ports.receiptBatches.listByAsnInTx = async () => [
      {
        id: "rcpt-good",
        warehouseId: "wh-1",
        asnId: "asn-1",
        asnLineId: "line-1",
        idempotencyKey: "k-1",
        skuId: "sku-1",
        skuPackagingId: null,
        batchId: null,
        qualityStatus: "good",
        autoQuarantinedReason: null,
        targetBinId: "bin-receiving",
        quantity: 8,
        reasonCode: null,
        reasonExplanation: null,
        receivedByUserId: "user-1",
        createdAt: new Date("2026-12-15T10:00:00Z"),
      },
      {
        id: "rcpt-defect",
        warehouseId: "wh-1",
        asnId: "asn-1",
        asnLineId: "line-1",
        idempotencyKey: "k-2",
        skuId: "sku-1",
        skuPackagingId: null,
        batchId: null,
        qualityStatus: "defect",
        autoQuarantinedReason: null,
        targetBinId: "bin-quarantine",
        quantity: 2,
        reasonCode: "damaged_in_transit",
        reasonExplanation: null,
        receivedByUserId: "user-1",
        createdAt: new Date("2026-12-15T10:01:00Z"),
      },
    ];

    const finished = await finishReceivingAsnUseCase(ports, {
      warehouseId: "wh-1",
      actorUserId: "user-1",
      asnId: "asn-1",
    });
    expect(finished.ok).toBe(true);
    if (finished.ok) {
      expect(finished.value.status).toBe("discrepancy");
    }
  });

  it("enforces write rate limit (429 RATE_LIMITED), rejects wrong-zone/frozen bins, and rejects cross-ASN idempotency collisions", async () => {
    // Rate limit rejection
    const rateLimitedPorts = buildMockPorts({ activeRole: "receiver", asnStatus: "in_receiving" });
    rateLimitedPorts.consumeWriteRateLimit = async () => ({
      allowed: false,
      retryAfterSeconds: 30,
    });
    const rateLimited = await confirmReceiptBatchUseCase(rateLimitedPorts, {
      warehouseId: "wh-1",
      actorUserId: "user-1",
      asnId: "asn-1",
      asnLineId: "line-1",
      idempotencyKey: "01950000-0000-7000-8000-000000000099",
      qualityStatus: "good",
      targetBinId: "bin-receiving",
      quantity: 2,
    });
    expect(rateLimited.ok).toBe(false);
    if (!rateLimited.ok) {
      expect(rateLimited.error.code).toBe("RATE_LIMITED");
    }

    // Wrong-zone bin rejection (good -> quarantine bin)
    const wrongZone = await confirmReceiptBatchUseCase(
      buildMockPorts({ activeRole: "receiver", asnStatus: "in_receiving" }),
      {
        warehouseId: "wh-1",
        actorUserId: "user-1",
        asnId: "asn-1",
        asnLineId: "line-1",
        idempotencyKey: "01950000-0000-7000-8000-000000000098",
        batchCode: "LOT-2027-01",
        expiryDate: "2027-06-01",
        qualityStatus: "good",
        targetBinId: "bin-quarantine",
        quantity: 2,
      },
    );
    expect(wrongZone.ok).toBe(false);
    if (!wrongZone.ok) {
      expect(wrongZone.error.code).toBe("CONFLICT");
    }

    // Frozen bin rejection
    const frozenPorts = buildMockPorts({ activeRole: "receiver", asnStatus: "in_receiving" });
    frozenPorts.topology.findBinByIdInTx = async () => ({
      id: "bin-receiving",
      canonicalAddress: "RCV-01-01",
      zoneType: "receiving",
      isActive: true,
      isFrozen: true,
    });
    const frozen = await confirmReceiptBatchUseCase(frozenPorts, {
      warehouseId: "wh-1",
      actorUserId: "user-1",
      asnId: "asn-1",
      asnLineId: "line-1",
      idempotencyKey: "01950000-0000-7000-8000-000000000097",
      batchCode: "LOT-2027-01",
      expiryDate: "2027-06-01",
      qualityStatus: "good",
      targetBinId: "bin-receiving",
      quantity: 2,
    });
    expect(frozen.ok).toBe(false);
    if (!frozen.ok) {
      expect(frozen.error.code).toBe("LOCATION_FROZEN");
    }

    // Cross-ASN idempotency collision
    const collisionPorts = buildMockPorts({ activeRole: "receiver", asnStatus: "in_receiving" });
    collisionPorts.receiptBatches.findByIdempotencyKeyInTx = async () => ({
      id: "rcpt-other",
      warehouseId: "wh-1",
      asnId: "asn-other",
      asnLineId: "line-other",
      idempotencyKey: "01950000-0000-7000-8000-000000000096",
      skuId: "sku-1",
      skuPackagingId: null,
      batchId: null,
      qualityStatus: "good",
      autoQuarantinedReason: null,
      targetBinId: "bin-receiving",
      quantity: 2,
      reasonCode: null,
      reasonExplanation: null,
      receivedByUserId: "user-1",
      createdAt: new Date("2026-12-15T10:00:00Z"),
    });
    const collision = await confirmReceiptBatchUseCase(collisionPorts, {
      warehouseId: "wh-1",
      actorUserId: "user-1",
      asnId: "asn-1",
      asnLineId: "line-1",
      idempotencyKey: "01950000-0000-7000-8000-000000000096",
      qualityStatus: "good",
      targetBinId: "bin-receiving",
      quantity: 2,
    });
    expect(collision.ok).toBe(false);
    if (!collision.ok) {
      expect(collision.error.code).toBe("CONFLICT");
    }
  });
});
