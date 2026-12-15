import { describe, expect, it } from "vitest";
import type { OperationalRole } from "@/modules/warehouses";
import { createAppError, err, ok } from "@/shared/errors";
import { TOPOLOGY_ERROR_REASONS, type ZoneType } from "../domain";
import { createBinsUseCases } from "./bins-use-cases";
import {
  type BinDto,
  createTopologyQueriesUseCases,
  type TopologyCorePorts,
  type ZoneDto,
} from "./queries";
import { createZonesUseCases } from "./zones-use-cases";

function makeMockPorts(overrides?: Partial<TopologyCorePorts>): {
  readonly ports: TopologyCorePorts;
  readonly state: {
    zones: ZoneDto[];
    bins: BinDto[];
    isSandbox: boolean;
    activeRole: OperationalRole;
    isMember: boolean;
  };
} {
  const now = new Date("2026-12-09T10:00:00.000Z");
  const state: {
    zones: ZoneDto[];
    bins: Array<{
      id: string;
      warehouseId: string;
      zoneId: string;
      aisle: string;
      rack: string;
      tier: number;
      slot: string;
      canonicalAddress: string;
      tierLevel: number;
      storageMode: "static" | "dynamic";
      pickSequence: number | null;
      maxWeightKg: number | null;
      maxLengthCm: number | null;
      maxWidthCm: number | null;
      maxHeightCm: number | null;
      isActive: boolean;
      isFrozen: boolean;
      createdAt: Date;
      updatedAt: Date;
    }>;
    isSandbox: boolean;
    activeRole: OperationalRole;
    isMember: boolean;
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
        displayName: "Receiving Dock",
        zoneType: "receiving" satisfies ZoneType,
        createdAt: now,
        updatedAt: now,
      },
    ],
    bins: [],
    isSandbox: false,
    activeRole: "system_administrator",
    isMember: true,
  };
  let idCounter = 1;

  const ports: TopologyCorePorts = {
    generateId: () => `id-${idCounter++}`,
    runInTransaction: async (work) => work({}),
    requireWarehouseMember: async (_userId, warehouseId) => {
      if (!state.isMember || warehouseId !== "wh-1") {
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
    lockWarehouseForUpdate: async (_tx, warehouseId) => {
      if (warehouseId !== "wh-1") return null;
      return { id: "wh-1", isSandbox: state.isSandbox };
    },
    zones: {
      listByWarehouse: async (warehouseId) => ({
        items: state.zones
          .filter((z) => z.warehouseId === warehouseId)
          .map((z) => ({
            ...z,
            totalBinCount: state.bins.filter((b) => b.zoneId === z.id).length,
            activeBinCount: state.bins.filter((b) => b.zoneId === z.id && b.isActive).length,
          })),
        hasNext: false,
        nextCursor: null,
      }),
      findById: async (warehouseId, zoneId) =>
        state.zones.find((z) => z.warehouseId === warehouseId && z.id === zoneId) ?? null,
      findByIdInTx: async (_tx, warehouseId, zoneId) =>
        state.zones.find((z) => z.warehouseId === warehouseId && z.id === zoneId) ?? null,
      lockZoneForUpdate: async (_tx, warehouseId, zoneId) =>
        state.zones.find((z) => z.warehouseId === warehouseId && z.id === zoneId) ?? null,
      findByCodeInTx: async (_tx, warehouseId, code) =>
        state.zones.find((z) => z.warehouseId === warehouseId && z.code === code) ?? null,
      countBinsInZoneInTx: async (_tx, warehouseId, zoneId) => {
        const matching = state.bins.filter(
          (b) => b.warehouseId === warehouseId && b.zoneId === zoneId,
        );
        return {
          totalCount: matching.length,
          activeCount: matching.filter((b) => b.isActive).length,
        };
      },
      insertZone: async (_tx, input) => {
        const created = { ...input, createdAt: now, updatedAt: now };
        state.zones.push(created);
        return created;
      },
      updateZone: async (_tx, warehouseId, zoneId, input) => {
        const target = state.zones.find((z) => z.warehouseId === warehouseId && z.id === zoneId);
        if (!target) return null;
        Object.assign(target, input, { updatedAt: now });
        return target;
      },
      deleteZone: async (_tx, warehouseId, zoneId) => {
        const index = state.zones.findIndex(
          (z) => z.warehouseId === warehouseId && z.id === zoneId,
        );
        if (index === -1) return false;
        state.zones.splice(index, 1);
        return true;
      },
    },
    bins: {
      listDirectory: async (warehouseId) => ({
        items: state.bins
          .filter((b) => b.warehouseId === warehouseId)
          .map((b) => {
            const zone = state.zones.find((z) => z.id === b.zoneId);
            if (!zone) {
              throw new Error(`Missing zone ${b.zoneId}`);
            }
            return {
              ...b,
              zoneCode: zone.code,
              zoneDisplayName: zone.displayName,
              zoneType: zone.zoneType,
              currentFreezeReasonCode: null,
            };
          }),
        hasNext: false,
        nextCursor: null,
      }),
      findSummaryById: async (warehouseId, binId) => {
        const b = state.bins.find((item) => item.warehouseId === warehouseId && item.id === binId);
        if (!b) return null;
        const zone = state.zones.find((z) => z.id === b.zoneId);
        if (!zone) return null;
        return {
          ...b,
          zoneCode: zone.code,
          zoneDisplayName: zone.displayName,
          zoneType: zone.zoneType,
          currentFreezeReasonCode: null,
        };
      },
      lockBinForUpdate: async (_tx, warehouseId, binId) =>
        state.bins.find((b) => b.warehouseId === warehouseId && b.id === binId) ?? null,
      findByCanonicalAddressInTx: async (_tx, warehouseId, address) =>
        state.bins.find((b) => b.warehouseId === warehouseId && b.canonicalAddress === address) ??
        null,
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
      insertBin: async (_tx, input) => {
        const created = {
          ...input,
          isActive: true,
          isFrozen: false,
          createdAt: now,
          updatedAt: now,
        };
        state.bins.push(created);
        return created;
      },
      updateMutableAttributes: async (_tx, warehouseId, binId, input) => {
        const target = state.bins.find((b) => b.warehouseId === warehouseId && b.id === binId);
        if (!target) return null;
        Object.assign(target, input, { updatedAt: now });
        return target;
      },
    },
    freezeEvents: {
      listByBin: async () => [],
    },
    ...overrides,
  };

  return { ports, state };
}

describe("T6: Zone CRUD, individual Bin CRUD, and read-only topology queries", () => {
  it("creates, edits empty/populated Zones, blocks populated immutable edits and deletes (AC-01, AC-01b, AC-02)", async () => {
    const { ports, state } = makeMockPorts();
    const zonesUc = createZonesUseCases(ports);

    const created = await zonesUc.createZone("u-1", "wh-1", {
      code: " pck ",
      displayName: "Packing Area",
      zoneType: "packing",
    });
    expect(created.ok).toBe(true);
    if (!created.ok) throw new Error("Expected zone create");
    expect(created.value.code).toBe("PCK");

    const dup = await zonesUc.createZone("u-1", "wh-1", {
      code: "pck",
      displayName: "Duplicate",
      zoneType: "packing",
    });
    expect(dup).toMatchObject({
      ok: false,
      error: { code: "CONFLICT", details: { reason: TOPOLOGY_ERROR_REASONS.ZONE_CODE_DUPLICATE } },
    });

    // Empty Zone allows code & type change
    const updatedEmpty = await zonesUc.updateZone("u-1", "wh-1", created.value.id, {
      code: "EXP",
      displayName: "Expedition Area",
      zoneType: "expedition",
    });
    expect(updatedEmpty).toMatchObject({
      ok: true,
      value: { code: "EXP", zoneType: "expedition" },
    });

    // Populate Zone with an inactive Bin
    state.bins.push({
      id: "bin-1",
      warehouseId: "wh-1",
      zoneId: created.value.id,
      aisle: "01",
      rack: "01",
      tier: 1,
      slot: "A",
      canonicalAddress: "EXP-01-01-1-A",
      tierLevel: 1,
      storageMode: "dynamic",
      pickSequence: null,
      maxWeightKg: null,
      maxLengthCm: null,
      maxWidthCm: null,
      maxHeightCm: null,
      isActive: false,
      isFrozen: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    // Populated Zone allows displayName change if code/zoneType unchanged
    const updatedDisplayOnly = await zonesUc.updateZone("u-1", "wh-1", created.value.id, {
      code: "EXP",
      displayName: "Expedition Dock 1",
      zoneType: "expedition",
    });
    expect(updatedDisplayOnly).toMatchObject({
      ok: true,
      value: { displayName: "Expedition Dock 1" },
    });

    // Populated Zone blocks code/zoneType change and deletion
    const immutableErr = await zonesUc.updateZone("u-1", "wh-1", created.value.id, {
      code: "EXP2",
      displayName: "Expedition Dock 1",
      zoneType: "expedition",
    });
    expect(immutableErr).toMatchObject({
      ok: false,
      error: {
        code: "CONFLICT",
        details: { reason: TOPOLOGY_ERROR_REASONS.ZONE_POPULATED_IMMUTABLE },
      },
    });

    const delBlocked = await zonesUc.deleteZone("u-1", "wh-1", created.value.id);
    expect(delBlocked).toMatchObject({
      ok: false,
      error: {
        code: "CONFLICT",
        details: { reason: TOPOLOGY_ERROR_REASONS.ZONE_POPULATED_DELETE_BLOCKED },
      },
    });

    // Delete works once empty
    state.bins.length = 0;
    const delOk = await zonesUc.deleteZone("u-1", "wh-1", created.value.id);
    expect(delOk).toEqual({ ok: true, value: { deletedZoneId: created.value.id } });
  });

  it("creates and updates individual 5-level Bins with quota, freeze, and inactive guards (AC-03, AC-04, AC-08)", async () => {
    const { ports, state } = makeMockPorts();
    const binsUc = createBinsUseCases(ports);

    const stgBin = await binsUc.createBin("u-1", "wh-1", {
      zoneId: "z-stg",
      aisle: "1",
      rack: "2",
      tier: 3,
      slot: "a",
      storageMode: "dynamic",
      pickSequence: null,
      maxWeightKg: 500,
      maxLengthCm: 120,
      maxWidthCm: null,
      maxHeightCm: null,
    });
    expect(stgBin.ok).toBe(true);
    if (!stgBin.ok) throw new Error("Expected stgBin create");
    expect(stgBin.value.canonicalAddress).toBe("STG-01-02-3-A");
    expect(stgBin.value.tierLevel).toBe(3);
    expect(stgBin.value.pickSequence).toBe(10);

    // Non-storage omits auto pickSequence when null
    const rcvBin = await binsUc.createBin("u-1", "wh-1", {
      zoneId: "z-rcv",
      aisle: "1",
      rack: "1",
      tier: 1,
      slot: "1",
      storageMode: "static",
      pickSequence: null,
      maxWeightKg: null,
      maxLengthCm: null,
      maxWidthCm: null,
      maxHeightCm: null,
    });
    expect(rcvBin).toMatchObject({
      ok: true,
      value: { canonicalAddress: "RCV-01-01-1-1", pickSequence: null },
    });

    // Duplicate canonical address blocked
    const dupBin = await binsUc.createBin("u-1", "wh-1", {
      zoneId: "z-stg",
      aisle: "01",
      rack: "02",
      tier: 3,
      slot: "A",
      storageMode: "static",
      pickSequence: null,
      maxWeightKg: null,
      maxLengthCm: null,
      maxWidthCm: null,
      maxHeightCm: null,
    });
    expect(dupBin).toMatchObject({
      ok: false,
      error: {
        code: "CONFLICT",
        details: { reason: TOPOLOGY_ERROR_REASONS.BIN_ADDRESS_DUPLICATE },
      },
    });

    const firstBin = state.bins[0];
    if (!firstBin) throw new Error("Missing first bin");

    // Frozen Bin blocks update
    state.bins[0] = { ...firstBin, isFrozen: true };
    const frozenEdit = await binsUc.updateBin("u-1", "wh-1", stgBin.value.id, {
      storageMode: "static",
      pickSequence: 25,
      maxWeightKg: 400,
      maxLengthCm: 120,
      maxWidthCm: 80,
      maxHeightCm: 150,
    });
    expect(frozenEdit).toMatchObject({
      ok: false,
      error: {
        code: "LOCATION_FROZEN",
        details: { reason: TOPOLOGY_ERROR_REASONS.BIN_FROZEN_BLOCKED },
      },
    });

    // Inactive Bin blocks update
    state.bins[0] = { ...firstBin, isFrozen: false, isActive: false };
    const inactiveEdit = await binsUc.updateBin("u-1", "wh-1", stgBin.value.id, {
      storageMode: "static",
      pickSequence: 25,
      maxWeightKg: 400,
      maxLengthCm: 120,
      maxWidthCm: 80,
      maxHeightCm: 150,
    });
    expect(inactiveEdit).toMatchObject({
      ok: false,
      error: {
        code: "CONFLICT",
        details: { reason: TOPOLOGY_ERROR_REASONS.BIN_INACTIVE_EDIT_BLOCKED },
      },
    });

    // Active unfrozen update succeeds preserving canonicalAddress
    state.bins[0] = { ...firstBin, isFrozen: false, isActive: true };
    const okEdit = await binsUc.updateBin("u-1", "wh-1", stgBin.value.id, {
      storageMode: "static",
      pickSequence: 25,
      maxWeightKg: 450.5,
      maxLengthCm: 120,
      maxWidthCm: 80,
      maxHeightCm: 150,
    });
    expect(okEdit).toMatchObject({
      ok: true,
      value: {
        canonicalAddress: "STG-01-02-3-A",
        storageMode: "static",
        pickSequence: 25,
        maxWeightKg: 450.5,
      },
    });
  });

  it("acquires lockWarehouseForUpdate before lockBinForUpdate in updateBin (AC-02, AC-12)", async () => {
    const { ports } = makeMockPorts();
    const binsUc = createBinsUseCases(ports);

    const created = await binsUc.createBin("u-1", "wh-1", {
      zoneId: "z-stg",
      aisle: "2",
      rack: "1",
      tier: 1,
      slot: "A",
      storageMode: "static",
      pickSequence: 10,
      maxWeightKg: 100,
      maxLengthCm: null,
      maxWidthCm: null,
      maxHeightCm: null,
    });
    expect(created.ok).toBe(true);
    if (!created.ok) throw new Error("Expected bin create");

    const lockOrder: string[] = [];
    const originalWarehouseLock = ports.lockWarehouseForUpdate;
    const originalBinLock = ports.bins.lockBinForUpdate;
    const instrumentedPorts = {
      ...ports,
      lockWarehouseForUpdate: async (tx: unknown, warehouseId: string) => {
        lockOrder.push("lockWarehouseForUpdate");
        return originalWarehouseLock(tx, warehouseId);
      },
      bins: {
        ...ports.bins,
        lockBinForUpdate: async (tx: unknown, warehouseId: string, binId: string) => {
          lockOrder.push("lockBinForUpdate");
          return originalBinLock(tx, warehouseId, binId);
        },
      },
    };

    const instrumentedBinsUc = createBinsUseCases(instrumentedPorts);
    const updated = await instrumentedBinsUc.updateBin("u-1", "wh-1", created.value.id, {
      storageMode: "dynamic",
      pickSequence: 10,
      maxWeightKg: 100,
      maxLengthCm: null,
      maxWidthCm: null,
      maxHeightCm: null,
    });
    expect(updated.ok).toBe(true);
    expect(lockOrder).toEqual(["lockWarehouseForUpdate", "lockBinForUpdate"]);
  });

  it("enforces role checks, 9-role read queries, and hide-existence 404 for non-members (AC-12, AC-13, AC-14)", async () => {
    const { ports, state } = makeMockPorts();
    const zonesUc = createZonesUseCases(ports);
    const queriesUc = createTopologyQueriesUseCases(ports);

    state.activeRole = "picker";
    const forbiddenCreate = await zonesUc.createZone("u-1", "wh-1", {
      code: "Z9",
      displayName: "Unauthorized",
      zoneType: "storage",
    });
    expect(forbiddenCreate).toMatchObject({
      ok: false,
      error: {
        code: "FORBIDDEN",
        details: { reason: TOPOLOGY_ERROR_REASONS.SYSTEM_ADMIN_REQUIRED },
      },
    });

    const pickerList = await queriesUc.listBins("u-1", "wh-1", { limit: 20 });
    expect(pickerList).toMatchObject({
      ok: true,
      value: {
        capabilities: { canConfigureTopology: false, canManageSoftFreeze: false },
        quotaSummary: { activeBinCap: 100, isSandbox: false },
      },
    });

    state.isMember = false;
    const nonMemberList = await queriesUc.listZones("u-outsider", "wh-1", { limit: 20 });
    expect(nonMemberList).toMatchObject({
      ok: false,
      error: { code: "NOT_FOUND", details: { reason: TOPOLOGY_ERROR_REASONS.RESOURCE_NOT_FOUND } },
    });
  });
});
