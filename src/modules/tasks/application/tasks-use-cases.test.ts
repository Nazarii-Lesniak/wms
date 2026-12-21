import { describe, expect, it } from "vitest";
import { createAppError, err, ok } from "@/shared/errors";
import {
  abortPutawayTaskUseCase,
  claimPutawayTaskUseCase,
  completePutawayTaskUseCase,
  createPutawayTaskInTxUseCase,
  overridePutawayTargetUseCase,
  pickupPutawayTaskUseCase,
  reclaimPutawayTaskUseCase,
  type TasksAppPorts,
  type WarehouseTaskSnapshot,
} from "./index";

function buildMockPorts(overrides?: {
  activeRole?: string;
  taskStatus?: WarehouseTaskSnapshot["status"];
  assignedToUserId?: string | null;
  pickedUpAt?: Date | null;
  needsTargetBin?: boolean;
  hasActiveTask?: boolean;
  suggestSucceeds?: boolean;
  fallbackBinExists?: boolean;
}): TasksAppPorts {
  let idSeq = 0;
  const task: WarehouseTaskSnapshot = {
    id: "task-1",
    warehouseId: "wh-1",
    taskType: "putaway",
    status: overrides?.taskStatus ?? "open",
    needsTargetBin: overrides?.needsTargetBin ?? false,
    sourceOrigin: "inbound_receipt",
    sourceReceiptBatchId: "rb-1",
    sourceDispositionId: null,
    sourceBinId: "bin-rcv",
    targetBinId: overrides?.needsTargetBin ? null : "bin-stg-1",
    expectedCommitmentId: overrides?.needsTargetBin ? null : "exp-1",
    skuId: "sku-1",
    batchId: null,
    qualityStatus: "good",
    quantity: 10,
    assignedToUserId: overrides?.assignedToUserId ?? null,
    claimedAt: overrides?.assignedToUserId ? new Date("2026-12-15T10:00:00Z") : null,
    pickedUpAt: overrides?.pickedUpAt ?? null,
    completedAt: null,
    overrideReasonCode: null,
    overrideReasonExplanation: null,
    lastReclaimedByUserId: null,
    lastReclaimedAt: null,
    lastReclaimReasonCode: null,
    lastReclaimReasonExplanation: null,
    createdByUserId: "user-1",
  };

  return {
    generateId: () => `id-${++idSeq}`,
    now: () => new Date("2026-12-15T10:05:00Z"),
    runInTransaction: (work) => work({}),
    requireWarehouseMember: async () =>
      ok({ warehouseId: "wh-1", activeRole: overrides?.activeRole ?? "picker" }),
    lockWarehouseForUpdate: async () => ({ id: "wh-1" }),
    consumeWriteRateLimit: async () => ({ allowed: true, retryAfterSeconds: 0 }),
    inventory: {
      suggestAndCommitPutawayInTx: async () =>
        overrides?.suggestSucceeds === false
          ? err(createAppError("CONFLICT", "No storage bins available"))
          : ok({ targetBinId: "bin-stg-2", expectedCommitmentId: "exp-2" }),
      releaseExpectedCommitmentInTx: async () => ok({}),
      postVirtualLocationTransferInTx: async () => ok({}),
      createExpectedCommitmentForBinInTx: async () => ok({ commitmentId: "exp-override" }),
    },
    topology: {
      findBinByIdInTx: async (_tx, _wh, binId) => ({
        id: binId,
        canonicalAddress: "STG-01-01-1-B",
        zoneType: "storage",
        isActive: true,
        isFrozen: false,
      }),
      findFallbackSourceZoneBinInTx: async () =>
        overrides?.fallbackBinExists === false
          ? null
          : { id: "bin-rcv", canonicalAddress: "RCV-01-01-1-A" },
    },
    tasks: {
      insertTaskInTx: async (_tx, input) => ({
        ...task,
        ...input,
        status: "open",
      }),
      findByIdInTxForUpdate: async () => task,
      claimOpenTaskSkipLockedInTx: async () => (task.status === "open" ? task : null),
      findActiveTaskForWorkerInTx: async () => (overrides?.hasActiveTask ? task : null),
      updateTaskInTx: async (_tx, _wh, _id, patch) => ({ ...task, ...patch }),
    },
  };
}

