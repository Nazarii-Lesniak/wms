import "dotenv/config";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { registerWorkspaceCrossModuleProviders } from "@/instrumentation";
import { createPartner, createSku } from "@/modules/catalog";
import { confirmReceiptBatch, createAsn, releaseAsn, startReceivingAsn } from "@/modules/inbound";
import {
  abortPutawayTask,
  claimPutawayTask,
  completePutawayTask,
  listWarehouseTasks,
  overridePutawayTarget,
  pickupPutawayTask,
  reclaimPutawayTask,
} from "@/modules/tasks";
import { createBin, createZone, softFreezeBin } from "@/modules/topology";
import {
  createCustomWarehouse,
  directAddWarehouseMember,
  leaveWarehouse,
  removeWarehouseMember,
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

    const [rcvZone, stgZone, partnerRes, skuRes] = await Promise.all([
      createZone(ownerId, warehouseId, {
        code: "RCV",
        displayName: "Receiving",
        zoneType: "receiving",
      }),
      createZone(ownerId, warehouseId, {
        code: "STG",
        displayName: "Storage",
        zoneType: "storage",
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
    if (!rcvZone.ok || !stgZone.ok || !partnerRes.ok || !skuRes.ok) {
      return;
    }
    const [rcvBin, stgBin1, stgBin2] = await Promise.all([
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
        zoneId: stgZone.value.id,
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
    if (!rcvBin.ok || !stgBin1.ok || !stgBin2.ok) {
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
      quantity: 3,
    });
    await confirmReceiptBatch({
      warehouseId,
      actorUserId: ownerId,
      asnId: asnRes.value.asn.id,
      asnLineId: asnRes.value.lines[0]?.id ?? "",
      idempotencyKey: generateUuidV7(),
      qualityStatus: "good",
      targetBinId: rcvBin.value.id,
      quantity: 2,
    });

    const tasksList = await listWarehouseTasks(ownerId, warehouseId, { limit: 10 });
    expect(tasksList.ok).toBe(true);
    if (!tasksList.ok || tasksList.value.items.length < 2) {
      return;
    }
    const taskId = tasksList.value.items[0]?.id ?? "";
    const secondTaskId = tasksList.value.items[1]?.id ?? "";

    const [claim1, claim2] = await Promise.all([
      claimPutawayTask({ warehouseId, actorUserId: worker1Id, taskId }),
      claimPutawayTask({ warehouseId, actorUserId: worker2Id, taskId }),
    ]);

    const successes = [claim1, claim2].filter((c) => c.ok);
    const failures = [claim1, claim2].filter((c) => !c.ok);
    expect(successes.length).toBe(1);
    expect(failures.length).toBe(1);
    if (failures[0] && !failures[0].ok) {
      expect(failures[0].error.code).toBe("TASK_ALREADY_CLAIMED");
    }

    const winnerId = claim1.ok ? worker1Id : worker2Id;
    const loserId = claim1.ok ? worker2Id : worker1Id;
    const winnerMembershipId = claim1.ok ? m1.value.id : m2.value.id;

    // Single-active-task CONFLICT enforcement
    const secondClaim = await claimPutawayTask({
      warehouseId,
      actorUserId: winnerId,
      taskId: secondTaskId,
    });
    expect(secondClaim.ok).toBe(false);
    if (!secondClaim.ok) {
      expect(secondClaim.error.code).toBe("CONFLICT");
    }

    // Non-assignee pickup rejected (FORBIDDEN)
    const poachPickup = await pickupPutawayTask({
      warehouseId,
      actorUserId: loserId,
      taskId,
      scannedSourceBinId: rcvBin.value.id,
    });
    expect(poachPickup.ok).toBe(false);
    if (!poachPickup.ok) {
      expect(poachPickup.error.code).toBe("FORBIDDEN");
    }

    // AC-14a: manual stock move poaching staged Receiving good stock is blocked with CONFLICT
    const { createManualStockMove } = await import("@/modules/inventory");
    const poachMove = await createManualStockMove(loserId, warehouseId, {
      skuId: skuRes.value.id,
      batchId: null,
      qualityStatus: "good",
      sourceBinId: rcvBin.value.id,
      destinationBinId: stgBin2.value.id,
      quantity: 1,
    });
    expect(poachMove.ok).toBe(false);
    if (!poachMove.ok) {
      expect(poachMove.error.code).toBe("CONFLICT");
    }

    // AC-14d: block role revocation, member removal, and leaveWarehouse while holding active task
    await switchActiveRole(ownerId, warehouseId, { targetRole: "system_administrator" });
    const revokeResult = await updateMemberRoles(ownerId, warehouseId, winnerMembershipId, {
      grantedRoles: ["checker"],
    });
    expect(revokeResult.ok).toBe(false);

    const removeResult = await removeWarehouseMember(ownerId, warehouseId, winnerMembershipId);
    expect(removeResult.ok).toBe(false);

    const leaveResult = await leaveWarehouse(winnerId, warehouseId);
    expect(leaveResult.ok).toBe(false);

    // Pickup -> target override -> complete
    const pickupRes = await pickupPutawayTask({
      warehouseId,
      actorUserId: winnerId,
      taskId,
      scannedSourceBinId: rcvBin.value.id,
    });
    expect(pickupRes.ok).toBe(true);

    const overrideRes = await overridePutawayTarget({
      warehouseId,
      actorUserId: winnerId,
      taskId,
      targetBinId: stgBin2.value.id,
      reasonCode: "bin_obstructed",
      reasonExplanation: "Aisle congested",
    });
    expect(overrideRes.ok).toBe(true);

    const completeRes = await completePutawayTask({
      warehouseId,
      actorUserId: winnerId,
      taskId,
      scannedTargetBinId: stgBin2.value.id,
    });
    expect(completeRes.ok).toBe(true);
    if (completeRes.ok) {
      expect(completeRes.value.status).toBe("completed");
    }

    // Second task: claim -> pickup -> abort (and manager reclaim)
    const claimSecond = await claimPutawayTask({
      warehouseId,
      actorUserId: worker2Id,
      taskId: secondTaskId,
    });
    expect(claimSecond.ok).toBe(true);

    const abortRes = await abortPutawayTask({
      warehouseId,
      actorUserId: worker2Id,
      taskId: secondTaskId,
    });
    expect(abortRes.ok).toBe(true);

    await claimPutawayTask({
      warehouseId,
      actorUserId: worker2Id,
      taskId: secondTaskId,
    });
    await switchActiveRole(ownerId, warehouseId, { targetRole: "warehouse_manager" });
    const reclaimRes = await reclaimPutawayTask({
      warehouseId,
      actorUserId: ownerId,
      taskId: secondTaskId,
      reasonCode: "worker_off_shift",
      reasonExplanation: "Shift ended",
    });
    expect(reclaimRes.ok).toBe(true);

    // AC-14b: re-claim assigns a non-null Storage targetBinId; freezing it redirects to the remaining unfrozen Storage bin,
    // and freezing the redirected Storage bin falls back to needsTargetBin = true with targetBinId = null.
    const claimForFreeze = await claimPutawayTask({
      warehouseId,
      actorUserId: worker2Id,
      taskId: secondTaskId,
    });
    expect(claimForFreeze.ok).toBe(true);

    const { getWarehouseTaskDetail } = await import("../service");
    const beforeFreeze = await getWarehouseTaskDetail(ownerId, warehouseId, secondTaskId);
    expect(beforeFreeze.ok).toBe(true);
    const firstTargetBinId = beforeFreeze.ok ? beforeFreeze.value.targetBinId : null;
    expect(firstTargetBinId).toBeTruthy();

    if (firstTargetBinId) {
      const freezeFirstTarget = await softFreezeBin(ownerId, warehouseId, firstTargetBinId, {
        reasonCode: "damage",
        note: "First target storage bin frozen for audit",
      });
      expect(freezeFirstTarget.ok).toBe(true);

      const afterFirstFreeze = await getWarehouseTaskDetail(ownerId, warehouseId, secondTaskId);
      expect(afterFirstFreeze.ok).toBe(true);
      if (afterFirstFreeze.ok) {
        expect(afterFirstFreeze.value.targetBinId).toBeTruthy();
        expect(afterFirstFreeze.value.targetBinId).not.toBe(firstTargetBinId);
        expect(afterFirstFreeze.value.needsTargetBin).toBe(false);

        const secondTargetBinId = afterFirstFreeze.value.targetBinId as string;
        const freezeSecondTarget = await softFreezeBin(ownerId, warehouseId, secondTargetBinId, {
          reasonCode: "damage",
          note: "Second target storage bin frozen for audit",
        });
        expect(freezeSecondTarget.ok).toBe(true);

        const afterSecondFreeze = await getWarehouseTaskDetail(ownerId, warehouseId, secondTaskId);
        expect(afterSecondFreeze.ok).toBe(true);
        if (afterSecondFreeze.ok) {
          expect(afterSecondFreeze.value.targetBinId).toBeNull();
          expect(afterSecondFreeze.value.needsTargetBin).toBe(true);
        }
      }
    }

    // Pick up stock BEFORE freezing source bin, then freeze rcvBin -> abort blocks with CONFLICT (no fallback receiving bin)
    const pickupForAbort = await pickupPutawayTask({
      warehouseId,
      actorUserId: worker2Id,
      taskId: secondTaskId,
      scannedSourceBinId: rcvBin.value.id,
    });
    expect(pickupForAbort.ok).toBe(true);

    const freezeSourceRes = await softFreezeBin(ownerId, warehouseId, rcvBin.value.id, {
      reasonCode: "damage",
      note: "Source receiving bin frozen",
    });
    expect(freezeSourceRes.ok).toBe(true);

    const blockedAbort = await abortPutawayTask({
      warehouseId,
      actorUserId: worker2Id,
      taskId: secondTaskId,
    });
    expect(blockedAbort.ok).toBe(false);
    if (!blockedAbort.ok) {
      expect(blockedAbort.error.code).toBe("CONFLICT");
    }
  });
});
