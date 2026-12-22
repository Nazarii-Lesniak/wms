import { describe, expect, it, vi } from "vitest";
import { ok } from "@/shared/errors";
import { claimOutboundTaskUseCase, reclaimOutboundTaskUseCase } from "./outbound-tasks";
import type { TasksAppPorts, WarehouseTaskSnapshot } from "./ports";
import {
  abortPutbackTaskUseCase,
  completePutbackTaskUseCase,
  pickupPutbackTaskUseCase,
  reassignCartPutbackTaskUseCase,
} from "./putback-tasks";

function buildTask(overrides: Partial<WarehouseTaskSnapshot> = {}): WarehouseTaskSnapshot {
  return {
    id: "task-1",
    warehouseId: "wh-1",
    taskType: "pick",
    status: "open",
    needsTargetBin: false,
    sourceOrigin: "outbound_order",
    sourceReceiptBatchId: null,
    sourceDispositionId: null,
    outboundOrderId: "ord-1",
    isVip: false,
    sourceBinId: "",
    targetBinId: null,
    expectedCommitmentId: null,
    skuId: "",
    batchId: null,
    qualityStatus: "good",
    quantity: 0,
    assignedToUserId: null,
    claimedAt: null,
    pickedUpAt: null,
    completedAt: null,
    overrideReasonCode: null,
    overrideReasonExplanation: null,
    lastReclaimedByUserId: null,
    lastReclaimedAt: null,
    lastReclaimReasonCode: null,
    lastReclaimReasonExplanation: null,
    createdByUserId: "u-1",
    ...overrides,
  };
}

function makeTasksPorts(
  task: WarehouseTaskSnapshot,
  overrides?: {
    role?: string;
    activeWorkerTask?: WarehouseTaskSnapshot | null;
    targetWorkerActiveTask?: WarehouseTaskSnapshot | null;
    hasCartStock?: boolean;
  },
) {
  let idCounter = 0;
  const onPickClaimedSpy = vi.fn(async () => ok(undefined));
  const onPickReclaimedEmptySpy = vi.fn(async () => ok(undefined));
  const onPickReclaimedCartSpy = vi.fn(async () => ok(undefined));
  const onPutbackCompletedSpy = vi.fn(async () => ok(undefined));
  const onCartPutbackReassignedSpy = vi.fn(async () => ok(undefined));
  const transferVirtualCartsSpy = vi.fn(async () => ok({ ledgerEntryId: "led-handoff" }));
  const transferVirtualLocationSpy = vi.fn(async () => ok({ ledgerEntryId: "led-putback" }));
  const promoteBoundPendingSpy = vi.fn(async () =>
    buildTask({
      id: "task-pb-2",
      taskType: "putback",
      status: "in_progress",
      sourceOrigin: "outbound_cancel_cart",
      assignedToUserId: "picker-1",
    }),
  );

  const ports: TasksAppPorts = {
    generateId: () => `11111111-1111-7111-8111-${String(++idCounter).padStart(12, "0")}`,
    now: () => new Date("2026-12-21T10:00:00Z"),
    runInTransaction: async (work) => work("mock-tx"),
    requireWarehouseMember: async (userId) =>
      ok({
        warehouseId: "wh-1",
        activeRole: userId.startsWith("picker-") ? "picker" : (overrides?.role ?? "picker"),
      }),
    lockWarehouseForUpdate: async () => ({ id: "wh-1" }),
    consumeWriteRateLimit: async () => ({ allowed: true, retryAfterSeconds: 0 }),
    inventory: {
      suggestAndCommitPutawayInTx: async () =>
        ok({
          targetBinId: "bin-stg-1",
          targetBinAddress: "STG-01-01-1-A",
          expectedCommitmentId: "commit-1",
          needsTargetBin: false,
        }),
      releaseExpectedCommitmentInTx: async () => ok(undefined),
      postVirtualLocationTransferInTx: transferVirtualLocationSpy,
      createExpectedCommitmentForBinInTx: async () => ok({ commitmentId: "commit-2" }),
      hasNonEmptyVirtualCartInTx: async () => Boolean(overrides?.hasCartStock),
      transferBetweenVirtualCartsInTx: transferVirtualCartsSpy,
    },
    topology: {
      findBinByIdInTx: async (_tx, _whId, binId) => ({
        id: binId,
        zoneType: "storage",
        canonicalAddress: "STG-01-01-1-A",
        isActive: true,
        isFrozen: false,
      }),
      findFallbackSourceZoneBinInTx: async () => null,
    },
    tasks: {
      insertTaskInTx: async () => task,
      findByIdInTxForUpdate: async () => task,
      claimOpenTaskSkipLockedInTx: async () => task,
      findActiveTaskForWorkerInTx: async (_tx, _whId, workerId) =>
        workerId === "picker-2"
          ? (overrides?.targetWorkerActiveTask ?? null)
          : (overrides?.activeWorkerTask ?? null),
      updateTaskInTx: async (_tx, _whId, _id, patch) => ({ ...task, ...patch }),
      promoteNextBoundPendingPutbackInTx: promoteBoundPendingSpy,
    },
    outboundLifecycle: {
      onPickTaskClaimedInTx: onPickClaimedSpy,
      onPickTaskReclaimedEmptyInTx: onPickReclaimedEmptySpy,
      onPickTaskReclaimedWithCartInTx: onPickReclaimedCartSpy,
      onPutbackCompletedInTx: onPutbackCompletedSpy,
      onCartPutbackReassignedInTx: onCartPutbackReassignedSpy,
    },
  };

  return {
    ports,
    onPickClaimedSpy,
    onPickReclaimedEmptySpy,
    onPickReclaimedCartSpy,
    onPutbackCompletedSpy,
    onCartPutbackReassignedSpy,
    transferVirtualCartsSpy,
    transferVirtualLocationSpy,
    promoteBoundPendingSpy,
  };
}

