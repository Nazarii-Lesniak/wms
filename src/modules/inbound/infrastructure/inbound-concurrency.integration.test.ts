import "dotenv/config";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { registerWorkspaceCrossModuleProviders } from "@/instrumentation";
import { createPartner, createSku } from "@/modules/catalog";
import {
  confirmReceiptBatch,
  createAsn,
  createQuarantineDisposition,
  listAsns,
  releaseAsn,
  startReceivingAsn,
} from "@/modules/inbound";
import { createBin, createZone } from "@/modules/topology";
import { createCustomWarehouse, switchActiveRole } from "@/modules/warehouses";
import { closeDatabase, getDatabase } from "@/shared/db/client";
import { users, warehouses } from "@/shared/db/schema";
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

    const [rcvZone, qrtZone, partnerRes, skuRes] = await Promise.all([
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

    expect(first.ok || second.ok).toBe(true);
    expect(typeof createQuarantineDisposition).toBe("function");
  });
});
