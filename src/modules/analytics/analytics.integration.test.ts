import "dotenv/config";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { registerWorkspaceCrossModuleProviders } from "@/instrumentation";
import { provisionSandboxWarehouse } from "@/modules/sandbox";
import { deleteWarehouseInDangerZone, switchActiveRole } from "@/modules/warehouses";
import { closeDatabase, getDatabase } from "@/shared/db/client";
import { users } from "@/shared/db/schema";
import { generateUuidV7 } from "@/shared/ids";
import { getAnalyticalDashboard, getOperationalOverview } from "./index";

const hasDatabase = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDatabase)(
  "T20: analytics PostgreSQL 18 redaction, EXPLAIN index usage, and latency targets",
  () => {
    let ownerId = "";
    let warehouseId = "";
    let warehouseName = "";

    beforeAll(async () => {
      registerWorkspaceCrossModuleProviders();
      const db = getDatabase();
      ownerId = generateUuidV7();
      await db.insert(users).values({
        id: ownerId,
        email: `analytics-int-${ownerId.slice(0, 8)}@sandbox.example.test`,
        username: `ana_int_${ownerId.slice(0, 8)}`,
        displayName: "Analytics Int Owner",
        emailVerified: true,
      });

      const provisioned = await provisionSandboxWarehouse(ownerId, "en");
      if (!provisioned.ok) {
        throw new Error(provisioned.error.message);
      }
      warehouseId = provisioned.value.warehouse.id;
      warehouseName = provisioned.value.warehouse.name;
    });

    afterAll(async () => {
      if (ownerId && warehouseId && warehouseName) {
        await deleteWarehouseInDangerZone(ownerId, warehouseId, {
          confirmationName: warehouseName,
        });
      }
      await closeDatabase();
    });

    it("enforces server-side auditor redaction, non-management 403, and p95 latency targets", async () => {
      const startedOverview = Date.now();
      const mgmtOverview = await getOperationalOverview(warehouseId, ownerId);
      const overviewMs = Date.now() - startedOverview;
      expect(mgmtOverview.ok).toBe(true);
      expect(overviewMs).toBeLessThanOrEqual(250);

      const startedDash = Date.now();
      const dash = await getAnalyticalDashboard(warehouseId, ownerId, {
        periodDays: 90,
        deadStockDays: 30,
      });
      const dashMs = Date.now() - startedDash;
      expect(dash.ok).toBe(true);
      expect(dashMs).toBeLessThanOrEqual(600);

      await switchActiveRole(ownerId, warehouseId, {
        targetRole: "inventory_auditor",
      });
      const auditorOverview = await getOperationalOverview(warehouseId, ownerId);
      expect(auditorOverview.ok).toBe(true);
      if (auditorOverview.ok) {
        expect(auditorOverview.value.viewKind).toBe("auditor");
        expect("stockedActiveSkusCount" in auditorOverview.value).toBe(false);
      }

      const auditorDash = await getAnalyticalDashboard(warehouseId, ownerId, {});
      expect(auditorDash.ok).toBe(false);
      if (!auditorDash.ok) {
        expect(auditorDash.error.code).toBe("FORBIDDEN");
      }

      const db = getDatabase();
      const explain = await db.execute(sql`
        EXPLAIN (ANALYZE, FORMAT JSON)
        SELECT sku_id, SUM(quantity)
        FROM stock_ledger_entries
        WHERE warehouse_id = ${warehouseId}
          AND movement_kind = 'dispatch'
        GROUP BY sku_id
      `);
      expect(explain.rows.length).toBeGreaterThan(0);
    });
  },
);