describe("T9: extended tasks outbound & putback use cases", () => {
  it("claims open pick task and notifies outbound lifecycle without importing outbound (AC-04)", async () => {
    const task = buildTask({ taskType: "pick", status: "open" });
    const { ports, onPickClaimedSpy } = makeTasksPorts(task, { role: "picker" });
    const res = await claimOutboundTaskUseCase(ports, "picker-1", "wh-1", "task-1");
    expect(res.ok).toBe(true);
    expect(onPickClaimedSpy).toHaveBeenCalledWith("mock-tx", "wh-1", "ord-1", "picker-1");
  });

  it("supports two-mode supervisor reclaim for stalled In Picking tasks (ADR-0005, AC-03)", async () => {
    const task = buildTask({
      taskType: "pick",
      status: "in_progress",
      assignedToUserId: "picker-1",
    });
    const empty = makeTasksPorts(task, { role: "warehouse_manager", hasCartStock: false });
    const rEmpty = await reclaimOutboundTaskUseCase(empty.ports, "sup-1", "wh-1", "task-1", {
      mode: "release_open",
      reasonCode: "worker_off_shift",
    });
    expect(rEmpty.ok).toBe(true);
    expect(empty.onPickReclaimedEmptySpy).toHaveBeenCalledTimes(1);

    const withCart = makeTasksPorts(task, { role: "warehouse_manager", hasCartStock: true });
    const releaseWithCartDenied = await reclaimOutboundTaskUseCase(
      withCart.ports,
      "sup-1",
      "wh-1",
      "task-1",
      {
        mode: "release_open",
        reasonCode: "stalled_cart",
      },
    );
    expect(releaseWithCartDenied.ok).toBe(false);
    if (!releaseWithCartDenied.ok) expect(releaseWithCartDenied.error.code).toBe("CONFLICT");

    const rCart = await reclaimOutboundTaskUseCase(withCart.ports, "sup-1", "wh-1", "task-1", {
      mode: "cart_recovery",
      reasonCode: "stalled_cart",
    });
    expect(rCart.ok).toBe(true);
    if (rCart.ok) {
      expect(rCart.value.reclaimedTask.id).toBe("task-1");
      expect(Array.isArray(rCart.value.spawnedPutbackTasks)).toBe(true);
      expect("order" in rCart.value).toBe(true);
    }
    expect(withCart.onPickReclaimedCartSpy).toHaveBeenCalledTimes(1);
  });

  it("completes Putback Task, auto-promotes bound_pending, blocks cart abort, and reassigns cart handoff (AC-13, AC-13b)", async () => {
    const cartPutback = buildTask({
      id: "task-pb-1",
      taskType: "putback",
      status: "in_progress",
      sourceOrigin: "outbound_cancel_cart",
      skuId: "sku-1",
      quantity: 4,
      targetBinId: "bin-stg-1",
      expectedCommitmentId: "commit-1",
      assignedToUserId: "picker-1",
      pickedUpAt: new Date("2026-12-21T09:50:00Z"),
    });

    const completeMock = makeTasksPorts(cartPutback, { role: "picker" });
    const done = await completePutbackTaskUseCase(
      completeMock.ports,
      "picker-1",
      "wh-1",
      "task-pb-1",
    );
    expect(done.ok).toBe(true);
    if (done.ok) {
      expect(done.value.promotedNextCartTask).toEqual(done.value.promotedTask);
    }
    expect(completeMock.transferVirtualLocationSpy).toHaveBeenCalledTimes(1);
    expect(completeMock.onPutbackCompletedSpy).toHaveBeenCalledTimes(1);
    expect(completeMock.promoteBoundPendingSpy).toHaveBeenCalledTimes(1);

    const abortDenied = await abortPutbackTaskUseCase(
      completeMock.ports,
      "picker-1",
      "wh-1",
      "task-pb-1",
    );
    expect(abortDenied.ok).toBe(false);
    if (!abortDenied.ok) expect(abortDenied.error.code).toBe("CONFLICT");

    const sup = makeTasksPorts(cartPutback, { role: "warehouse_manager" });
    const reassigned = await reassignCartPutbackTaskUseCase(
      sup.ports,
      "sup-1",
      "wh-1",
      "task-pb-1",
      { targetWorkerUserId: "picker-2", physicalHandoffConfirmed: true },
    );
    expect(reassigned.ok).toBe(true);
    expect(sup.transferVirtualCartsSpy).toHaveBeenCalledTimes(1);
    expect(sup.onCartPutbackReassignedSpy).toHaveBeenCalledTimes(1);
    expect(sup.promoteBoundPendingSpy).toHaveBeenCalledTimes(1);

    const nonPickerTarget = await reassignCartPutbackTaskUseCase(
      sup.ports,
      "sup-1",
      "wh-1",
      "task-pb-1",
      { targetWorkerUserId: "mgr-2", physicalHandoffConfirmed: true },
    );
    expect(nonPickerTarget.ok).toBe(false);
    if (!nonPickerTarget.ok) expect(nonPickerTarget.error.code).toBe("CONFLICT");

    const stagingOpen = buildTask({
      id: "task-pb-stg",
      taskType: "putback",
      status: "in_progress",
      sourceOrigin: "outbound_cancel_staging",
      sourceBinId: "bin-pack-1",
      skuId: "sku-1",
      quantity: 2,
      assignedToUserId: "picker-1",
      pickedUpAt: null,
    });
    const pickupMock = makeTasksPorts(stagingOpen, { role: "picker" });
    const picked = await pickupPutbackTaskUseCase(
      pickupMock.ports,
      "picker-1",
      "wh-1",
      "task-pb-stg",
    );
    expect(picked.ok).toBe(true);

    const wrongTypePutaway = buildTask({
      id: "task-putaway-1",
      taskType: "putaway",
      status: "in_progress",
      sourceOrigin: "inbound_receipt",
      assignedToUserId: "picker-1",
    });
    const wrongTypeMock = makeTasksPorts(wrongTypePutaway, { role: "picker" });
    const abortWrongType = await abortPutbackTaskUseCase(
      wrongTypeMock.ports,
      "picker-1",
      "wh-1",
      "task-putaway-1",
    );
    expect(abortWrongType.ok).toBe(false);
    if (!abortWrongType.ok) expect(abortWrongType.error.code).toBe("CONFLICT");
  });
});
