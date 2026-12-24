import { describe, expect, it } from "vitest";
import { createAppError, err, ok } from "@/shared/errors";
import {
  AUTOMATIC_FREEZE_REASON_CODE,
  type BinOccupancySnapshot,
  TOPOLOGY_ERROR_REASONS,
  type ZoneType,
} from "../domain";
import { createBinLifecycleUseCases } from "./bin-lifecycle-use-cases";
import { createBulkGenerateUseCase } from "./bulk-generate-use-case";
import {
  type BinOccupancyPort,
  type InventoryFreezeRedirectPort,
  noopBinOccupancyProvider,
  type TopologyExtendedPorts,
} from "./ports";
import type { BinDto, BinFreezeEventDto, ZoneDto } from "./queries";
import { createSoftFreezeUseCases } from "./soft-freeze-use-cases";

function makeExtendedMockPorts(params?: {
  readonly occupancyProvider?: BinOccupancyPort;
  readonly inventoryFreezeRedirectProvider?: InventoryFreezeRedirectPort;
  readonly isSandbox?: boolean;
}) {
  const now = new Date("2026-12-09T11:00:00.000Z");
  const state: {
    zones: ZoneDto[];
    bins: BinDto[];
    freezeEvents: BinFreezeEventDto[];
    freezeHolds: import("../domain").BinFreezeHoldDto[];
    rateLimitAttempts: number;
    isSandbox: boolean;
    activeRole: "system_administrator" | "warehouse_manager" | "picker";
  } = {
    zones: [
      {
        id: "z-stg",
        warehouseId: "wh-1",
        code: "STG",
        displayName: "Main Storage",
        zoneType: "storage" satisfies ZoneType,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: "z-rcv",
        warehouseId: "wh-1",
        code: "RCV",
        displayName: "Receiving",
        zoneType: "receiving" satisfies ZoneType,
        createdAt: now,
        updatedAt: now,
      },
    ],
    bins: [],
    freezeEvents: [],
    freezeHolds: [],
    rateLimitAttempts: 0,
    isSandbox: params?.isSandbox ?? false,
    activeRole: "system_administrator",
  };
  let idCounter = 1;

  const ports: TopologyExtendedPorts = {
    generateId: () => `id-${idCounter++}`,
    runInTransaction: async (work) => work({}),
    inventoryFreezeRedirectProvider: params?.inventoryFreezeRedirectProvider,
    requireWarehouseMember: async (_userId, warehouseId) => {
      if (warehouseId !== "wh-1") {
        return err(
          createAppError("NOT_FOUND", "Not found", {
            reason: TOPOLOGY_ERROR_REASONS.RESOURCE_NOT_FOUND,
          }),
        );
      }
      return ok({
        warehouseId,
        activeRole: state.activeRole,
        isSandbox: state.isSandbox,
      });
    },
    lockWarehouseForUpdate: async (_tx, warehouseId) =>
      warehouseId === "wh-1" ? { id: "wh-1", isSandbox: state.isSandbox } : null,
    occupancyProvider: params?.occupancyProvider ?? noopBinOccupancyProvider,
    bulkRateLimit: {
      consumeBulkAttempt: async () => {
        if (state.rateLimitAttempts >= 10) {
          return { allowed: false, retryAfterSeconds: 42, remainingAttempts: 0 };
        }
        state.rateLimitAttempts += 1;
        return {
          allowed: true,
          retryAfterSeconds: 0,
          remainingAttempts: 10 - state.rateLimitAttempts,
        };
      },
    },
    zones: {
      listByWarehouse: async () => ({ items: [], hasNext: false, nextCursor: null }),
      findById: async (warehouseId, zoneId) =>
        state.zones.find((z) => z.warehouseId === warehouseId && z.id === zoneId) ?? null,
      findByIdInTx: async (_tx, warehouseId, zoneId) =>
        state.zones.find((z) => z.warehouseId === warehouseId && z.id === zoneId) ?? null,
      lockZoneForUpdate: async (_tx, warehouseId, zoneId) =>
        state.zones.find((z) => z.warehouseId === warehouseId && z.id === zoneId) ?? null,
      findByCodeInTx: async (_tx, warehouseId, code) =>
        state.zones.find((z) => z.warehouseId === warehouseId && z.code === code) ?? null,
      countBinsInZoneInTx: async (_tx, warehouseId, zoneId) => {
        const list = state.bins.filter((b) => b.warehouseId === warehouseId && b.zoneId === zoneId);
        return { totalCount: list.length, activeCount: list.filter((b) => b.isActive).length };
      },
      insertZone: async (_tx, input) => ({ ...input, createdAt: now, updatedAt: now }),
      updateZone: async () => null,
      deleteZone: async () => false,
    },
    bins: {
      listDirectory: async () => ({ items: [], hasNext: false, nextCursor: null }),
      findSummaryById: async () => null,
      lockBinForUpdate: async (_tx, warehouseId, binId) =>
        state.bins.find((b) => b.warehouseId === warehouseId && b.id === binId) ?? null,
      findByCanonicalAddressInTx: async (_tx, warehouseId, address) =>
        state.bins.find((b) => b.warehouseId === warehouseId && b.canonicalAddress === address) ??
        null,
      findConflictingAddressesInTx: async (_tx, warehouseId, addresses) =>
        state.bins
          .filter((b) => b.warehouseId === warehouseId && addresses.includes(b.canonicalAddress))
          .map((b) => b.canonicalAddress),
      countActiveBinsInTx: async (_tx, warehouseId) =>
        state.bins.filter((b) => b.warehouseId === warehouseId && b.isActive).length,
      countActiveBinsReadOnly: async (warehouseId) =>
        state.bins.filter((b) => b.warehouseId === warehouseId && b.isActive).length,
      getMaxPickSequenceInTx: async (_tx, warehouseId) => {
        const seqs = state.bins
          .filter((b) => b.warehouseId === warehouseId && b.pickSequence !== null)
          .map((b) => b.pickSequence as number);
        return seqs.length === 0 ? null : Math.max(...seqs);
      },
      countActiveUnfrozenInZoneTypeInTx: async (_tx, warehouseId, zoneType) => {
        const matchingZoneIds = new Set(
          state.zones
            .filter((z) => z.warehouseId === warehouseId && z.zoneType === zoneType)
            .map((z) => z.id),
        );
        return state.bins.filter(
          (b) =>
            b.warehouseId === warehouseId &&
            matchingZoneIds.has(b.zoneId) &&
            b.isActive &&
            !b.isFrozen,
        ).length;
      },
      insertBin: async (_tx, input) => {
        const created: BinDto = {
          ...input,
          isActive: true,
          isFrozen: false,
          createdAt: now,
          updatedAt: now,
        };
        state.bins.push(created);
        return created;
      },
      insertBinsBatch: async (_tx, inputs) => {
        const created = inputs.map((item) => ({
          ...item,
          isActive: true,
          isFrozen: false,
          createdAt: now,
          updatedAt: now,
        }));
        state.bins.push(...created);
        return created;
      },
      updateMutableAttributes: async () => null,
      updateActiveState: async (_tx, warehouseId, binId, isActive) => {
        const index = state.bins.findIndex((b) => b.warehouseId === warehouseId && b.id === binId);
        if (index === -1) return null;
        const current = state.bins[index];
        if (!current) return null;
        const next = { ...current, isActive, updatedAt: now };
        state.bins[index] = next;
        return next;
      },
      updateFrozenState: async (_tx, warehouseId, binId, isFrozen) => {
        const index = state.bins.findIndex((b) => b.warehouseId === warehouseId && b.id === binId);
        if (index === -1) return null;
        const current = state.bins[index];
        if (!current) return null;
        const next = { ...current, isFrozen, updatedAt: now };
        state.bins[index] = next;
        return next;
      },
      deleteBin: async (_tx, warehouseId, binId) => {
        const index = state.bins.findIndex((b) => b.warehouseId === warehouseId && b.id === binId);
        if (index === -1) return false;
        state.bins.splice(index, 1);
        return true;
      },
    },
    freezeEvents: {
      listByBin: async (_warehouseId, binId) => state.freezeEvents.filter((e) => e.binId === binId),
      hasFreezeHistory: async (_tx, warehouseId, binId) =>
        state.freezeEvents.some((e) => e.warehouseId === warehouseId && e.binId === binId),
      insertEvent: async (_tx, input) => {
        const event: BinFreezeEventDto = {
          ...input,
          actorDisplayName: "Supervisor User",
          createdAt: now,
        };
        state.freezeEvents.unshift(event);
        return event;
      },
    },
    freezeHolds: {
      listByBin: async (warehouseId, binId) =>
        state.freezeHolds.filter((h) => h.warehouseId === warehouseId && h.binId === binId),
      findActiveByBinInTx: async (_tx, warehouseId, binId) =>
        state.freezeHolds.filter(
          (h) => h.warehouseId === warehouseId && h.binId === binId && h.isActive,
        ),
      findByIdInTx: async (_tx, warehouseId, binId, holdId) =>
        state.freezeHolds.find(
          (h) => h.warehouseId === warehouseId && h.binId === binId && h.id === holdId,
        ) ?? null,
      insertHoldInTx: async (_tx, input) => {
        const hold: import("../domain").BinFreezeHoldDto = {
          ...input,
          isActive: true,
          placedAt: now,
          releasedByUserId: null,
          releasedAt: null,
          releaseReasonCode: null,
          releaseNote: null,
          createdAt: now,
          updatedAt: now,
        };
        state.freezeHolds.push(hold);
        return hold;
      },
      releaseHoldInTx: async (_tx, input) => {
        const target = state.freezeHolds.find(
          (h) =>
            h.warehouseId === input.warehouseId &&
            h.binId === input.binId &&
            h.id === input.holdId &&
            h.isActive,
        );
        if (!target) return null;
        const updated: import("../domain").BinFreezeHoldDto = {
          ...target,
          isActive: false,
          releasedByUserId: input.releasedByUserId,
          releasedAt: now,
          releaseReasonCode: input.releaseReasonCode,
          releaseNote: input.releaseNote,
          updatedAt: now,
        };
        state.freezeHolds = state.freezeHolds.map((h) => (h.id === target.id ? updated : h));
        return updated;
      },
      releaseByOriginsInTx: async (_tx, input) => {
        const released: import("../domain").BinFreezeHoldDto[] = [];
        state.freezeHolds = state.freezeHolds.map((h) => {
          if (
            h.warehouseId === input.warehouseId &&
            h.binId === input.binId &&
            h.isActive &&
            input.origins.includes(h.holdOrigin)
          ) {
            const next: import("../domain").BinFreezeHoldDto = {
              ...h,
              isActive: false,
              releasedByUserId: input.releasedByUserId,
              releasedAt: now,
              releaseReasonCode: input.releaseReasonCode,
              releaseNote: input.releaseNote,
              updatedAt: now,
            };
            released.push(next);
            return next;
          }
          return h;
        });
        return released;
      },
    },
  };

  return { ports, state };
}

