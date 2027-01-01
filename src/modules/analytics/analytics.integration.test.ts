import "dotenv/config";
import { and, eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { registerWorkspaceCrossModuleProviders } from "@/instrumentation";
import { provisionSandboxWarehouse } from "@/modules/sandbox";
import {
  createCustomWarehouse,
  deleteWarehouseInDangerZone,
  switchActiveRole,
} from "@/modules/warehouses";
import { closeDatabase, getDatabase } from "@/shared/db/client";
import {
  auditBalanceViewLogs,
  bins,
  outboundOrders,
  partners,
  skus,
  stockLedgerEntries,
  users,
  zones,
} from "@/shared/db/schema";
import { withTransaction } from "@/shared/db/transaction";
import { generateUuidV7 } from "@/shared/ids";
import { getAnalyticalDashboard, getOperationalOverview, resolveOverviewScanTarget } from "./index";
import { buildAnalyticsBenchmarkShape } from "./infrastructure/analytics-benchmark.fixture";

const hasDatabase = Boolean(process.env.DATABASE_URL);

function collectPlanIndexNames(node: unknown): string[] {
  if (typeof node !== "object" || node === null) {
    return [];
  }
  const record = node as {
    readonly "Index Name"?: string;
    readonly Plans?: readonly unknown[];
  };
  const names: string[] = [];
  if (typeof record["Index Name"] === "string") {
    names.push(record["Index Name"]);
  }
  if (Array.isArray(record.Plans)) {
    for (const child of record.Plans) {
      names.push(...collectPlanIndexNames(child));
    }
  }
  return names;
}

describe.skipIf(!hasDatabase)(
  "T20: analytics PostgreSQL 18 redaction, 10-min dedup, EXPLAIN index usage, and latency targets",
  () => {
    let ownerId = "";
    let warehouseId = "";
    let warehouseName = "";
    let benchmarkWarehouseId = "";
    let benchmarkWarehouseName = "";

    beforeAll(async () => {
      registerWorkspaceCrossModuleProviders();
      const db = getDatabase();
      ownerId = generateUuidV7();
      const ownerSuffix = ownerId.slice(-12);
      await db.insert(users).values({
        id: ownerId,
        email: `analytics-int-${ownerSuffix}@sandbox.example.test`,
        username: `ana_int_${ownerSuffix}`,
        displayName: "Analytics Int Owner",
        emailVerified: true,
      });

      const provisioned = await provisionSandboxWarehouse(ownerId, "en");
      if (!provisioned.ok) {
        throw new Error(provisioned.error.message);
      }
      warehouseId = provisioned.value.warehouse.id;
      warehouseName = provisioned.value.warehouse.name;

      // Seed dedicated 100-bin / 200-SKU / 10,000-ledger-entry benchmark warehouse
      const benchmarkWarehouse = await createCustomWarehouse(ownerId, {
        name: "Analytics 10k Benchmark WH",
      });
      if (!benchmarkWarehouse.ok) {
        throw new Error(benchmarkWarehouse.error.message);
      }
      benchmarkWarehouseId = benchmarkWarehouse.value.id;
      benchmarkWarehouseName = benchmarkWarehouse.value.name;

      const benchmarkShape = buildAnalyticsBenchmarkShape(benchmarkWarehouseId);
      const storageZoneId = generateUuidV7();
      await db.insert(zones).values({
        id: storageZoneId,
        warehouseId: benchmarkWarehouseId,
        code: "STG",
        displayName: "Benchmark Storage",
        zoneType: "storage",
      });

      const binIds = benchmarkShape.binAddresses.map(() => generateUuidV7());
      const binRows = binIds.map((binId, index) => ({
        id: binId,
        warehouseId: benchmarkWarehouseId,
        zoneId: storageZoneId,
        aisle: String(Math.floor(index / 25) + 1).padStart(2, "0"),
        rack: String(Math.floor((index % 25) / 5) + 1).padStart(2, "0"),
        tier: (index % 5) + 1,
        tierLevel: (index % 5) + 1,
        slot: "A",
        canonicalAddress: benchmarkShape.binAddresses[index] as string,
        isActive: true,
        isFrozen: false,
      }));
      await db.insert(bins).values(binRows);

      const skuIds = benchmarkShape.skuCodes.map(() => generateUuidV7());
      const skuRows = skuIds.map((skuId, index) => ({
        id: skuId,
        warehouseId: benchmarkWarehouseId,
        skuCode: benchmarkShape.skuCodes[index] as string,
        name: `Benchmark SKU ${index + 1}`,
        baseUom: "piece" as const,
        trackBatches: false,
        requiresExpiry: false,
        isActive: true,
      }));
      await db.insert(skus).values(skuRows);

      const nowMs = Date.now();
      const batchSize = 500;
      for (
        let offset = 0;
        offset < benchmarkShape.summary.ledgerEntriesCount;
        offset += batchSize
      ) {
        const chunk = Array.from(
          { length: Math.min(batchSize, benchmarkShape.summary.ledgerEntriesCount - offset) },
          (_, localIndex) => {
            const index = offset + localIndex;
            const skuId = skuIds[index % skuIds.length] as string;
            const binId = binIds[index % binIds.length] as string;
            const createdAt = new Date(nowMs - (index % 85) * 86_400_000);
            return {
              id: generateUuidV7(),
              warehouseId: benchmarkWarehouseId,
              movementKind: "dispatch" as const,
              skuId,
              batchId: null,
              qualityStatus: "good" as const,
              sourceQualityStatus: null,
              fromLocationType: "bin" as const,
              fromLocationId: binId,
              toLocationType: "shipped" as const,
              toLocationId: null,
              quantity: (index % 7) + 1,
              reasonCode: null,
              referenceCode: `BMK-OUT-${index + 1}`,
              actorUserId: ownerId,
              createdAt,
            };
          },
        );
        await db.insert(stockLedgerEntries).values(chunk);
      }
    });

    afterAll(async () => {
      if (ownerId && warehouseId && warehouseName) {
        await switchActiveRole(ownerId, warehouseId, { targetRole: "system_administrator" });
        await deleteWarehouseInDangerZone(ownerId, warehouseId, {
          confirmationName: warehouseName,
        });
      }
      if (ownerId && benchmarkWarehouseId && benchmarkWarehouseName) {
        await switchActiveRole(ownerId, benchmarkWarehouseId, {
          targetRole: "system_administrator",
        });
        await deleteWarehouseInDangerZone(ownerId, benchmarkWarehouseId, {
          confirmationName: benchmarkWarehouseName,
        });
      }
      await closeDatabase();
    });

    it("enforces server-side auditor redaction, 7 non-management 403s, 10-min balance-view dedup + expiry, 10-client 100/200/10k benchmark, and EXPLAIN 0053 index scans", async () => {
      const db = getDatabase();
      const firstOverview = await getOperationalOverview(warehouseId, ownerId);
      expect(firstOverview.ok).toBe(true);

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

      const dash = await getAnalyticalDashboard(warehouseId, ownerId, {
        periodDays: 90,
        deadStockDays: 30,
      });
      expect(dash.ok).toBe(true);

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

      // Backdate last_viewed_at by 11 minutes -> next management overview MUST update it
      const elevenMinutesAgo = new Date(Date.now() - 11 * 60_000);
      await db
        .update(auditBalanceViewLogs)
        .set({ lastViewedAt: elevenMinutesAgo })
        .where(
          and(
            eq(auditBalanceViewLogs.warehouseId, warehouseId),
            eq(auditBalanceViewLogs.userId, ownerId),
          ),
        );

      const refreshedOverview = await getOperationalOverview(warehouseId, ownerId);
      expect(refreshedOverview.ok).toBe(true);
      const afterExpiryLog = await db
        .select({ lastViewedAt: auditBalanceViewLogs.lastViewedAt })
        .from(auditBalanceViewLogs)
        .where(
          and(
            eq(auditBalanceViewLogs.warehouseId, warehouseId),
            eq(auditBalanceViewLogs.userId, ownerId),
          ),
        );
      expect(afterExpiryLog[0]?.lastViewedAt.getTime()).toBeGreaterThan(elevenMinutesAgo.getTime());

      // All 7 non-management roles get 403 on Analytical Dashboard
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

      // Inventory Auditor Overview redacts stockSummary and writes ZERO audit_balance_view_logs updates
      const beforeAuditorTimestamp = afterExpiryLog[0]?.lastViewedAt.getTime();
      const auditorOverview = await getOperationalOverview(warehouseId, ownerId);
      expect(auditorOverview.ok).toBe(true);
      if (auditorOverview.ok) {
        expect(auditorOverview.value.viewKind).toBe("auditor");
        expect("stockSummary" in auditorOverview.value).toBe(false);
      }
      const afterAuditorLog = await db
        .select({ lastViewedAt: auditBalanceViewLogs.lastViewedAt })
        .from(auditBalanceViewLogs)
        .where(
          and(
            eq(auditBalanceViewLogs.warehouseId, warehouseId),
            eq(auditBalanceViewLogs.userId, ownerId),
          ),
        );
      expect(afterAuditorLog[0]?.lastViewedAt.getTime()).toBe(beforeAuditorTimestamp);

      // 10 concurrent clients against 100-bin / 200-SKU / 10,000-ledger-entry benchmark warehouse
      await switchActiveRole(ownerId, benchmarkWarehouseId, { targetRole: "warehouse_manager" });
      const overviewStart = Date.now();
      const concurrentOverviews = await Promise.all(
        Array.from({ length: 10 }, () => getOperationalOverview(benchmarkWarehouseId, ownerId)),
      );
      const overviewElapsedMs = Date.now() - overviewStart;
      expect(concurrentOverviews.every((result) => result.ok)).toBe(true);
      expect(overviewElapsedMs).toBeLessThanOrEqual(2_500);

      const dashStart = Date.now();
      const concurrentDashboards = await Promise.all(
        Array.from({ length: 10 }, () =>
          getAnalyticalDashboard(benchmarkWarehouseId, ownerId, {
            periodDays: 90,
            deadStockDays: 30,
          }),
        ),
      );
      const dashElapsedMs = Date.now() - dashStart;
      expect(concurrentDashboards.every((result) => result.ok)).toBe(true);
      expect(dashElapsedMs).toBeLessThanOrEqual(6_000);

      // EXPLAIN (ANALYZE, FORMAT JSON) verifying migration 0053 composite index on 10k ledger rows.
      // Because ~98% of stock_ledger_entries in a fresh CI database belong to this single benchmark
      // warehouse, PostgreSQL legitimately prefers Seq Scan once AUTOANALYZE completes; scoping
      // enable_seqscan=off inside a local transaction deterministically verifies index eligibility.
      await db.execute(sql`ANALYZE stock_ledger_entries`);
      const fromUtc = new Date(Date.now() - 90 * 86_400_000);
      const toUtc = new Date();
      const explainLedger = await withTransaction(async (transaction) => {
        await transaction.execute(sql`SET LOCAL enable_seqscan = off`);
        return transaction.execute<{ "QUERY PLAN": readonly { Plan?: unknown }[] }>(sql`
          EXPLAIN (ANALYZE, FORMAT JSON)
          SELECT sku_id, SUM(quantity)
          FROM stock_ledger_entries
          WHERE warehouse_id = ${benchmarkWarehouseId}
            AND movement_kind = 'dispatch'
            AND created_at >= ${fromUtc}
            AND created_at <= ${toUtc}
          GROUP BY sku_id
        `);
      });
      const ledgerIndexes = collectPlanIndexNames(explainLedger.rows[0]?.["QUERY PLAN"]?.[0]?.Plan);
      expect(ledgerIndexes).toContain("idx_stock_ledger_entries_warehouse_movement_created");

      // Verify all 4 migration 0053 indexes exist in pg_indexes
      const pgIndexes = await db.execute<{ indexname: string }>(sql`
        SELECT indexname
        FROM pg_indexes
        WHERE schemaname = 'public'
          AND indexname IN (
            'idx_stock_ledger_entries_warehouse_movement_created',
            'idx_warehouse_tasks_warehouse_type_status_completed',
            'idx_bin_freeze_holds_warehouse_origin_placed',
            'idx_outbound_orders_warehouse_shipped_at'
          )
      `);
      expect(pgIndexes.rows.map((row) => row.indexname).sort()).toEqual([
        "idx_bin_freeze_holds_warehouse_origin_placed",
        "idx_outbound_orders_warehouse_shipped_at",
        "idx_stock_ledger_entries_warehouse_movement_created",
        "idx_warehouse_tasks_warehouse_type_status_completed",
      ]);
    });

    it("enforces stage-scoped matching and cross-tenant 404 isolation on resolveOverviewScanTarget (AC-08, AC-09)", async () => {
      const db = getDatabase();
      const pickedRows = await db
        .select({ id: outboundOrders.id, orderNumber: outboundOrders.orderNumber })
        .from(outboundOrders)
        .where(
          and(eq(outboundOrders.warehouseId, warehouseId), eq(outboundOrders.status, "picked")),
        )
        .limit(1);

      let pickedOrder = pickedRows[0];
      if (!pickedOrder) {
        const existingPartners = await db
          .select({ id: partners.id })
          .from(partners)
          .where(eq(partners.warehouseId, warehouseId))
          .limit(1);
        let partnerId = existingPartners[0]?.id;
        if (!partnerId) {
          partnerId = generateUuidV7();
          await db.insert(partners).values({
            id: partnerId,
            warehouseId,
            roleType: "customer",
            partnerCode: `CUST-SCAN-${partnerId.slice(-6).toUpperCase()}`,
            name: "Overview Scan Test Customer",
            isActive: true,
          });
        }
        const seededOrderId = generateUuidV7();
        const seededOrderNumber = `ORD-SCAN-${seededOrderId.slice(-6).toUpperCase()}`;
        await db.insert(outboundOrders).values({
          id: seededOrderId,
          warehouseId,
          orderNumber: seededOrderNumber,
          partnerId,
          status: "picked",
          isVip: false,
          createdByUserId: ownerId,
          pickedAt: new Date(),
        });
        pickedOrder = { id: seededOrderId, orderNumber: seededOrderNumber };
      }
      expect(pickedOrder).toBeDefined();

      const toChecker = await switchActiveRole(ownerId, warehouseId, { targetRole: "checker" });
      expect(toChecker.ok).toBe(true);

      const checkerMatch = await resolveOverviewScanTarget(
        warehouseId,
        ownerId,
        pickedOrder.orderNumber,
      );
      expect(checkerMatch.ok).toBe(true);
      if (checkerMatch.ok) {
        expect(checkerMatch.value.targetStage).toBe("verify");
        expect(checkerMatch.value.orderId).toBe(pickedOrder.id);
      }

      // Cross-tenant probe from benchmarkWarehouseId must return 404 (hide-existence)
      const toBenchmarkChecker = await switchActiveRole(ownerId, benchmarkWarehouseId, {
        targetRole: "checker",
      });
      expect(toBenchmarkChecker.ok).toBe(true);
      const crossTenantProbe = await resolveOverviewScanTarget(
        benchmarkWarehouseId,
        ownerId,
        pickedOrder.orderNumber,
      );
      expect(crossTenantProbe.ok).toBe(false);
      if (!crossTenantProbe.ok) {
        expect(crossTenantProbe.error.code).toBe("NOT_FOUND");
      }

      // Wrong-stage probe (packer scanning a picked order) must return 404
      const toPacker = await switchActiveRole(ownerId, warehouseId, { targetRole: "packer" });
      expect(toPacker.ok).toBe(true);
      const wrongStageProbe = await resolveOverviewScanTarget(
        warehouseId,
        ownerId,
        pickedOrder.orderNumber,
      );
      expect(wrongStageProbe.ok).toBe(false);
      if (!wrongStageProbe.ok) {
        expect(wrongStageProbe.error.code).toBe("NOT_FOUND");
      }

      await switchActiveRole(ownerId, warehouseId, { targetRole: "warehouse_manager" });
      await switchActiveRole(ownerId, benchmarkWarehouseId, { targetRole: "warehouse_manager" });
    });
  },
);