describe("T7: tasks application use cases", () => {
  it("creates putaway tasks with needs_target_bin fallback and lazily re-evaluates on claim (AC-09)", async () => {
    const unplaced = await createPutawayTaskInTxUseCase(
      buildMockPorts({ suggestSucceeds: false }),
      {},
      {
        warehouseId: "wh-1",
        actorUserId: "user-1",
        sourceOrigin: "inbound_receipt",
        sourceReceiptBatchId: "rb-1",
        sourceDispositionId: null,
        sourceBinId: "bin-rcv",
        skuId: "sku-1",
        batchId: null,
        quantity: 10,
      },
    );
    expect(unplaced.needsTargetBin).toBe(true);

    const claimed = await claimPutawayTaskUseCase(
      buildMockPorts({ needsTargetBin: true, suggestSucceeds: true }),
      { warehouseId: "wh-1", actorUserId: "user-1", taskId: "task-1" },
    );
    expect(claimed.ok).toBe(true);
    if (claimed.ok) {
      expect(claimed.value.status).toBe("in_progress");
      expect(claimed.value.needsTargetBin).toBe(false);
      expect(claimed.value.targetBinId).toBe("bin-stg-2");
    }
  });

  it("supports pickup, manual override, completion, and abort (AC-09, AC-10)", async () => {
    const picked = await pickupPutawayTaskUseCase(
      buildMockPorts({ taskStatus: "in_progress", assignedToUserId: "user-1" }),
      { warehouseId: "wh-1", actorUserId: "user-1", taskId: "task-1" },
    );
    expect(picked.ok).toBe(true);

    const overridden = await overridePutawayTargetUseCase(
      buildMockPorts({ taskStatus: "in_progress", assignedToUserId: "user-1" }),
      {
        warehouseId: "wh-1",
        actorUserId: "user-1",
        taskId: "task-1",
        targetBinId: "bin-stg-3",
        reasonCode: "closer_slot",
      },
    );
    expect(overridden.ok).toBe(true);
    if (overridden.ok) {
      expect(overridden.value.targetBinId).toBe("bin-stg-3");
      expect(overridden.value.expectedCommitmentId).toBe("exp-override");
    }

    const completed = await completePutawayTaskUseCase(
      buildMockPorts({
        taskStatus: "in_progress",
        assignedToUserId: "user-1",
        pickedUpAt: new Date("2026-12-15T10:02:00Z"),
      }),
      { warehouseId: "wh-1", actorUserId: "user-1", taskId: "task-1" },
    );
    expect(completed.ok).toBe(true);
    if (completed.ok) {
      expect(completed.value.status).toBe("completed");
    }

    const aborted = await abortPutawayTaskUseCase(
      buildMockPorts({
        taskStatus: "in_progress",
        assignedToUserId: "user-1",
        pickedUpAt: new Date("2026-12-15T10:02:00Z"),
      }),
      { warehouseId: "wh-1", actorUserId: "user-1", taskId: "task-1" },
    );
    expect(aborted.ok).toBe(true);
    if (aborted.ok) {
      expect(aborted.value.status).toBe("open");
    }
  });

  it("blocks supervisor reclaim when cart holds stock and zero source-zone bins are active/unfrozen (AC-11)", async () => {
    const blocked = await reclaimPutawayTaskUseCase(
      buildMockPorts({
        activeRole: "warehouse_manager",
        taskStatus: "in_progress",
        assignedToUserId: "worker-1",
        pickedUpAt: new Date("2026-12-15T10:02:00Z"),
        fallbackBinExists: false,
      }),
      {
        warehouseId: "wh-1",
        actorUserId: "manager-1",
        taskId: "task-1",
        reasonCode: "worker_off_shift",
      },
    );
    expect(blocked.ok).toBe(false);

    const reclaimed = await reclaimPutawayTaskUseCase(
      buildMockPorts({
        activeRole: "warehouse_manager",
        taskStatus: "in_progress",
        assignedToUserId: "worker-1",
        pickedUpAt: null,
      }),
      {
        warehouseId: "wh-1",
        actorUserId: "manager-1",
        taskId: "task-1",
        reasonCode: "worker_off_shift",
      },
    );
    expect(reclaimed.ok).toBe(true);
    if (reclaimed.ok) {
      expect(reclaimed.value.status).toBe("open");
      expect(reclaimed.value.assignedToUserId).toBeNull();
    }
  });

  it("enforces AC-13 warehouse_manager-only reclaim, scanned bin checks, fallback sourceBinId update, and commitment release on abort/reclaim (S1-03, S1-04, S1-07, S2-06)", async () => {
    const sysAdminReclaim = await reclaimPutawayTaskUseCase(
      buildMockPorts({
        activeRole: "system_administrator",
        taskStatus: "in_progress",
        assignedToUserId: "worker-1",
        pickedUpAt: null,
      }),
      {
        warehouseId: "wh-1",
        actorUserId: "admin-1",
        taskId: "task-1",
        reasonCode: "worker_off_shift",
      },
    );
    expect(sysAdminReclaim.ok).toBe(false);
    if (!sysAdminReclaim.ok) expect(sysAdminReclaim.error.code).toBe("FORBIDDEN");

    // Pickup rejects mismatched scannedSourceBinId
    const wrongSource = await pickupPutawayTaskUseCase(
      buildMockPorts({ taskStatus: "in_progress", assignedToUserId: "user-1" }),
      {
        warehouseId: "wh-1",
        actorUserId: "user-1",
        taskId: "task-1",
        scannedSourceBinId: "bin-wrong",
      },
    );
    expect(wrongSource.ok).toBe(false);

    // Complete rejects mismatched scannedTargetBinId
    const wrongTarget = await completePutawayTaskUseCase(
      buildMockPorts({
        taskStatus: "in_progress",
        assignedToUserId: "user-1",
        pickedUpAt: new Date("2026-12-15T10:02:00Z"),
      }),
      {
        warehouseId: "wh-1",
        actorUserId: "user-1",
        taskId: "task-1",
        scannedTargetBinId: "bin-wrong",
      },
    );
    expect(wrongTarget.ok).toBe(false);

    // Reclaim with pickedUpAt !== null returns cart stock, updates sourceBinId to fallback, releases commitment, and passes putaway_reclaim reason
    const reclaimPorts = buildMockPorts({
      activeRole: "warehouse_manager",
      taskStatus: "in_progress",
      assignedToUserId: "worker-1",
      pickedUpAt: new Date("2026-12-15T10:02:00Z"),
    });
    let transferredReasonCode: string | null | undefined;
    let releasedCommitmentId: string | null = null;
    reclaimPorts.topology.findFallbackSourceZoneBinInTx = async () => ({
      id: "bin-rcv-fallback",
      canonicalAddress: "RCV-02-01",
    });
    reclaimPorts.inventory.postVirtualLocationTransferInTx = async (_tx, input) => {
      transferredReasonCode = input.reasonCode;
      return ok({});
    };
    reclaimPorts.inventory.releaseExpectedCommitmentInTx = async (_tx, input) => {
      releasedCommitmentId = input.commitmentId;
      return ok({});
    };

    const reclaimedPickedUp = await reclaimPutawayTaskUseCase(reclaimPorts, {
      warehouseId: "wh-1",
      actorUserId: "manager-1",
      taskId: "task-1",
      reasonCode: "worker_off_shift",
    });
    expect(reclaimedPickedUp.ok).toBe(true);
    if (reclaimedPickedUp.ok) {
      expect(reclaimedPickedUp.value.sourceBinId).toBe("bin-rcv-fallback");
    }
    expect(transferredReasonCode).toBe("putaway_reclaim");
    expect(releasedCommitmentId).toBe("exp-1");
  });

  it("enforces write rate limit, single-active-task guard, and frozen/non-storage override rejection", async () => {
    const ratePorts = buildMockPorts({ taskStatus: "open" });
    ratePorts.consumeWriteRateLimit = async () => ({ allowed: false, retryAfterSeconds: 20 });
    const rateLimited = await claimPutawayTaskUseCase(ratePorts, {
      warehouseId: "wh-1",
      actorUserId: "user-1",
      taskId: "task-1",
    });
    expect(rateLimited.ok).toBe(false);
    if (!rateLimited.ok) {
      expect(rateLimited.error.code).toBe("RATE_LIMITED");
    }

    const activeConflict = await claimPutawayTaskUseCase(
      buildMockPorts({ taskStatus: "open", hasActiveTask: true }),
      {
        warehouseId: "wh-1",
        actorUserId: "user-1",
        taskId: "task-1",
      },
    );
    expect(activeConflict.ok).toBe(false);
    if (!activeConflict.ok) {
      expect(activeConflict.error.code).toBe("CONFLICT");
    }

    const frozenPorts = buildMockPorts({
      taskStatus: "in_progress",
      assignedToUserId: "user-1",
    });
    frozenPorts.topology.findBinByIdInTx = async () => ({
      id: "bin-frozen",
      canonicalAddress: "STG-02-01",
      zoneType: "storage",
      isActive: true,
      isFrozen: true,
    });
    const frozenOverride = await overridePutawayTargetUseCase(frozenPorts, {
      warehouseId: "wh-1",
      actorUserId: "user-1",
      taskId: "task-1",
      targetBinId: "bin-frozen",
      reasonCode: "bin_obstructed",
    });
    expect(frozenOverride.ok).toBe(false);
    if (!frozenOverride.ok) {
      expect(frozenOverride.error.code).toBe("LOCATION_FROZEN");
    }

    const nonStoragePorts = buildMockPorts({
      taskStatus: "in_progress",
      assignedToUserId: "user-1",
    });
    nonStoragePorts.topology.findBinByIdInTx = async () => ({
      id: "bin-rcv-2",
      canonicalAddress: "RCV-02-01",
      zoneType: "receiving",
      isActive: true,
      isFrozen: false,
    });
    const nonStorageOverride = await overridePutawayTargetUseCase(nonStoragePorts, {
      warehouseId: "wh-1",
      actorUserId: "user-1",
      taskId: "task-1",
      targetBinId: "bin-rcv-2",
      reasonCode: "bin_obstructed",
    });
    expect(nonStorageOverride.ok).toBe(false);
    if (!nonStorageOverride.ok) {
      expect(nonStorageOverride.error.code).toBe("CONFLICT");
    }
  });
});