function buildTestBinOccupancyProvider(snapshot: Partial<BinOccupancySnapshot>): BinOccupancyPort {
  return {
    async inspectBinOccupancy() {
      return {
        hasCurrentStock: snapshot.hasCurrentStock ?? false,
        hasOpenTasks: snapshot.hasOpenTasks ?? false,
        hasHistoricalMovementsOrTasks: snapshot.hasHistoricalMovementsOrTasks ?? false,
      };
    },
  };
}

describe("T7: Bulk Bin Generator, Bin lifecycle + BinOccupancyPort, and Soft Freeze", () => {
  it("runs atomic snake-route Bulk Bin Generator and enforces collision, quota, and 429 rate limits (AC-05, AC-06, AC-06b)", async () => {
    const { ports, state } = makeExtendedMockPorts();
    const bulkUc = createBulkGenerateUseCase(ports);

    const created = await bulkUc.bulkGenerateBins("u-1", "wh-1", {
      zoneId: "z-stg",
      aisleFrom: 1,
      aisleTo: 2,
      rackFrom: 1,
      rackTo: 2,
      tierFrom: 1,
      tierTo: 1,
      slotType: "alpha",
      slotFrom: "A",
      slotTo: "B",
      storageMode: "dynamic",
      maxWeightKg: 500,
      maxLengthCm: null,
      maxWidthCm: null,
      maxHeightCm: null,
    });

    expect(created).toMatchObject({
      ok: true,
      value: {
        createdCount: 8,
        firstCanonicalAddress: "STG-01-01-1-A",
        lastCanonicalAddress: "STG-02-01-1-B",
        firstPickSequence: 10,
        lastPickSequence: 80,
      },
    });
    expect(state.bins).toHaveLength(8);

    // Collision atomically rejects entire batch without creating partial Bins
    const collision = await bulkUc.bulkGenerateBins("u-1", "wh-1", {
      zoneId: "z-stg",
      aisleFrom: 2,
      aisleTo: 2,
      rackFrom: 1,
      rackTo: 2,
      tierFrom: 1,
      tierTo: 1,
      slotType: "alpha",
      slotFrom: "B",
      slotTo: "C",
      storageMode: "dynamic",
      maxWeightKg: null,
      maxLengthCm: null,
      maxWidthCm: null,
      maxHeightCm: null,
    });
    expect(collision).toMatchObject({
      ok: false,
      error: {
        code: "CONFLICT",
        details: { reason: TOPOLOGY_ERROR_REASONS.BIN_ADDRESS_DUPLICATE },
      },
    });
    expect(state.bins).toHaveLength(8);

    // Exhaust 10 attempts -> 11th returns 429 RATE_LIMITED with retryAfterSeconds
    state.rateLimitAttempts = 10;
    const rateLimited = await bulkUc.bulkGenerateBins("u-1", "wh-1", {
      zoneId: "z-stg",
      aisleFrom: 5,
      aisleTo: 5,
      rackFrom: 1,
      rackTo: 1,
      tierFrom: 1,
      tierTo: 1,
      slotType: "numeric",
      slotFrom: "1",
      slotTo: "1",
      storageMode: "dynamic",
      maxWeightKg: null,
      maxLengthCm: null,
      maxWidthCm: null,
      maxHeightCm: null,
    });
    expect(rateLimited).toMatchObject({
      ok: false,
      error: {
        code: "RATE_LIMITED",
        details: {
          reason: TOPOLOGY_ERROR_REASONS.BULK_RATE_LIMIT_EXCEEDED,
          retry_after_seconds: 42,
        },
      },
    });
  });

  it("enforces BinOccupancyPort doubles, live freeze-history delete block, readiness warning, and 200 Sandbox cap (AC-07, AC-08, AC-09)", async () => {
    expect(await noopBinOccupancyProvider.inspectBinOccupancy({}, "wh-1", "b-1")).toEqual({
      hasCurrentStock: false,
      hasOpenTasks: false,
      hasHistoricalMovementsOrTasks: false,
    });

    const occupied = makeExtendedMockPorts({
      occupancyProvider: buildTestBinOccupancyProvider({ hasCurrentStock: true }),
    });
    const occBin = await occupied.ports.bins.insertBin(
      {},
      {
        id: "b-occ",
        warehouseId: "wh-1",
        zoneId: "z-stg",
        aisle: "01",
        rack: "01",
        tier: 1,
        slot: "A",
        canonicalAddress: "STG-01-01-1-A",
        tierLevel: 1,
        storageMode: "dynamic",
        pickSequence: 10,
        maxWeightKg: null,
        maxLengthCm: null,
        maxWidthCm: null,
        maxHeightCm: null,
      },
    );
    const occLifecycle = createBinLifecycleUseCases(occupied.ports);
    expect(await occLifecycle.deactivateBin("u-1", "wh-1", occBin.id)).toMatchObject({
      ok: false,
      error: {
        code: "CONFLICT",
        details: { reason: TOPOLOGY_ERROR_REASONS.BIN_HAS_ACTIVE_STOCK },
      },
    });

    const openTasks = makeExtendedMockPorts({
      occupancyProvider: buildTestBinOccupancyProvider({ hasOpenTasks: true }),
    });
    const taskBin = await openTasks.ports.bins.insertBin(
      {},
      {
        id: "b-task",
        warehouseId: "wh-1",
        zoneId: "z-stg",
        aisle: "01",
        rack: "01",
        tier: 1,
        slot: "A",
        canonicalAddress: "STG-01-01-1-A",
        tierLevel: 1,
        storageMode: "dynamic",
        pickSequence: 10,
        maxWeightKg: null,
        maxLengthCm: null,
        maxWidthCm: null,
        maxHeightCm: null,
      },
    );
    const taskLifecycle = createBinLifecycleUseCases(openTasks.ports);
    expect(await taskLifecycle.deactivateBin("u-1", "wh-1", taskBin.id)).toMatchObject({
      ok: false,
      error: {
        code: "CONFLICT",
        details: { reason: TOPOLOGY_ERROR_REASONS.BIN_HAS_OPEN_TASKS },
      },
    });

    // Clean bin deactivate -> readiness warning (0 active unfrozen storage bins remain), then reactivate, then hard delete
    const clean = makeExtendedMockPorts();
    const cleanBin = await clean.ports.bins.insertBin(
      {},
      {
        id: "b-clean",
        warehouseId: "wh-1",
        zoneId: "z-stg",
        aisle: "01",
        rack: "01",
        tier: 1,
        slot: "A",
        canonicalAddress: "STG-01-01-1-A",
        tierLevel: 1,
        storageMode: "dynamic",
        pickSequence: 10,
        maxWeightKg: null,
        maxLengthCm: null,
        maxWidthCm: null,
        maxHeightCm: null,
      },
    );
    const lifecycle = createBinLifecycleUseCases(clean.ports);
    const deactivated = await lifecycle.deactivateBin("u-1", "wh-1", cleanBin.id);
    expect(deactivated).toMatchObject({
      ok: true,
      value: {
        bin: { isActive: false },
        zoneTypeReadinessWarning: true,
        remainingActiveUnfrozenInZoneType: 0,
      },
    });

    const reactivated = await lifecycle.reactivateBin("u-1", "wh-1", cleanBin.id);
    expect(reactivated).toMatchObject({
      ok: true,
      value: { bin: { isActive: true }, quotaSummary: { activeBinCount: 1 } },
    });

    // Freeze history event blocks hard delete even after unblock
    await clean.ports.freezeEvents.insertEvent(
      {},
      {
        id: "ev-1",
        warehouseId: "wh-1",
        binId: cleanBin.id,
        actorUserId: "u-1",
        action: "freeze",
        reasonCode: "other",
        note: "History test",
      },
    );
    const blockedDelete = await lifecycle.deleteBin("u-1", "wh-1", cleanBin.id);
    expect(blockedDelete).toMatchObject({
      ok: false,
      error: {
        code: "CONFLICT",
        details: { reason: TOPOLOGY_ERROR_REASONS.BIN_HAS_HISTORY_USE_DEACTIVATE },
      },
    });
  });

  it("enforces Supervisor-only manual freeze/unblock and isolated applyAutomaticShortPickFreeze (AC-10, AC-11, AC-12)", async () => {
    const { ports, state } = makeExtendedMockPorts();
    const freezeUc = createSoftFreezeUseCases(ports);

    const bin = await ports.bins.insertBin(
      {},
      {
        id: "b-1",
        warehouseId: "wh-1",
        zoneId: "z-stg",
        aisle: "01",
        rack: "01",
        tier: 1,
        slot: "A",
        canonicalAddress: "STG-01-01-1-A",
        tierLevel: 1,
        storageMode: "dynamic",
        pickSequence: 10,
        maxWeightKg: null,
        maxLengthCm: null,
        maxWidthCm: null,
        maxHeightCm: null,
      },
    );

    // System Administrator cannot manually freeze Bins (AC-12)
    state.activeRole = "system_administrator";
    const adminFreeze = await freezeUc.softFreezeBin("u-admin", "wh-1", bin.id, {
      reasonCode: "damaged_rack_safety_hazard",
      note: null,
    });
    expect(adminFreeze).toMatchObject({
      ok: false,
      error: {
        code: "FORBIDDEN",
        details: { reason: TOPOLOGY_ERROR_REASONS.SUPERVISOR_REQUIRED },
      },
    });
    expect(state.freezeEvents).toHaveLength(0);

    // Supervisor succeeds and emits readiness warning because 0 active unfrozen Storage Bins remain
    state.activeRole = "warehouse_manager";
    const manualFreeze = await freezeUc.softFreezeBin("u-sup", "wh-1", bin.id, {
      reasonCode: "damaged_rack_safety_hazard",
      note: "Bent upright",
    });
    expect(manualFreeze).toMatchObject({
      ok: true,
      value: {
        bin: { isFrozen: true },
        freezeEvent: {
          action: "freeze",
          reasonCode: "damaged_rack_safety_hazard",
        },
        zoneTypeReadinessWarning: true,
        remainingActiveUnfrozenInZoneType: 0,
      },
    });

    // Freezing already frozen Bin fails with 0 new history rows (AC-11)
    const doubleFreeze = await freezeUc.softFreezeBin("u-sup", "wh-1", bin.id, {
      reasonCode: "blocked_access_maintenance",
      note: null,
    });
    expect(doubleFreeze).toMatchObject({
      ok: false,
      error: { code: "CONFLICT", details: { reason: TOPOLOGY_ERROR_REASONS.BIN_ALREADY_FROZEN } },
    });
    expect(state.freezeEvents).toHaveLength(1);

    // Unblock succeeds
    const unblock = await freezeUc.unblockBin("u-sup", "wh-1", bin.id, {
      reasonCode: "issue_resolved_repaired",
      note: null,
    });
    expect(unblock).toMatchObject({
      ok: true,
      value: { bin: { isFrozen: false }, freezeEvent: { action: "unblock" } },
    });

    // Isolated automatic short-pick freeze inside downstream tx works without supervisor RBAC
    const autoResult = await freezeUc.applyAutomaticShortPickFreeze(
      {},
      {
        warehouseId: "wh-1",
        binId: bin.id,
        actorUserId: "u-picker",
        note: "Short pick on order #123",
      },
    );
    expect(autoResult).toMatchObject({
      ok: true,
      value: {
        bin: { isFrozen: true },
        freezeEvent: {
          action: "freeze",
          reasonCode: AUTOMATIC_FREEZE_REASON_CODE,
        },
      },
    });
  });

  it("reads zones via findByIdInTx inside active transactions (F-08)", async () => {
    const { ports } = makeExtendedMockPorts();
    const txToken = { txId: "active-tx" };
    let findByIdInTxCalls = 0;

    ports.runInTransaction = async (work) => work(txToken);
    ports.zones.findById = async () => {
      throw new Error("Non-transactional zones.findById must not be called inside a transaction.");
    };
    ports.zones.findByIdInTx = async (transaction, warehouseId, zoneId) => {
      expect(transaction).toBe(txToken);
      findByIdInTxCalls += 1;
      return warehouseId === "wh-1" && zoneId === "z-stg"
        ? {
            id: "z-stg",
            warehouseId: "wh-1",
            code: "STG",
            displayName: "Main Storage",
            zoneType: "storage",
            createdAt: new Date("2026-12-09T11:00:00.000Z"),
            updatedAt: new Date("2026-12-09T11:00:00.000Z"),
          }
        : null;
    };

    const binA = await ports.bins.insertBin(txToken, {
      id: "b-tx-1",
      warehouseId: "wh-1",
      zoneId: "z-stg",
      aisle: "01",
      rack: "01",
      tier: 1,
      slot: "A",
      canonicalAddress: "STG-01-01-1-A",
      tierLevel: 1,
      storageMode: "dynamic",
      pickSequence: 10,
      maxWeightKg: null,
      maxLengthCm: null,
      maxWidthCm: null,
      maxHeightCm: null,
    });
    const binB = await ports.bins.insertBin(txToken, {
      id: "b-tx-2",
      warehouseId: "wh-1",
      zoneId: "z-stg",
      aisle: "01",
      rack: "01",
      tier: 1,
      slot: "B",
      canonicalAddress: "STG-01-01-1-B",
      tierLevel: 1,
      storageMode: "dynamic",
      pickSequence: 20,
      maxWeightKg: null,
      maxLengthCm: null,
      maxWidthCm: null,
      maxHeightCm: null,
    });

    const lifecycle = createBinLifecycleUseCases(ports);
    const freezeUc = createSoftFreezeUseCases(ports);

    expect(await lifecycle.deactivateBin("u-admin", "wh-1", binA.id)).toMatchObject({ ok: true });
    expect(await lifecycle.deleteBin("u-admin", "wh-1", binA.id)).toMatchObject({ ok: true });

    // Switch role to supervisor for manual softFreezeBin, then run automatic short-pick freeze.
    const supervisorPorts = makeExtendedMockPorts();
    supervisorPorts.state.activeRole = "warehouse_manager";
    supervisorPorts.ports.runInTransaction = async (work) => work(txToken);
    supervisorPorts.ports.zones.findById = ports.zones.findById;
    supervisorPorts.ports.zones.findByIdInTx = ports.zones.findByIdInTx;
    await supervisorPorts.ports.bins.insertBin(txToken, binB);

    const supFreezeUc = createSoftFreezeUseCases(supervisorPorts.ports);
    expect(
      await supFreezeUc.softFreezeBin("u-sup", "wh-1", binB.id, {
        reasonCode: "damaged_rack_safety_hazard",
        note: null,
      }),
    ).toMatchObject({ ok: true });

    expect(
      await freezeUc.applyAutomaticShortPickFreeze(txToken, {
        warehouseId: "wh-1",
        binId: binB.id,
        actorUserId: "u-picker",
        note: "Uncommitted zone tx",
      }),
    ).toMatchObject({ ok: true });

    expect(findByIdInTxCalls).toBe(4);
  });

  it("enforces the 200-active-Bin Sandbox ceiling independently of Custom 100-Bin cap (F-07 / AC-09)", async () => {
    const { ports, state } = makeExtendedMockPorts({ isSandbox: true });
    const bulkUc = createBulkGenerateUseCase(ports);
    const lifecycle = createBinLifecycleUseCases(ports);

    // 1st batch of 100 Bins in Sandbox succeeds (100 / 200)
    const batch1 = await bulkUc.bulkGenerateBins("u-1", "wh-1", {
      zoneId: "z-stg",
      aisleFrom: 1,
      aisleTo: 10,
      rackFrom: 1,
      rackTo: 10,
      tierFrom: 1,
      tierTo: 1,
      slotType: "alpha",
      slotFrom: "A",
      slotTo: "A",
      storageMode: "dynamic",
      maxWeightKg: null,
      maxLengthCm: null,
      maxWidthCm: null,
      maxHeightCm: null,
    });
    expect(batch1).toMatchObject({
      ok: true,
      value: {
        createdCount: 100,
        quotaSummary: {
          activeBinCount: 100,
          activeBinCap: 200,
          remainingActiveBins: 100,
          isSandbox: true,
        },
      },
    });

    // 2nd batch of 100 Bins in Sandbox succeeds past Custom's 100-bin limit (200 / 200)
    const batch2 = await bulkUc.bulkGenerateBins("u-1", "wh-1", {
      zoneId: "z-stg",
      aisleFrom: 11,
      aisleTo: 20,
      rackFrom: 1,
      rackTo: 10,
      tierFrom: 1,
      tierTo: 1,
      slotType: "alpha",
      slotFrom: "A",
      slotTo: "A",
      storageMode: "dynamic",
      maxWeightKg: null,
      maxLengthCm: null,
      maxWidthCm: null,
      maxHeightCm: null,
    });
    expect(batch2).toMatchObject({
      ok: true,
      value: {
        createdCount: 100,
        quotaSummary: {
          activeBinCount: 200,
          activeBinCap: 200,
          remainingActiveBins: 0,
          isSandbox: true,
        },
      },
    });

    // 201st Bin is rejected with SANDBOX_BIN_QUOTA_EXCEEDED
    const overflow = await bulkUc.bulkGenerateBins("u-1", "wh-1", {
      zoneId: "z-stg",
      aisleFrom: 21,
      aisleTo: 21,
      rackFrom: 1,
      rackTo: 1,
      tierFrom: 1,
      tierTo: 1,
      slotType: "alpha",
      slotFrom: "A",
      slotTo: "A",
      storageMode: "dynamic",
      maxWeightKg: null,
      maxLengthCm: null,
      maxWidthCm: null,
      maxHeightCm: null,
    });
    expect(overflow).toMatchObject({
      ok: false,
      error: {
        code: "QUOTA_EXCEEDED",
        details: {
          reason: TOPOLOGY_ERROR_REASONS.SANDBOX_BIN_QUOTA_EXCEEDED,
          active_bin_cap: 200,
          remaining_active_bins: 0,
        },
      },
    });

    // Deactivating 1 frees a Sandbox slot, reactivating restores 200/200, and seeding an inactive 201st cannot reactivate
    const firstBin = state.bins[0];
    if (!firstBin) throw new Error("Expected first sandbox bin");
    const extraInactive = await ports.bins.insertBin(
      {},
      {
        id: "b-sandbox-extra",
        warehouseId: "wh-1",
        zoneId: "z-stg",
        aisle: "99",
        rack: "01",
        tier: 1,
        slot: "A",
        canonicalAddress: "STG-99-01-1-A",
        tierLevel: 1,
        storageMode: "dynamic",
        pickSequence: null,
        maxWeightKg: null,
        maxLengthCm: null,
        maxWidthCm: null,
        maxHeightCm: null,
      },
    );
    await ports.bins.updateActiveState({}, "wh-1", extraInactive.id, false);
    expect(await lifecycle.reactivateBin("u-1", "wh-1", extraInactive.id)).toMatchObject({
      ok: false,
      error: {
        code: "QUOTA_EXCEEDED",
        details: { reason: TOPOLOGY_ERROR_REASONS.SANDBOX_BIN_QUOTA_EXCEEDED },
      },
    });

    expect(await lifecycle.deactivateBin("u-1", "wh-1", firstBin.id)).toMatchObject({ ok: true });
    expect(await lifecycle.reactivateBin("u-1", "wh-1", extraInactive.id)).toMatchObject({
      ok: true,
      value: { quotaSummary: { activeBinCount: 200, activeBinCap: 200 } },
    });
  });

  it("enforces updateBin occupancy/capacity locks and Soft Freeze redirect hook (AC-12a)", async () => {
    const redirectCalls: string[] = [];
    const { ports, state } = makeExtendedMockPorts({
      occupancyProvider: {
        ...buildTestBinOccupancyProvider({ hasCurrentStock: true }),
        inspectBinUpdateConstraintsInTx: async () => ({
          hasCurrentStock: true,
          hasHistoricalMovementsOrRules: true,
          currentWeightKg: 40,
          hasUnweighedStock: false,
          maxUnitLengthCm: 25,
          maxUnitWidthCm: 20,
          maxUnitHeightCm: 15,
        }),
      },
      inventoryFreezeRedirectProvider: {
        redirectExpectedOnSoftFreezeInTx: async (_tx, _wh, binId) => {
          redirectCalls.push(binId);
          return { redirectedCount: 1, unplacedCount: 0 };
        },
      },
    });

    const bin = await ports.bins.insertBin(
      {},
      {
        id: "b-upd-lock",
        warehouseId: "wh-1",
        zoneId: "z-stg",
        aisle: "01",
        rack: "02",
        tier: 1,
        slot: "A",
        canonicalAddress: "STG-01-02-1-A",
        tierLevel: 1,
        storageMode: "dynamic",
        pickSequence: 1,
        maxWeightKg: 50,
        maxLengthCm: 40,
        maxWidthCm: 40,
        maxHeightCm: 40,
      },
    );

    const binsUseCases = (await import("./bins-use-cases")).createBinsUseCases(ports);
    const modeFlip = await binsUseCases.updateBin("u-1", "wh-1", bin.id, {
      storageMode: "static",
      pickSequence: 1,
      maxWeightKg: 50,
      maxLengthCm: 40,
      maxWidthCm: 40,
      maxHeightCm: 40,
    });
    expect(modeFlip.ok).toBe(false);

    const tightenedWeight = await binsUseCases.updateBin("u-1", "wh-1", bin.id, {
      storageMode: "dynamic",
      pickSequence: 1,
      maxWeightKg: 30, // < 40 kg currentWeightKg!
      maxLengthCm: 40,
      maxWidthCm: 40,
      maxHeightCm: 40,
    });
    expect(tightenedWeight.ok).toBe(false);

    state.activeRole = "warehouse_manager";
    const lockOrder: string[] = [];
    const originalLockWarehouse = ports.lockWarehouseForUpdate;
    const originalLockBin = ports.bins.lockBinForUpdate;
    ports.lockWarehouseForUpdate = async (tx, whId) => {
      lockOrder.push(`warehouse:${whId}`);
      return originalLockWarehouse(tx, whId);
    };
    ports.bins.lockBinForUpdate = async (tx, whId, bId) => {
      lockOrder.push(`bin:${bId}`);
      return originalLockBin(tx, whId, bId);
    };

    const freezeResult = await createSoftFreezeUseCases(ports).softFreezeBin(
      "u-1",
      "wh-1",
      bin.id,
      { reasonCode: "other", note: "Redirect expected stock" },
    );
    expect(freezeResult.ok).toBe(true);
    expect(redirectCalls).toEqual([bin.id]);
    expect(lockOrder).toEqual(["warehouse:wh-1", `bin:${bin.id}`]);
  });

  it("supports origin-tagged freeze hold coexistence, duplicate manual rejection, audit blocker guard, and audit-only release (AC-09, AC-10)", async () => {
    const { ports, state } = makeExtendedMockPorts({
      occupancyProvider: {
        ...noopBinOccupancyProvider,
        inspectActiveAuditBlockersInTx: async (_tx, _wh, binId) => ({
          activeRecountTaskId: binId === "b-hold" ? "task-1" : null,
          pendingAdjustmentId: null,
        }),
      },
    });
    const bin = await ports.bins.insertBin(
      {},
      {
        id: "b-hold",
        warehouseId: "wh-1",
        zoneId: "z-stg",
        aisle: "01",
        rack: "03",
        tier: 1,
        slot: "A",
        canonicalAddress: "STG-01-03-1-A",
        tierLevel: 1,
        storageMode: "dynamic",
        pickSequence: 2,
        maxWeightKg: null,
        maxLengthCm: null,
        maxWidthCm: null,
        maxHeightCm: null,
      },
    );

    const freezeUc = createSoftFreezeUseCases(ports);
    state.activeRole = "warehouse_manager";

    const cycleHold = await freezeUc.acquireFreezeHoldInTx(
      {},
      {
        warehouseId: "wh-1",
        binId: bin.id,
        actorUserId: "u-1",
        holdOrigin: "cycle_count",
        reasonCode: "inventory_discrepancy_cycle_count",
      },
    );
    expect(cycleHold.ok).toBe(true);
    expect(state.bins.find((b) => b.id === bin.id)?.isFrozen).toBe(true);

    // Layering manual hold onto audit-frozen Bin succeeds without unfreeze window
    const manualHold = await freezeUc.layerManualFreezeHold("u-1", "wh-1", bin.id, {
      reasonCode: "damaged_rack_safety_hazard",
      note: "Bent upright",
    });
    expect(manualHold.ok).toBe(true);
    if (manualHold.ok) {
      expect(manualHold.value.remainingActiveHoldOrigins).toEqual(["cycle_count", "manual"]);
    }

    // Duplicate manual hold rejected
    const dupManual = await freezeUc.layerManualFreezeHold("u-1", "wh-1", bin.id, {
      reasonCode: "blocked_access_maintenance",
    });
    expect(dupManual).toMatchObject({
      ok: false,
      error: { code: "LOCATION_FROZEN", details: { rule: "duplicate_manual_freeze_hold" } },
    });

    // Full unblock blocked during active Blind Recount Task
    if (manualHold.ok) {
      const blockedUnblock = await freezeUc.releaseManualFreezeHold(
        "u-1",
        "wh-1",
        bin.id,
        manualHold.value.hold.id,
        { mode: "full_unblock", releaseReasonCode: "issue_resolved_repaired" },
      );
      expect(blockedUnblock).toMatchObject({
        ok: false,
        error: { code: "CONFLICT", details: { rule: "audit_blocker_active" } },
      });

      // manual_only release succeeds while cycle_count keeps Bin frozen
      const manualOnlyRelease = await freezeUc.releaseManualFreezeHold(
        "u-1",
        "wh-1",
        bin.id,
        manualHold.value.hold.id,
        { mode: "manual_only", releaseReasonCode: "issue_resolved_repaired" },
      );
      expect(manualOnlyRelease).toMatchObject({
        ok: true,
        value: { isFrozen: true, remainingActiveHoldOrigins: ["cycle_count"] },
      });
    }

    // Audit-only release clears cycle_count hold and unfreezes Bin
    const auditRelease = await freezeUc.releaseFreezeHoldsByOriginInTx(
      {},
      {
        warehouseId: "wh-1",
        binId: bin.id,
        actorUserId: "u-1",
        origins: ["cycle_count", "short_pick"],
        releaseReasonCode: "cycle_count_cancelled",
      },
    );
    expect(auditRelease).toMatchObject({
      ok: true,
      value: { isFrozen: false, manualHoldRemainedActive: false },
    });
  });
});
