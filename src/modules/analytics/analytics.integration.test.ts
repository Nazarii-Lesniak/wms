import "dotenv/config";
import { and, eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { registerWorkspaceCrossModuleProviders } from "@/instrumentation";
import { provisionSandboxWarehouse } from "@/modules/sandbox";
import { deleteWarehouseInDangerZone, switchActiveRole } from "@/modules/warehouses";
import { closeDatabase, getDatabase } from "@/shared/db/client";
import { auditBalanceViewLogs, users } from "@/shared/db/schema";
import { generateUuidV7 } from "@/shared/ids";
import { getAnalyticalDashboard, getOperationalOverview } from "./index";
import { buildAnalyticsBenchmarkShape } from "./infrastructure/analytics-benchmark.fixture";

const hasDatabase = Boolean(process.env.DATABASE_URL);

function collectPlanNodeTypes(node: unknown): string[] {
  if (typeof node !== "object" || node === null) {
    return [];
  }
  const record = node as {
    readonly "Node Type"?: string;
    readonly Plans?: readonly unknown[];
  };
  const types: string[] = [];
  if (typeof record["Node Type"] === "string") {
    types.push(record["Node Type"]);
  }
  if (Array.isArray(record.Plans)) {
    for (const child of record.Plans) {
      types.push(...collectPlanNodeTypes(child));
    }
  }
  return types;
}

describe.skipIf(!hasDatabase)(
  "T20: analytics PostgreSQL 18 redaction, 10-min dedup, EXPLAIN index usage, and latency targets",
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

    it("enforces server-side auditor redaction, 7 non-management 403s, 10-min balance-view dedup, benchmark shape, and EXPLAIN index scan", async () => {
      const benchmarkShape = buildAnalyticsBenchmarkShape(warehouseId);
      expect(benchmarkShape.summary.binsCount).toBe(100);
      expect(benchmarkShape.summary.skusCount).toBe(200);
      expect(benchmarkShape.summary.ledgerEntriesCount).toBe(10_000);

      const startedOverview = Date.now();
      const mgmtOverview = await getOperationalOverview(warehouseId, ownerId);
      const overviewMs = Date.now() - startedOverview;
      expect(mgmtOverview.ok).toBe(true);
      expect(overviewMs).toBeLessThanOrEqual(250);

      const db = getDatabase();
      const firstLog = await db
        .select({ lastViewedAt: auditBalanceViewLogs.lastViewedAt })
        .from(auditBalanceViewLogs)
        .where(
          and(
            eq(auditBalanceViewLogs.warehouseId, warehouseId),
            eq(auditBalanceViewLogs.userId, ownerId),
          ),
        );
      expect(firstLog.length).toBe(1);

      const startedDash = Date.now();
      const dash = await getAnalyticalDashboard(warehouseId, ownerId, {
        periodDays: 90,
        deadStockDays: 30,
      });
      const dashMs = Date.now() - startedDash;
      expect(dash.ok).toBe(true);
      expect(dashMs).toBeLessThanOrEqual(600);

      // 10-minute conditional upsert keeps lastViewedAt unchanged within window
      const secondLog = await db
        .select({ lastViewedAt: auditBalanceViewLogs.lastViewedAt })
        .from(auditBalanceViewLogs)
        .where(
          and(
            eq(auditBalanceViewLogs.warehouseId, warehouseId),
            eq(auditBalanceViewLogs.userId, ownerId),
          ),
        );
      expect(secondLog[0]?.lastViewedAt.getTime()).toBe(firstLog[0]?.lastViewedAt.getTime());

      for (const nonMgmtRole of [
        "wms_operator",
        "receiver",
        "picker",
        "checker",
        "packer",
        "loader",
        "inventory_auditor",
      ] as const) {
        await switchActiveRole(ownerId, warehouseId, { targetRole: nonMgmtRole });
        const deniedDash = await getAnalyticalDashboard(warehouseId, ownerId, {});
        expect(deniedDash.ok).toBe(false);
        if (!deniedDash.ok) {
          expect(deniedDash.error.code).toBe("FORBIDDEN");
          expect(deniedDash.error.details?.reason).toBe("analytics.management_role_required");
        }
      }

      const auditorOverview = await getOperationalOverview(warehouseId, ownerId);
      expect(auditorOverview.ok).toBe(true);
      if (auditorOverview.ok) {
        expect(auditorOverview.value.viewKind).toBe("auditor");
        expect("stockSummary" in auditorOverview.value).toBe(false);
      }

      const explain = await db.execute<{ "QUERY PLAN": readonly { Plan?: unknown }[] }>(sql`
        EXPLAIN (ANALYZE, FORMAT JSON)
        SELECT sku_id, SUM(quantity)
        FROM stock_ledger_entries
        WHERE warehouse_id = ${warehouseId}
          AND movement_kind = 'dispatch'
        GROUP BY sku_id
      `);
      expect(explain.rows.length).toBeGreaterThan(0);
      const planRoot = explain.rows[0]?.["QUERY PLAN"]?.[0]?.Plan;
      const nodeTypes = collectPlanNodeTypes(planRoot);
      expect(nodeTypes.some((type) => type.includes("Index"))).toBe(true);
    });
  },
);
