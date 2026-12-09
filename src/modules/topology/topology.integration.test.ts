import "dotenv/config";
import { eq } from "drizzle-orm";
import { afterAll, afterEach, describe, expect, it } from "vitest";
import {
  createCustomWarehouse,
  deleteWarehouseInDangerZone,
  directAddWarehouseMember,
  switchActiveRole,
} from "@/modules/warehouses";
import { closeDatabase, getDatabase } from "@/shared/db/client";
import {
  binFreezeEvents,
  bins,
  topologyBulkRateLimitEvents,
  users,
  warehouseMemberships,
  warehouses,
  zones,
} from "@/shared/db/schema";
import { withTransaction } from "@/shared/db/transaction";
import { generateUuidV7 } from "@/shared/ids";
import {
  applyAutomaticShortPickFreeze,
  type BinOccupancyPort,
  bulkGenerateBins,
  createBin,
  createZone,
  deactivateBin,
  deleteBin,
  deleteZone,
  getBinDetail,
  listBins,
  noopBinOccupancyProvider,
  reactivateBin,
  setBinOccupancyProvider,
  softFreezeBin,
  TOPOLOGY_ERROR_REASONS,
  unblockBin,
  updateZone,
} from "./index";

describe("T12: topology PostgreSQL 18 concurrency, quota, occupancy, and security suite", () => {
  const createdUserIds: string[] = [];
  const createdWarehouseIds: Array<{
    readonly ownerId: string;
    readonly warehouseId: string;
    readonly name: string;
  }> = [];

  afterEach(() => {
    setBinOccupancyProvider(noopBinOccupancyProvider);
  });

  afterAll(async () => {
    const db = getDatabase();
    for (const wh of createdWarehouseIds) {
      await deleteWarehouseInDangerZone(wh.ownerId, wh.warehouseId, {
        confirmationName: wh.name,
      });
    }
    for (const userId of createdUserIds) {
      await db.delete(users).where(eq(users.id, userId));
    }
    await closeDatabase();
  });

  async function seedUser(prefix: string): Promise<string> {
    const id = generateUuidV7();
    const short = id.slice(-8);
    createdUserIds.push(id);
    await getDatabase()
      .insert(users)
      .values({
        id,
        email: `${prefix}_${short}@example.test`,
        emailVerified: false,
        username: `${prefix}_${short}`,
        displayName: `Test ${prefix}`,
      });
    return id;
  }

  function buildTestOccupancyDouble(snapshot: {
    readonly hasCurrentStock?: boolean;
    readonly hasOpenTasks?: boolean;
    readonly hasHistoricalMovementsOrTasks?: boolean;
  }): BinOccupancyPort {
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

  it("serializes concurrent bulk generation at the 100-bin Custom cap and enforces trailing 60s rate limits (AC-05, AC-06, AC-06b)", async () => {
    const adminId = await seedUser("topo_quota");
    const whRes = await createCustomWarehouse(adminId, {
      name: "Topology Quota Hub",
      timezone: "Europe/Kyiv",
    });
    expect(whRes.ok).toBe(true);
    if (!whRes.ok) return;
    const warehouseId = whRes.value.id;
    createdWarehouseIds.push({
      ownerId: adminId,
      warehouseId,
      name: whRes.value.name,
    });

    const zoneRes = await createZone(adminId, warehouseId, {
      code: "STG",
      displayName: "Main Storage",
      zoneType: "storage",
    });
    expect(zoneRes.ok).toBe(true);
    if (!zoneRes.ok) return;

    // Two concurrent batches of 60 Bins each: exactly 1 succeeds (60 Bins), 1 rejects atomically with 0 partial rows (AC-06).
    const [batchA, batchB] = await Promise.all([
      bulkGenerateBins(adminId, warehouseId, {
        zoneId: zoneRes.value.id,
        aisleFrom: 1,
        aisleTo: 2,
        rackFrom: 1,
        rackTo: 5,
        tierFrom: 1,
        tierTo: 3,
        slotType: "alpha",
        slotFrom: "A",
        slotTo: "B",
        storageMode: "dynamic",
        maxWeightKg: 500,
        maxLengthCm: null,
        maxWidthCm: null,
        maxHeightCm: null,
      }),
      bulkGenerateBins(adminId, warehouseId, {
        zoneId: zoneRes.value.id,
        aisleFrom: 3,
        aisleTo: 4,
        rackFrom: 1,
        rackTo: 5,
        tierFrom: 1,
        tierTo: 3,
        slotType: "alpha",
        slotFrom: "A",
        slotTo: "B",
        storageMode: "dynamic",
        maxWeightKg: 500,
        maxLengthCm: null,
        maxWidthCm: null,
        maxHeightCm: null,
      }),
    ]);

    const successes = [batchA, batchB].filter((result) => result.ok);
    const quotaRejections = [batchA, batchB].filter(
      (result) => !result.ok && result.error.code === "QUOTA_EXCEEDED",
    );
    expect(successes).toHaveLength(1);
    expect(quotaRejections).toHaveLength(1);

    const listed = await listBins(adminId, warehouseId, { limit: 100 });
    expect(listed.ok).toBe(true);
    if (listed.ok) {
      expect(listed.value.items).toHaveLength(60);
      expect(listed.value.quotaSummary.activeBinCount).toBe(60);
    }

    // Populated Zone blocks code/type mutation and delete (AC-02).
    const immutableZone = await updateZone(adminId, warehouseId, zoneRes.value.id, {
      code: "STG2",
      displayName: "Renamed Storage",
      zoneType: "storage",
    });
    expect(immutableZone).toMatchObject({
      ok: false,
      error: { details: { reason: TOPOLOGY_ERROR_REASONS.ZONE_POPULATED_IMMUTABLE } },
    });
    expect(await deleteZone(adminId, warehouseId, zoneRes.value.id)).toMatchObject({
      ok: false,
      error: { details: { reason: TOPOLOGY_ERROR_REASONS.ZONE_POPULATED_DELETE_BLOCKED } },
    });

    // Exhaust remaining bulk rate-limit attempts up to 10 (2 already used above -> 8 more failed collisions) -> 11th returns 429 RATE_LIMITED (AC-06b).
    for (let index = 0; index < 8; index += 1) {
      await bulkGenerateBins(adminId, warehouseId, {
        zoneId: zoneRes.value.id,
        aisleFrom: 1,
        aisleTo: 1,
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
    }

    const eleventhAttempt = await bulkGenerateBins(adminId, warehouseId, {
      zoneId: zoneRes.value.id,
      aisleFrom: 9,
      aisleTo: 9,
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
    expect(eleventhAttempt).toMatchObject({
      ok: false,
      error: {
        code: "RATE_LIMITED",
        details: { reason: TOPOLOGY_ERROR_REASONS.BULK_RATE_LIMIT_EXCEEDED },
      },
    });
  });

  it("enforces occupancy guards, Soft Freeze isolation, RBAC, hide-existence, 200 Sandbox cap, and warehouse cascade delete (AC-08..AC-14)", async () => {
    const ownerId = await seedUser("topo_owner");
    const supervisorId = await seedUser("topo_sup");
    const outsiderId = await seedUser("topo_out");

    const whRes = await createCustomWarehouse(ownerId, {
      name: "Topology Security Hub",
      timezone: "Europe/Kyiv",
    });
    expect(whRes.ok).toBe(true);
    if (!whRes.ok) return;
    const warehouseId = whRes.value.id;

    // Seed an independent Sandbox Warehouse sharing the same owner to confirm independent 200-bin ceiling (AC-09).
    const sandboxId = generateUuidV7();
    await getDatabase().insert(warehouses).values({
      id: sandboxId,
      ownerId,
      name: "Sandbox Hub",
      timezone: "Europe/Kyiv",
      isSandbox: true,
    });
    await getDatabase()
      .insert(warehouseMemberships)
      .values({
        id: generateUuidV7(),
        warehouseId: sandboxId,
        userId: ownerId,
        isOwner: true,
        grantedRoles: ["system_administrator"],
        activeRole: "system_administrator",
      });
    createdWarehouseIds.push({ ownerId, warehouseId: sandboxId, name: "Sandbox Hub" });

    const db = getDatabase();
    const supRow = await db
      .select({ username: users.username })
      .from(users)
      .where(eq(users.id, supervisorId))
      .limit(1);
    await directAddWarehouseMember(ownerId, warehouseId, {
      identifier: supRow[0]?.username ?? "",
      grantedRoles: ["warehouse_manager"],
    });

    const zoneRes = await createZone(ownerId, warehouseId, {
      code: "RCV",
      displayName: "Receiving",
      zoneType: "receiving",
    });
    expect(zoneRes.ok).toBe(true);
    if (!zoneRes.ok) return;

    const binRes = await createBin(ownerId, warehouseId, {
      zoneId: zoneRes.value.id,
      aisle: "1",
      rack: "1",
      tier: 1,
      slot: "A",
      storageMode: "static",
      pickSequence: null,
      maxWeightKg: 250,
      maxLengthCm: null,
      maxWidthCm: null,
      maxHeightCm: null,
    });
    expect(binRes.ok).toBe(true);
    if (!binRes.ok) return;

    // Non-member receives hide-existence 404 (AC-14).
    expect(await listBins(outsiderId, warehouseId)).toMatchObject({
      ok: false,
      error: { code: "NOT_FOUND", details: { reason: TOPOLOGY_ERROR_REASONS.RESOURCE_NOT_FOUND } },
    });

    // Role isolation: Owner/SysAdmin cannot manually soft-freeze; Supervisor cannot deactivate (AC-12).
    expect(
      await softFreezeBin(ownerId, warehouseId, binRes.value.id, {
        reasonCode: "damaged_rack_safety_hazard",
        note: null,
      }),
    ).toMatchObject({
      ok: false,
      error: { code: "FORBIDDEN", details: { reason: TOPOLOGY_ERROR_REASONS.SUPERVISOR_REQUIRED } },
    });

    expect(await deactivateBin(supervisorId, warehouseId, binRes.value.id)).toMatchObject({
      ok: false,
      error: {
        code: "FORBIDDEN",
        details: { reason: TOPOLOGY_ERROR_REASONS.SYSTEM_ADMIN_REQUIRED },
      },
    });

    // BinOccupancyPort guards (AC-09).
    setBinOccupancyProvider(buildTestOccupancyDouble({ hasCurrentStock: true }));
    expect(await deactivateBin(ownerId, warehouseId, binRes.value.id)).toMatchObject({
      ok: false,
      error: { details: { reason: TOPOLOGY_ERROR_REASONS.BIN_HAS_ACTIVE_STOCK } },
    });
    setBinOccupancyProvider(noopBinOccupancyProvider);

    // Supervisor places & lifts Soft Freeze -> blocks hard delete forever (AC-09, AC-10).
    const freezeRes = await softFreezeBin(supervisorId, warehouseId, binRes.value.id, {
      reasonCode: "other",
      note: "Damaged anchor bolts",
    });
    expect(freezeRes).toMatchObject({
      ok: true,
      value: { zoneTypeReadinessWarning: true, remainingActiveUnfrozenInZoneType: 0 },
    });

    expect(await deactivateBin(ownerId, warehouseId, binRes.value.id)).toMatchObject({
      ok: false,
      error: {
        code: "LOCATION_FROZEN",
        details: { reason: TOPOLOGY_ERROR_REASONS.BIN_FROZEN_BLOCKED },
      },
    });

    const unblockRes = await unblockBin(supervisorId, warehouseId, binRes.value.id, {
      reasonCode: "issue_resolved_repaired",
      note: null,
    });
    expect(unblockRes.ok).toBe(true);

    expect(await deleteBin(ownerId, warehouseId, binRes.value.id)).toMatchObject({
      ok: false,
      error: {
        code: "CONFLICT",
        details: { reason: TOPOLOGY_ERROR_REASONS.BIN_HAS_HISTORY_USE_DEACTIVATE },
      },
    });

    expect(await deactivateBin(ownerId, warehouseId, binRes.value.id)).toMatchObject({ ok: true });
    expect(await reactivateBin(ownerId, warehouseId, binRes.value.id)).toMatchObject({ ok: true });

    // Isolated automatic short-pick freeze inside caller transaction (ADR-0006).
    const autoFreeze = await withTransaction((tx) =>
      applyAutomaticShortPickFreeze(tx, {
        warehouseId,
        binId: binRes.value.id,
        actorUserId: ownerId,
        note: "Auto short-pick",
      }),
    );
    expect(autoFreeze).toMatchObject({
      ok: true,
      value: { freezeEvent: { reasonCode: "short_pick_discrepancy" } },
    });

    const detail = await getBinDetail(supervisorId, warehouseId, binRes.value.id);
    expect(detail.ok).toBe(true);
    if (detail.ok) {
      expect(detail.value.freezeHistory).toHaveLength(3);
      expect(detail.value.freezeHistory[0]?.reasonCode).toBe("short_pick_discrepancy");
    }

    // Switch role check cleanly succeeds or fails when active role changes.
    await switchActiveRole(ownerId, warehouseId, { targetRole: "warehouse_manager" });
    expect(
      await unblockBin(ownerId, warehouseId, binRes.value.id, {
        reasonCode: "count_audit_verified",
        note: null,
      }),
    ).toMatchObject({ ok: true });
    await switchActiveRole(ownerId, warehouseId, { targetRole: "system_administrator" });

    // Exercise Sandbox 200-active-Bin ceiling and Custom-cap independence (F-07 / AC-09)
    // plus user-scoped rate-limit pruning (F-10).
    const outsiderExpiredEventId = generateUuidV7();
    await db.insert(topologyBulkRateLimitEvents).values({
      id: outsiderExpiredEventId,
      userId: outsiderId,
      attemptedAt: new Date(Date.now() - 120_000),
    });

    const sandboxZone = await createZone(ownerId, sandboxId, {
      code: "SBX",
      displayName: "Sandbox Storage",
      zoneType: "storage",
    });
    expect(sandboxZone.ok).toBe(true);
    if (!sandboxZone.ok) return;

    const sandboxBatch1 = await bulkGenerateBins(ownerId, sandboxId, {
      zoneId: sandboxZone.value.id,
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
    expect(sandboxBatch1).toMatchObject({
      ok: true,
      value: { createdCount: 100, quotaSummary: { activeBinCount: 100, activeBinCap: 200 } },
    });

    // Pruning by ownerId must not delete outsiderId's expired rate-limit row (F-10).
    expect(
      await db
        .select({ id: topologyBulkRateLimitEvents.id })
        .from(topologyBulkRateLimitEvents)
        .where(eq(topologyBulkRateLimitEvents.id, outsiderExpiredEventId)),
    ).toHaveLength(1);
    await db
      .delete(topologyBulkRateLimitEvents)
      .where(eq(topologyBulkRateLimitEvents.id, outsiderExpiredEventId));

    const sandboxBatch2 = await bulkGenerateBins(ownerId, sandboxId, {
      zoneId: sandboxZone.value.id,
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
    expect(sandboxBatch2).toMatchObject({
      ok: true,
      value: {
        createdCount: 100,
        quotaSummary: { activeBinCount: 200, activeBinCap: 200, remainingActiveBins: 0 },
      },
    });

    const sandboxOverflow = await createBin(ownerId, sandboxId, {
      zoneId: sandboxZone.value.id,
      aisle: "21",
      rack: "1",
      tier: 1,
      slot: "A",
      storageMode: "dynamic",
      pickSequence: null,
      maxWeightKg: null,
      maxLengthCm: null,
      maxWidthCm: null,
      maxHeightCm: null,
    });
    expect(sandboxOverflow).toMatchObject({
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

    const customQuotaCheck = await listBins(ownerId, warehouseId, { limit: 10 });
    expect(customQuotaCheck).toMatchObject({
      ok: true,
      value: {
        quotaSummary: { activeBinCount: 1, activeBinCap: 100, isSandbox: false },
      },
    });

    // Danger Zone warehouse deletion cascades cleanly with 0 orphan topology rows.
    const deletedWh = await deleteWarehouseInDangerZone(ownerId, warehouseId, {
      confirmationName: whRes.value.name,
    });
    expect(deletedWh.ok).toBe(true);
    expect(await db.select().from(zones).where(eq(zones.warehouseId, warehouseId))).toHaveLength(0);
    expect(await db.select().from(bins).where(eq(bins.warehouseId, warehouseId))).toHaveLength(0);
    expect(
      await db.select().from(binFreezeEvents).where(eq(binFreezeEvents.warehouseId, warehouseId)),
    ).toHaveLength(0);
  });
});
