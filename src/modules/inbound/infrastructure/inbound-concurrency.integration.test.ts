import "dotenv/config";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { registerWorkspaceCrossModuleProviders } from "@/instrumentation";
import { createPartner, createSku } from "@/modules/catalog";
import {
  cancelAsn,
  closeDiscrepancyAsn,
  confirmReceiptBatch,
  createAsn,
  createQuarantineDisposition,
  deleteDraftAsn,
  finishReceivingAsn,
  getAsnDetail,
  listAsns,
  releaseAsn,
  reopenDiscrepancyAsn,
  startReceivingAsn,
  updateDraftAsn,
} from "@/modules/inbound";
import { createBin, createZone } from "@/modules/topology";
import { createCustomWarehouse, switchActiveRole } from "@/modules/warehouses";
import { closeDatabase, getDatabase } from "@/shared/db/client";
import { inboundReceiptBatches, stockQuants, users, warehouses } from "@/shared/db/schema";
import { generateUuidV7 } from "@/shared/ids";

describe("T13: inbound concurrency, idempotency, and RBAC integration", () => {
  const createdUserIds: string[] = [];
  const createdWarehouseIds: string[] = [];

  beforeAll(() => {
    registerWorkspaceCrossModuleProviders();
  });

  afterAll(async () => {
    const database = getDatabase();
    for (const warehouseId of createdWarehouseIds) {
      await database.delete(warehouses).where(eq(warehouses.id, warehouseId));
    }
    for (const userId of createdUserIds) {
      await database.delete(users).where(eq(users.id, userId));
    }
    await closeDatabase();
  });

  it("deduplicates concurrent confirmReceiptBatch calls sharing one idempotencyKey and hides non-member warehouses (AC-03, AC-05, AC-13)", async () => {
    const database = getDatabase();
    const ownerId = generateUuidV7();
    const outsiderId = generateUuidV7();
    createdUserIds.push(ownerId, outsiderId);

    const suffix = Date.now();
    await database.insert(users).values([
      {
        id: ownerId,
        email: `inbound_owner_${suffix}@example.test`,
        emailVerified: true,
        username: `inb_own_${suffix}`,
        displayName: "Inbound Owner",
      },
      {
        id: outsiderId,
        email: `inbound_outsider_${suffix}@example.test`,
        emailVerified: true,
        username: `inb_out_${suffix}`,
        displayName: "Outsider",
      },
    ]);

    const whResult = await createCustomWarehouse(ownerId, {
      name: `Inbound WH ${suffix}`,
      address: null,
      timezone: "Europe/Kyiv",
    });
    expect(whResult.ok).toBe(true);
    if (!whResult.ok) {
      return;
    }
    const warehouseId = whResult.value.id;
    createdWarehouseIds.push(warehouseId);

    // Non-member probe returns NOT_FOUND (hide-existence)
    const probe = await listAsns(outsiderId, warehouseId, { limit: 10 });
    expect(probe.ok).toBe(false);
    if (!probe.ok) {
      expect(probe.error.code).toBe("NOT_FOUND");
    }

    const [rcvZone, qrtZone] = await Promise.all([
      createZone(ownerId, warehouseId, {
        code: "RCV",
        displayName: "Receiving",
        zoneType: "receiving",
      }),
      createZone(ownerId, warehouseId, {
        code: "QRT",
        displayName: "Quarantine",
        zoneType: "quarantine",
      }),
    ]);
    await switchActiveRole(ownerId, warehouseId, { targetRole: "wms_operator" });
    const [partnerRes, skuRes] = await Promise.all([
      createPartner(ownerId, warehouseId, {
        partnerCode: `SUP-${suffix}`,
        name: "Supplier One",
        roleType: "supplier",
        workEmail: null,
        businessPhone: null,
      }),
      createSku(ownerId, warehouseId, {
        skuCode: "INB-SKU-1",
        name: "Inbound Test SKU",
        description: null,
        baseUom: "piece",
        barcode: "4820001112223",
        categoryId: null,
        weightKg: null,
        lengthCm: null,
        widthCm: null,
        heightCm: null,
        trackBatches: false,
        requiresExpiry: false,
      }),
    ]);
    await switchActiveRole(ownerId, warehouseId, { targetRole: "system_administrator" });
    expect(rcvZone.ok && qrtZone.ok && partnerRes.ok && skuRes.ok).toBe(true);
    if (!rcvZone.ok || !qrtZone.ok || !partnerRes.ok || !skuRes.ok) {
      return;
    }

    const rcvBin = await createBin(ownerId, warehouseId, {
      zoneId: rcvZone.value.id,
      aisle: "01",
      rack: "01",
      tier: 1,
      slot: "A",
      storageMode: "dynamic",
      pickSequence: null,
      maxWeightKg: null,
      maxLengthCm: null,
      maxWidthCm: null,
      maxHeightCm: null,
    });
    expect(rcvBin.ok).toBe(true);
    if (!rcvBin.ok) {
      return;
    }

    await switchActiveRole(ownerId, warehouseId, { targetRole: "wms_operator" });
    const asnRes = await createAsn({
      warehouseId,
      actorUserId: ownerId,
      asnNumber: `ASN-${suffix}`,
      partnerId: partnerRes.value.id,
      expectedArrivalDate: null,
      notes: null,
      lines: [{ skuId: skuRes.value.id, expectedQuantity: 10 }],
    });
    expect(asnRes.ok).toBe(true);
    if (!asnRes.ok) {
      return;
    }

    await releaseAsn({ warehouseId, actorUserId: ownerId, asnId: asnRes.value.asn.id });
    await switchActiveRole(ownerId, warehouseId, { targetRole: "receiver" });
    await startReceivingAsn({ warehouseId, actorUserId: ownerId, asnId: asnRes.value.asn.id });

    const idempotencyKey = generateUuidV7();
    const lineId = asnRes.value.lines[0]?.id ?? "";
    const [first, second] = await Promise.all([
      confirmReceiptBatch({
        warehouseId,
        actorUserId: ownerId,
        asnId: asnRes.value.asn.id,
        asnLineId: lineId,
        idempotencyKey,
        qualityStatus: "good",
        targetBinId: rcvBin.value.id,
        quantity: 10,
      }),
      confirmReceiptBatch({
        warehouseId,
        actorUserId: ownerId,
        asnId: asnRes.value.asn.id,
        asnLineId: lineId,
        idempotencyKey,
        qualityStatus: "good",
        targetBinId: rcvBin.value.id,
        quantity: 10,
      }),
    ]);

    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    if (first.ok && second.ok) {
      const dedupFlags = [first.value.deduplicated, second.value.deduplicated].sort();
      expect(dedupFlags).toEqual([false, true]);
      expect(first.value.receiptBatch.id).toBe(second.value.receiptBatch.id);
    }

    const batchRows = await database
      .select()
      .from(inboundReceiptBatches)
      .where(eq(inboundReceiptBatches.warehouseId, warehouseId));
    expect(batchRows.length).toBe(1);

    const quantRows = await database
      .select()
      .from(stockQuants)
      .where(eq(stockQuants.warehouseId, warehouseId));
    const goodQuant = quantRows.find(
      (q) => q.locationId === rcvBin.value.id && q.qualityStatus === "good",
    );
    expect(goodQuant?.quantityOnHand).toBe(10);

    // Distinct idempotencyKey posts a second separate receipt batch
    const distinctReceipt = await confirmReceiptBatch({
      warehouseId,
      actorUserId: ownerId,
      asnId: asnRes.value.asn.id,
      asnLineId: lineId,
      idempotencyKey: generateUuidV7(),
      qualityStatus: "good",
      targetBinId: rcvBin.value.id,
      quantity: 2,
    });
    expect(distinctReceipt.ok).toBe(true);
    if (distinctReceipt.ok) {
      expect(distinctReceipt.value.deduplicated).toBe(false);
    }

    // Discrepancy review -> reopen -> finish -> close (AC-14e)
    const finishToDiscrepancy = await finishReceivingAsn({
      warehouseId,
      actorUserId: ownerId,
      asnId: asnRes.value.asn.id,
      discrepancyReasonCode: "supplier_surplus",
      discrepancyReasonExplanation: "Two extra units arrived",
    });
    expect(finishToDiscrepancy.ok).toBe(true);
    if (finishToDiscrepancy.ok) {
      expect(finishToDiscrepancy.value.status).toBe("discrepancy");
    }

    await switchActiveRole(ownerId, warehouseId, { targetRole: "warehouse_manager" });
    const reopenRes = await reopenDiscrepancyAsn({
      warehouseId,
      actorUserId: ownerId,
      asnId: asnRes.value.asn.id,
    });
    expect(reopenRes.ok).toBe(true);
    if (reopenRes.ok) {
      expect(reopenRes.value.status).toBe("in_receiving");
    }

    await switchActiveRole(ownerId, warehouseId, { targetRole: "receiver" });
    await finishReceivingAsn({
      warehouseId,
      actorUserId: ownerId,
      asnId: asnRes.value.asn.id,
      discrepancyReasonCode: "supplier_surplus",
      discrepancyReasonExplanation: "Confirmed surplus",
    });

    await switchActiveRole(ownerId, warehouseId, { targetRole: "warehouse_manager" });
    const closeRes = await closeDiscrepancyAsn({
      warehouseId,
      actorUserId: ownerId,
      asnId: asnRes.value.asn.id,
      closureReasonCode: "supplier_claim_opened",
      closureReasonExplanation: "Claim filed",
    });
    expect(closeRes.ok).toBe(true);
    if (closeRes.ok) {
      expect(closeRes.value.status).toBe("closed");
    }
  });

  it("supports ASN CRUD/cancel, auto-quarantines expired batches, and executes all 3 quarantine dispositions with RBAC (AC-02, AC-06, AC-08)", async () => {
    const database = getDatabase();
    const ownerId = generateUuidV7();
    createdUserIds.push(ownerId);

    const suffix = Date.now() + 1;
    await database.insert(users).values({
      id: ownerId,
      email: `inbound_qrt_${suffix}@example.test`,
      emailVerified: true,
      username: `inb_qrt_${suffix}`,
      displayName: "Quarantine Owner",
    });

    const whResult = await createCustomWarehouse(ownerId, {
      name: `Quarantine WH ${suffix}`,
      address: null,
      timezone: "Europe/Kyiv",
    });
    expect(whResult.ok).toBe(true);
    if (!whResult.ok) {
      return;
    }
    const warehouseId = whResult.value.id;
    createdWarehouseIds.push(warehouseId);

    const [rcvZone, qrtZone, stgZone] = await Promise.all([
      createZone(ownerId, warehouseId, {
        code: "RCV",
        displayName: "Receiving",
        zoneType: "receiving",
      }),
      createZone(ownerId, warehouseId, {
        code: "QRT",
        displayName: "Quarantine",
        zoneType: "quarantine",
      }),
      createZone(ownerId, warehouseId, {
        code: "STG",
        displayName: "Storage",
        zoneType: "storage",
      }),
    ]);
    await switchActiveRole(ownerId, warehouseId, { targetRole: "wms_operator" });
    const [partnerRes, skuRes] = await Promise.all([
      createPartner(ownerId, warehouseId, {
        partnerCode: `SUP-Q-${suffix}`,
        name: "Supplier Q",
        roleType: "supplier",
        workEmail: null,
        businessPhone: null,
      }),
      createSku(ownerId, warehouseId, {
        skuCode: "QRT-SKU-1",
        name: "Expiry Tracked SKU",
        description: null,
        baseUom: "piece",
        barcode: "4820009998887",
        categoryId: null,
        weightKg: null,
        lengthCm: null,
        widthCm: null,
        heightCm: null,
        trackBatches: true,
        requiresExpiry: true,
      }),
    ]);
    await switchActiveRole(ownerId, warehouseId, { targetRole: "system_administrator" });
    if (!rcvZone.ok || !qrtZone.ok || !stgZone.ok || !partnerRes.ok || !skuRes.ok) {
      return;
    }

    const [rcvBin, qrtBin, stgBin] = await Promise.all([
      createBin(ownerId, warehouseId, {
        zoneId: rcvZone.value.id,
        aisle: "01",
        rack: "01",
        tier: 1,
        slot: "A",
        storageMode: "dynamic",
        pickSequence: null,
        maxWeightKg: null,
        maxLengthCm: null,
        maxWidthCm: null,
        maxHeightCm: null,
      }),
      createBin(ownerId, warehouseId, {
        zoneId: qrtZone.value.id,
        aisle: "01",
        rack: "01",
        tier: 1,
        slot: "B",
        storageMode: "dynamic",
        pickSequence: null,
        maxWeightKg: null,
        maxLengthCm: null,
        maxWidthCm: null,
        maxHeightCm: null,
      }),
      createBin(ownerId, warehouseId, {
        zoneId: stgZone.value.id,
        aisle: "01",
        rack: "01",
        tier: 1,
        slot: "C",
        storageMode: "dynamic",
        pickSequence: null,
        maxWeightKg: null,
        maxLengthCm: null,
        maxWidthCm: null,
        maxHeightCm: null,
      }),
    ]);
    if (!rcvBin.ok || !qrtBin.ok || !stgBin.ok) {
      return;
    }

    // RBAC: receiver cannot create ASN
    await switchActiveRole(ownerId, warehouseId, { targetRole: "receiver" });
    const forbiddenCreate = await createAsn({
      warehouseId,
      actorUserId: ownerId,
      asnNumber: `ASN-FORB-${suffix}`,
      partnerId: partnerRes.value.id,
      expectedArrivalDate: null,
      notes: null,
      lines: [{ skuId: skuRes.value.id, expectedQuantity: 6 }],
    });
    expect(forbiddenCreate.ok).toBe(false);
    if (!forbiddenCreate.ok) {
      expect(forbiddenCreate.error.code).toBe("FORBIDDEN");
    }

    // ASN CRUD + delete + cancel
    await switchActiveRole(ownerId, warehouseId, { targetRole: "wms_operator" });
    const draftToDelete = await createAsn({
      warehouseId,
      actorUserId: ownerId,
      asnNumber: `ASN-DEL-${suffix}`,
      partnerId: partnerRes.value.id,
      expectedArrivalDate: null,
      notes: null,
      lines: [{ skuId: skuRes.value.id, expectedQuantity: 2 }],
    });
    expect(draftToDelete.ok).toBe(true);
    if (draftToDelete.ok) {
      const updated = await updateDraftAsn(draftToDelete.value.asn.id, {
        warehouseId,
        actorUserId: ownerId,
        asnNumber: `ASN-DEL-${suffix}`,
        partnerId: partnerRes.value.id,
        expectedArrivalDate: null,
        notes: "Updated note",
        lines: [{ skuId: skuRes.value.id, expectedQuantity: 4 }],
      });
      expect(updated.ok).toBe(true);
      const deleted = await deleteDraftAsn({
        warehouseId,
        actorUserId: ownerId,
        asnId: draftToDelete.value.asn.id,
      });
      expect(deleted.ok).toBe(true);
    }

    const asnToCancel = await createAsn({
      warehouseId,
      actorUserId: ownerId,
      asnNumber: `ASN-CXL-${suffix}`,
      partnerId: partnerRes.value.id,
      expectedArrivalDate: null,
      notes: null,
      lines: [{ skuId: skuRes.value.id, expectedQuantity: 3 }],
    });
    if (asnToCancel.ok) {
      await releaseAsn({ warehouseId, actorUserId: ownerId, asnId: asnToCancel.value.asn.id });
      const cancelled = await cancelAsn({
        warehouseId,
        actorUserId: ownerId,
        asnId: asnToCancel.value.asn.id,
      });
      expect(cancelled.ok).toBe(true);
      if (cancelled.ok) {
        expect(cancelled.value.status).toBe("cancelled");
      }
    }

    // Active ASN for expired batch auto-quarantine + 3 dispositions
    const asnRes = await createAsn({
      warehouseId,
      actorUserId: ownerId,
      asnNumber: `ASN-Q-${suffix}`,
      partnerId: partnerRes.value.id,
      expectedArrivalDate: null,
      notes: null,
      lines: [{ skuId: skuRes.value.id, expectedQuantity: 6 }],
    });
    if (!asnRes.ok) {
      return;
    }
    await releaseAsn({ warehouseId, actorUserId: ownerId, asnId: asnRes.value.asn.id });
    await switchActiveRole(ownerId, warehouseId, { targetRole: "receiver" });
    await startReceivingAsn({ warehouseId, actorUserId: ownerId, asnId: asnRes.value.asn.id });

    const expiredReceipt = await confirmReceiptBatch({
      warehouseId,
      actorUserId: ownerId,
      asnId: asnRes.value.asn.id,
      asnLineId: asnRes.value.lines[0]?.id ?? "",
      idempotencyKey: generateUuidV7(),
      qualityStatus: "good",
      targetBinId: qrtBin.value.id,
      quantity: 6,
      batchCode: `LOT-EXP-${suffix}`,
      expiryDate: "2020-01-01",
    });
    expect(expiredReceipt.ok).toBe(true);
    if (!expiredReceipt.ok) {
      return;
    }
    expect(expiredReceipt.value.receiptBatch.qualityStatus).toBe("quarantine");

    const detail = await getAsnDetail(ownerId, warehouseId, asnRes.value.asn.id);
    expect(detail.ok).toBe(true);
    const batchId = expiredReceipt.value.receiptBatch.batchId;

    // Receiver cannot run quarantine disposition
    const forbiddenDisp = await createQuarantineDisposition({
      warehouseId,
      actorUserId: ownerId,
      quarantineBinId: qrtBin.value.id,
      skuId: skuRes.value.id,
      batchId,
      sourceQualityStatus: "quarantine",
      action: "write_off_scrap",
      quantity: 1,
      reasonCode: "damaged_beyond_repair",
      reasonExplanation: "Unauthorized check",
    });
    expect(forbiddenDisp.ok).toBe(false);
    if (!forbiddenDisp.ok) {
      expect(forbiddenDisp.error.code).toBe("FORBIDDEN");
    }

    // AC-08 / AC-14c: Manager cannot release an EXPIRED batch to good
    await switchActiveRole(ownerId, warehouseId, { targetRole: "warehouse_manager" });
    const blockedExpiredRelease = await createQuarantineDisposition({
      warehouseId,
      actorUserId: ownerId,
      quarantineBinId: qrtBin.value.id,
      skuId: skuRes.value.id,
      batchId,
      sourceQualityStatus: "quarantine",
      action: "release_to_good",
      quantity: 2,
      reasonCode: "qa_passed",
      reasonExplanation: "Should fail because batch is expired",
    });
    expect(blockedExpiredRelease.ok).toBe(false);
    if (!blockedExpiredRelease.ok) {
      expect(blockedExpiredRelease.error.code).toBe("CONFLICT");
    }

    // Manager runs return_to_supplier and write_off_scrap on expired quarantine lot
    const dReturn = await createQuarantineDisposition({
      warehouseId,
      actorUserId: ownerId,
      quarantineBinId: qrtBin.value.id,
      skuId: skuRes.value.id,
      batchId,
      sourceQualityStatus: "quarantine",
      action: "return_to_supplier",
      quantity: 3,
      reasonCode: "supplier_rma_approved",
      reasonExplanation: "Returned expired batch",
    });
    const dScrap = await createQuarantineDisposition({
      warehouseId,
      actorUserId: ownerId,
      quarantineBinId: qrtBin.value.id,
      skuId: skuRes.value.id,
      batchId,
      sourceQualityStatus: "quarantine",
      action: "write_off_scrap",
      quantity: 3,
      reasonCode: "expired_stock",
      reasonExplanation: "Scrapped remaining expired units",
    });
    expect(dReturn.ok && dScrap.ok).toBe(true);

    // Non-expired unheld quarantine lot CAN be released to good and spawns a Putaway Task (AC-08)
    await switchActiveRole(ownerId, warehouseId, { targetRole: "receiver" });
    const freshQuarantineReceipt = await confirmReceiptBatch({
      warehouseId,
      actorUserId: ownerId,
      asnId: asnRes.value.asn.id,
      asnLineId: asnRes.value.lines[0]?.id ?? "",
      idempotencyKey: generateUuidV7(),
      qualityStatus: "quarantine",
      targetBinId: qrtBin.value.id,
      quantity: 2,
      batchCode: `LOT-OK-${suffix}`,
      expiryDate: "2028-06-01",
      reasonCode: "quality_defect",
      reasonExplanation: "Pending QA check",
    });
    expect(freshQuarantineReceipt.ok).toBe(true);
    if (!freshQuarantineReceipt.ok) {
      return;
    }

    await switchActiveRole(ownerId, warehouseId, { targetRole: "warehouse_manager" });
    const dRelease = await createQuarantineDisposition({
      warehouseId,
      actorUserId: ownerId,
      quarantineBinId: qrtBin.value.id,
      skuId: skuRes.value.id,
      batchId: freshQuarantineReceipt.value.receiptBatch.batchId,
      sourceQualityStatus: "quarantine",
      action: "release_to_good",
      quantity: 2,
      reasonCode: "qa_passed",
      reasonExplanation: "QA cleared unheld non-expired batch",
    });
    expect(dRelease.ok).toBe(true);
    if (dRelease.ok) {
      expect(dRelease.value.spawnedTaskId).toBeTruthy();
    }
  });
});
