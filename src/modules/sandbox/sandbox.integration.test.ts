import "dotenv/config";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { registerWorkspaceCrossModuleProviders } from "@/instrumentation";
import { recordManagementDashboardBalanceView } from "@/modules/audit";
import {
  createCustomWarehouse,
  createPendingInvitation,
  deleteWarehouseInDangerZone,
  directAddWarehouseMember,
  lockWarehouseForUpdate,
  tryAcquireSandboxResetExclusiveLockInTx,
} from "@/modules/warehouses";
import { closeDatabase, getDatabase } from "@/shared/db/client";
import {
  auditBalanceViewLogs,
  cycleCountCampaigns,
  discrepancyAdjustments,
  outboundDiscrepancies,
  outboundOrderAllocations,
  outboundOrders,
  users,
} from "@/shared/db/schema";
import { withResultTransaction } from "@/shared/db/transaction";
import type { AppError, Result } from "@/shared/errors";
import { generateUuidV7 } from "@/shared/ids";
import {
  getCurrentSandboxStatus,
  getSandboxResetPreflight,
  provisionSandboxWarehouse,
  resetSandboxWarehouse,
} from "./index";

const hasDatabase = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDatabase)(
  "T20: sandbox-dashboards PostgreSQL 18 lifecycle, solo guards, and reset reconciliation",
  () => {
    const createdWarehouseIds: { id: string; name: string }[] = [];
    const userIds: string[] = [];

    beforeAll(async () => {
      registerWorkspaceCrossModuleProviders();
      const db = getDatabase();
      const ownerId = generateUuidV7();
      const otherId = generateUuidV7();
      userIds.push(ownerId, otherId);
      await db.insert(users).values([
        {
          id: ownerId,
          email: `sandbox-int-owner-${ownerId.slice(0, 8)}@sandbox.example.test`,
          username: `sbx_owner_${ownerId.slice(0, 8)}`,
          displayName: "Sandbox Int Owner",
          emailVerified: true,
        },
        {
          id: otherId,
          email: `sandbox-int-other-${otherId.slice(0, 8)}@sandbox.example.test`,
          username: `sbx_other_${otherId.slice(0, 8)}`,
          displayName: "Sandbox Int Other",
          emailVerified: true,
        },
      ]);
    });

    afterAll(async () => {
      const ownerId = userIds[0];
      if (ownerId) {
        for (const wh of createdWarehouseIds) {
          await deleteWarehouseInDangerZone(ownerId, wh.id, { confirmationName: wh.name });
        }
      }
      await closeDatabase();
    });

    it("provisions solo sandbox idempotently, persists all baseline tables, blocks invites, enforces shared lock, preserves balance-view logs on reset, and deletes populated warehouse", async () => {
      const ownerId = userIds[0];
      const otherId = userIds[1];
      if (!ownerId || !otherId) {
        throw new Error("Missing test users");
      }

      const [first, second] = await Promise.all([
        provisionSandboxWarehouse(ownerId, "uk"),
        provisionSandboxWarehouse(ownerId, "uk"),
      ]);
      expect(first.ok).toBe(true);
      expect(second.ok).toBe(true);
      if (!first.ok || !second.ok) return;

      const sandboxId = first.value.warehouse.id;
      expect(second.value.warehouse.id).toBe(sandboxId);
      createdWarehouseIds.push({ id: sandboxId, name: first.value.warehouse.name });

      const db = getDatabase();
      const [campaigns, adjustments, discrepancies, allocations, orders] = await Promise.all([
        db
          .select({ id: cycleCountCampaigns.id })
          .from(cycleCountCampaigns)
          .where(eq(cycleCountCampaigns.warehouseId, sandboxId)),
        db
          .select({
            id: discrepancyAdjustments.id,
            badge: discrepancyAdjustments.selfApprovalBadge,
          })
          .from(discrepancyAdjustments)
          .where(eq(discrepancyAdjustments.warehouseId, sandboxId)),
        db
          .select({ id: outboundDiscrepancies.id })
          .from(outboundDiscrepancies)
          .where(eq(outboundDiscrepancies.warehouseId, sandboxId)),
        db
          .select({ id: outboundOrderAllocations.id })
          .from(outboundOrderAllocations)
          .where(eq(outboundOrderAllocations.warehouseId, sandboxId)),
        db
          .select({ id: outboundOrders.id, status: outboundOrders.status })
          .from(outboundOrders)
          .where(eq(outboundOrders.warehouseId, sandboxId)),
      ]);

      expect(campaigns.length).toBeGreaterThanOrEqual(1);
      expect(adjustments.some((a) => a.badge === "sandbox_self_approved")).toBe(true);
      expect(discrepancies.length).toBeGreaterThanOrEqual(1);
      expect(allocations.length).toBeGreaterThanOrEqual(1);
      expect(orders.some((o) => o.status === "shipped")).toBe(true);

      const status = await getCurrentSandboxStatus(ownerId);
      expect(status.ok && status.value.exists).toBe(true);

      const inviteBlocked = await createPendingInvitation(ownerId, sandboxId, {
        grantedRoles: ["picker"],
      });
      expect(inviteBlocked.ok).toBe(false);
      if (!inviteBlocked.ok) {
        expect(inviteBlocked.error.details?.reason).toBe("sandbox.invite_blocked");
      }

      const directAddBlocked = await directAddWarehouseMember(ownerId, sandboxId, {
        identifier: `sbx_other_${otherId.slice(0, 8)}`,
        grantedRoles: ["picker"],
      });
      expect(directAddBlocked.ok).toBe(false);
      if (!directAddBlocked.ok) {
        expect(directAddBlocked.error.details?.reason).toBe("sandbox.invite_blocked");
      }

      await recordManagementDashboardBalanceView({
        warehouseId: sandboxId,
        userId: ownerId,
        activeRole: "warehouse_manager",
      });

      const nonOwnerReset = await resetSandboxWarehouse(otherId, sandboxId, "uk");
      expect(nonOwnerReset.ok).toBe(false);
      if (!nonOwnerReset.ok) {
        expect(nonOwnerReset.error.code).toBe("NOT_FOUND");
      }

      const customWh = await createCustomWarehouse(ownerId, {
        name: "Custom Benchmark WH",
        timezone: "Europe/Kyiv",
      });
      expect(customWh.ok).toBe(true);
      if (customWh.ok) {
        createdWarehouseIds.push({ id: customWh.value.id, name: customWh.value.name });
        const customReset = await resetSandboxWarehouse(ownerId, customWh.value.id, "uk");
        expect(customReset.ok).toBe(false);
        if (!customReset.ok) {
          expect(customReset.error.details?.reason).toBe("sandbox.not_sandbox_warehouse");
        }
      }

      // Concurrent floor mutation blocked immediately with 409 sandbox.reset_in_progress
      await withResultTransaction(async (exclusiveTx) => {
        const acquired = await tryAcquireSandboxResetExclusiveLockInTx(exclusiveTx, sandboxId);
        expect(acquired).toBe(true);

        const floorMutationRes = await withResultTransaction<Result<null, AppError>>(
          async (floorTx) => {
            await lockWarehouseForUpdate(floorTx, sandboxId);
            return { ok: true as const, value: null };
          },
        );
        expect(floorMutationRes.ok).toBe(false);
        if (!floorMutationRes.ok) {
          expect(floorMutationRes.error.code).toBe("CONFLICT");
          expect(floorMutationRes.error.details?.reason).toBe("sandbox.reset_in_progress");
        }
        return { ok: true as const, value: null };
      });

      const preflight = await getSandboxResetPreflight(ownerId, sandboxId);
      expect(preflight.ok).toBe(true);

      const resetRes = await resetSandboxWarehouse(ownerId, sandboxId, "uk");
      expect(resetRes.ok).toBe(true);
      if (resetRes.ok) {
        expect(resetRes.value.reconciliation.ledgerDiscrepancyCount).toBe(0);
        expect(resetRes.value.baselineSummary.logicalFootprintBytes).toBeLessThanOrEqual(512_000);
      }

      const preservedLogs = await db
        .select({ warehouseId: auditBalanceViewLogs.warehouseId })
        .from(auditBalanceViewLogs)
        .where(eq(auditBalanceViewLogs.warehouseId, sandboxId));
      expect(preservedLogs.length).toBe(1);

      const cooldownRes = await resetSandboxWarehouse(ownerId, sandboxId, "uk");
      expect(cooldownRes.ok).toBe(false);
      if (!cooldownRes.ok) {
        expect(cooldownRes.error.code).toBe("RATE_LIMITED");
        expect(cooldownRes.error.details?.scope).toBe("sandbox_reset_short");
      }

      const deletedSandbox = await deleteWarehouseInDangerZone(ownerId, sandboxId, {
        confirmationName: first.value.warehouse.name,
      });
      expect(deletedSandbox.ok).toBe(true);
      const remaining = await db.execute(sql`SELECT id FROM warehouses WHERE id = ${sandboxId}`);
      expect(remaining.rows.length).toBe(0);
    });
  },
);
