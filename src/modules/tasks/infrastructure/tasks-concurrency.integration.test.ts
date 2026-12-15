import "dotenv/config";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { registerWorkspaceCrossModuleProviders } from "@/instrumentation";
import { createPartner, createSku } from "@/modules/catalog";
import { confirmReceiptBatch, createAsn, releaseAsn, startReceivingAsn } from "@/modules/inbound";
import { claimPutawayTask, listWarehouseTasks } from "@/modules/tasks";
import { createBin, createZone } from "@/modules/topology";
import {
  createCustomWarehouse,
  directAddWarehouseMember,
  switchActiveRole,
  updateMemberRoles,
} from "@/modules/warehouses";
import { closeDatabase, getDatabase } from "@/shared/db/client";
import { users, warehouses } from "@/shared/db/schema";
import { generateUuidV7 } from "@/shared/ids";

describe("T13: tasks FOR UPDATE SKIP LOCKED concurrency & active-work guard integration", () => {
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

  it("allows at most one worker to claim an open task via SKIP LOCKED and blocks Picker role revocation while holding an active task (AC-09, AC-14d)", async () => {
    const database = getDatabase();
    const ownerId = generateUuidV7();
    const worker1Id = generateUuidV7();
    const worker2Id = generateUuidV7();
    createdUserIds.push(ownerId, worker1Id, worker2Id);

    const suffix = Date.now();
    await database.insert(users).values([
      {
        id: ownerId,
        email: `tasks_owner_${suffix}@example.test`,
        emailVerified: true,
        username: `tsk_own_${suffix}`,
        displayName: "Tasks Owner",
      },
      {
        id: worker1Id,
        email: `tasks_w1_${suffix}@example.test`,
        emailVerified: true,
        username: `tsk_w1_${suffix}`,
        displayName: "Worker 1",
      },
      {
        id: worker2Id,
        email: `tasks_w2_${suffix}@example.test`,
        emailVerified: true,
        username: `tsk_w2_${suffix}`,
        displayName: "Worker 2",
      },
    ]);

    const whResult = await createCustomWarehouse(ownerId, {
      name: `Tasks WH ${suffix}`,
      address: null,
      timezone: "Europe/Kyiv",
    });
    expect(whResult.ok).toBe(true);
    if (!whResult.ok) {
      return;
    }
    const warehouseId = whResult.value.id;
    createdWarehouseIds.push(warehouseId);

    const m1 = await directAddWarehouseMember(ownerId, warehouseId, {
      identifier: `tsk_w1_${suffix}`,
      grantedRoles: ["picker", "checker"],
    });
    const m2 = await directAddWarehouseMember(ownerId, warehouseId, {
      identifier: `tsk_w2_${suffix}`,
      grantedRoles: ["picker"],
    });
    expect(m1.ok && m2.ok).toBe(true);
    if (!m1.ok || !m2.ok) {
      return;
    }

    const [rcvZone, partnerRes, skuRes] = await Promise.all([
      createZone(ownerId, warehouseId, {
        code: "RCV",
        displayName: "Receiving",
        zoneType: "receiving",
      }),
      createPartner(ownerId, warehouseId, {
        partnerCode: `SUP2-${suffix}`,
        name: "Supplier Two",
        roleType: "supplier",
        workEmail: null,
        businessPhone: null,
      }),
      createSku(ownerId, warehouseId, {
        skuCode: "TSK-SKU-1",
        name: "Tasks Test SKU",
        description: null,
        baseUom: "piece",
        barcode: null,
        categoryId: null,
        weightKg: null,
        lengthCm: null,
        widthCm: null,
        heightCm: null,
        trackBatches: false,
        requiresExpiry: false,
      }),
    ]);
    if (!rcvZone.ok || !partnerRes.ok || !skuRes.ok) {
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
    if (!rcvBin.ok) {
      return;
    }

    await switchActiveRole(ownerId, warehouseId, { targetRole: "wms_operator" });
    const asnRes = await createAsn({
      warehouseId,
      actorUserId: ownerId,
      asnNumber: `ASN-T-${suffix}`,
      partnerId: partnerRes.value.id,
      expectedArrivalDate: null,
      notes: null,
      lines: [{ skuId: skuRes.value.id, expectedQuantity: 5 }],
    });
    if (!asnRes.ok) {
      return;
    }

    await releaseAsn({ warehouseId, actorUserId: ownerId, asnId: asnRes.value.asn.id });
    await switchActiveRole(ownerId, warehouseId, { targetRole: "receiver" });
    await startReceivingAsn({ warehouseId, actorUserId: ownerId, asnId: asnRes.value.asn.id });
    await confirmReceiptBatch({
      warehouseId,
      actorUserId: ownerId,
      asnId: asnRes.value.asn.id,
      asnLineId: asnRes.value.lines[0]?.id ?? "",
      idempotencyKey: generateUuidV7(),
      qualityStatus: "good",
      targetBinId: rcvBin.value.id,
      quantity: 5,
    });

    const tasksList = await listWarehouseTasks(ownerId, warehouseId, { limit: 10 });
    expect(tasksList.ok).toBe(true);
    if (!tasksList.ok || tasksList.value.items.length === 0) {
      return;
    }
    const taskId = tasksList.value.items[0]?.id ?? "";

    const [claim1, claim2] = await Promise.all([
      claimPutawayTask({ warehouseId, actorUserId: worker1Id, taskId }),
      claimPutawayTask({ warehouseId, actorUserId: worker2Id, taskId }),
    ]);

    const successes = [claim1, claim2].filter((c) => c.ok);
    expect(successes.length).toBe(1);

    const winnerMembershipId = claim1.ok ? m1.value.id : m2.value.id;
    await switchActiveRole(ownerId, warehouseId, { targetRole: "system_administrator" });
    const revokeResult = await updateMemberRoles(ownerId, warehouseId, winnerMembershipId, {
      grantedRoles: ["checker"],
    });
    expect(revokeResult.ok).toBe(false);
  });
});
