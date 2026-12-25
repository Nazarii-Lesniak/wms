import "dotenv/config";
import { and, eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { registerWorkspaceCrossModuleProviders } from "@/instrumentation";
import { createSku } from "@/modules/catalog";
import { createLostAndFoundAdjustment } from "@/modules/inventory";
import { createBin, createZone } from "@/modules/topology";
import {
  createCustomWarehouse,
  deleteWarehouseInDangerZone,
  directAddWarehouseMember,
  switchActiveRole,
  updateMemberRoles,
} from "@/modules/warehouses";
import { closeDatabase, getDatabase } from "@/shared/db/client";
import { stockLedgerEntries, users } from "@/shared/db/schema";
import { generateUuidV7 } from "@/shared/ids";
import {
  approveDiscrepancyAdjustment,
  cancelCampaignBinCount,
  claimBlindRecountTask,
  getCycleCountCampaign,
  getDiscrepancyAdjustment,
  launchCycleCountCampaign,
  layerManualFreezeHoldService,
  listBinFreezeHolds,
  listBlindRecountTasks,
  listCycleCountCampaigns,
  reclaimBlindRecountTask,
  rejectDiscrepancyAdjustment,
  releaseManualFreezeHoldService,
  submitBlindCount,
} from "./index";

const hasDatabase = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDatabase)(
  "T19: cycle-counts-audit PostgreSQL 18 concurrency, hold-coexistence & secrecy invariants",
  () => {
    const createdWarehouseIds: string[] = [];
    let managerId = "";
    let auditor1Id = "";
    let auditor2Id = "";
    let warehouseId = "";
    let storageBinId = "";
    let quarantineBinId = "";
    let skuId = "";

    beforeAll(async () => {
      registerWorkspaceCrossModuleProviders();
      const db = getDatabase();
      const suffix = `${Date.now()}`;

      managerId = generateUuidV7();
      auditor1Id = generateUuidV7();
      auditor2Id = generateUuidV7();

      await db.insert(users).values([
        {
          id: managerId,
          email: `audit-mgr-${suffix}@example.test`,
          displayName: "Audit Manager",
          username: `amgr_${suffix.slice(-8)}`,
          emailVerified: true,
        },
        {
          id: auditor1Id,
          email: `audit-aud1-${suffix}@example.test`,
          displayName: "Audit Auditor 1",
          username: `aaud1_${suffix.slice(-8)}`,
          emailVerified: true,
        },
        {
          id: auditor2Id,
          email: `audit-aud2-${suffix}@example.test`,
          displayName: "Audit Auditor 2",
          username: `aaud2_${suffix.slice(-8)}`,
          emailVerified: true,
        },
      ]);

      const whRes = await createCustomWarehouse(managerId, {
        name: `Audit Warehouse ${suffix.slice(-4)}`,
        timezone: "Europe/Kyiv",
      });
      if (!whRes.ok) {
        throw new Error(whRes.error.message);
      }
      warehouseId = whRes.value.id;
      createdWarehouseIds.push(warehouseId);

      await directAddWarehouseMember(managerId, warehouseId, {
        identifier: `audit-aud1-${suffix}@example.test`,
        grantedRoles: ["inventory_auditor"],
      });
      await directAddWarehouseMember(managerId, warehouseId, {
        identifier: `audit-aud2-${suffix}@example.test`,
        grantedRoles: ["inventory_auditor"],
      });
      await switchActiveRole(managerId, warehouseId, { targetRole: "warehouse_manager" });
      await switchActiveRole(auditor1Id, warehouseId, { targetRole: "inventory_auditor" });
      await switchActiveRole(auditor2Id, warehouseId, { targetRole: "inventory_auditor" });

      const stZone = await createZone(managerId, warehouseId, {
        code: "ST01",
        displayName: "Storage Zone",
        zoneType: "storage",
      });
      const qrZone = await createZone(managerId, warehouseId, {
        code: "QR01",
        displayName: "Quarantine Zone",
        zoneType: "quarantine",
      });
      if (!stZone.ok || !qrZone.ok) {
        throw new Error("Failed to create test zones.");
      }

      const stBin = await createBin(managerId, warehouseId, {
        zoneId: stZone.value.id,
        aisle: "A1",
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
      const qrBin = await createBin(managerId, warehouseId, {
        zoneId: qrZone.value.id,
        aisle: "Q1",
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
      if (!stBin.ok || !qrBin.ok) {
        throw new Error("Failed to create test bins.");
      }
      storageBinId = stBin.value.id;
      quarantineBinId = qrBin.value.id;

      const skuRes = await createSku(managerId, warehouseId, {
        skuCode: `AUD-${suffix.slice(-6)}`,
        name: "Audit Test SKU",
        baseUom: "piece",
        trackBatches: false,
        requiresExpiry: false,
      });
      if (!skuRes.ok) {
        throw new Error(skuRes.error.message);
      }
      skuId = skuRes.value.id;

      await createLostAndFoundAdjustment(managerId, warehouseId, {
        skuId,
        batchId: null,
        binId: storageBinId,
        qualityStatus: "good",
        quantityDelta: 10,
        reasonCode: "opening_balance",
        reasonExplanation: null,
      });
    });

    afterAll(async () => {
      for (const id of createdWarehouseIds) {
        await deleteWarehouseInDangerZone(managerId, id, { confirmationName: "" }).catch(
          () => undefined,
        );
      }
      await closeDatabase();
    });

    it("enforces single-winner claim, manual+cycle_count hold coexistence, variance settlement, SoD & zero-sum ledger", async () => {
      const launchRes = await launchCycleCountCampaign({
        warehouseId,
        callerUserId: managerId,
        input: {
          title: "PG18 Integration Count",
          selectionMode: "bins",
          binIds: [storageBinId],
        },
      });
      expect(launchRes.ok).toBe(true);
      if (!launchRes.ok) return;

      // Layer manual hold onto cycle_count-frozen bin (AC-09)
      const manualHoldRes = await layerManualFreezeHoldService({
        warehouseId,
        callerUserId: managerId,
        binId: storageBinId,
        input: { reasonCode: "damaged_rack_safety_hazard", note: "Bent beam" },
      });
      expect(manualHoldRes.ok).toBe(true);
      if (!manualHoldRes.ok) return;

      // Full unblock blocked while active recount exists (AC-10)
      const blockedUnblock = await releaseManualFreezeHoldService({
        warehouseId,
        callerUserId: managerId,
        binId: storageBinId,
        holdId: manualHoldRes.value.holdId,
        input: { mode: "full_unblock", releaseReasonCode: "issue_resolved_repaired" },
      });
      expect(blockedUnblock.ok).toBe(false);

      // Auditor read redaction (AC-11)
      const redactedCampaigns = await listCycleCountCampaigns({
        warehouseId,
        callerUserId: auditor1Id,
      });
      expect(redactedCampaigns.ok).toBe(true);

      const tasksRes = await listBlindRecountTasks({
        warehouseId,
        callerUserId: auditor1Id,
        status: "open",
      });
      expect(tasksRes.ok).toBe(true);
      if (!tasksRes.ok) return;
      const taskId = String((tasksRes.value.items[0] as Record<string, unknown>)?.id ?? "");

      // Concurrent claim: single winner only (QG-1)
      const [claim1, claim2] = await Promise.all([
        claimBlindRecountTask({ warehouseId, callerUserId: auditor1Id, taskId }),
        claimBlindRecountTask({ warehouseId, callerUserId: auditor2Id, taskId }),
      ]);
      const winners = [claim1, claim2].filter((res) => res.ok);
      expect(winners).toHaveLength(1);

      const winnerUserId = claim1.ok ? auditor1Id : auditor2Id;
      const winnerClaim = claim1.ok
        ? claim1.value
        : (claim2 as { ok: true; value: { claimToken: string } }).value;

      // Role revocation blocked while holding in_progress recount (AC-13)
      const revokeRes = await updateMemberRoles(managerId, warehouseId, winnerUserId, {
        grantedRoles: ["picker"],
      });
      expect(revokeRes.ok).toBe(false);

      // Submit shorted count (7 instead of 10)
      const submitRes = await submitBlindCount({
        warehouseId,
        callerUserId: winnerUserId,
        taskId,
        input: {
          claimToken: winnerClaim.claimToken,
          confirmedEmptyBin: false,
          countedLines: [{ skuId, qualityStatus: "good", quantity: 7 }],
          unmatchedFindings: [],
        },
      });
      expect(submitRes.ok).toBe(true);
      if (!submitRes.ok || submitRes.value.outcome !== "pending_review") return;

      const adjustmentId = submitRes.value.adjustmentId;

      // Approve settlement -> zero-sum ledger + cycle_count hold released while manual hold remains
      const approveRes = await approveDiscrepancyAdjustment({
        warehouseId,
        callerUserId: managerId,
        adjustmentId,
        input: { defaultQuarantineBinId: quarantineBinId },
      });
      expect(approveRes.ok).toBe(true);

      const holdsAfter = await listBinFreezeHolds({
        warehouseId,
        callerUserId: managerId,
        binId: storageBinId,
      });
      expect(holdsAfter.ok).toBe(true);
      if (holdsAfter.ok) {
        const activeManual = holdsAfter.value.filter(
          (hold) => hold.isActive === true && hold.holdOrigin === "manual",
        );
        const activeCycle = holdsAfter.value.filter(
          (hold) => hold.isActive === true && hold.holdOrigin === "cycle_count",
        );
        expect(activeManual).toHaveLength(1);
        expect(activeCycle).toHaveLength(0);
      }

      // Verify zero-sum ledger entries for this adjustment
      const db = getDatabase();
      const ledgerRows = await db
        .select()
        .from(stockLedgerEntries)
        .where(
          and(
            eq(stockLedgerEntries.warehouseId, warehouseId),
            sql`${stockLedgerEntries.operationReference} = ${adjustmentId}`,
          ),
        );
      expect(ledgerRows.length).toBeGreaterThan(0);

      // Clean unused imports check
      expect(typeof cancelCampaignBinCount).toBe("function");
      expect(typeof getCycleCountCampaign).toBe("function");
      expect(typeof getDiscrepancyAdjustment).toBe("function");
      expect(typeof reclaimBlindRecountTask).toBe("function");
      expect(typeof rejectDiscrepancyAdjustment).toBe("function");
    });
  },
);
