import { readFileSync } from "node:fs";
import path from "node:path";
import { getTableName } from "drizzle-orm";
import { getTableConfig } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import { authRateLimits } from "./auth";
import { stockLedgerEntries } from "./inventory";
import {
  outboundDiscrepancies,
  outboundOrderAllocations,
  outboundOrderLines,
  outboundOrders,
  outboundShippingParcelItems,
  outboundShippingParcels,
} from "./outbound";
import { warehouseTasks } from "./tasks";

const REPO_ROOT = path.resolve(import.meta.dirname, "../../../..");

describe("T1: outbound-fulfillment SQL migrations and Drizzle schema", () => {
  it("promotes staged 01..09 SQL migrations verbatim to live migrations/0034..0042", () => {
    const pairs = [
      [
        "docs/features/outbound-fulfillment/migrations/01_alter_auth_rate_limits_add_outbound_scope.up.sql",
        "migrations/0034_alter_auth_rate_limits_add_outbound_scope.up.sql",
      ],
      [
        "docs/features/outbound-fulfillment/migrations/01_alter_auth_rate_limits_add_outbound_scope.down.sql",
        "migrations/0034_alter_auth_rate_limits_add_outbound_scope.down.sql",
      ],
      [
        "docs/features/outbound-fulfillment/migrations/02_alter_stock_ledger_entries_add_outbound_reasons.up.sql",
        "migrations/0035_alter_stock_ledger_entries_add_outbound_reasons.up.sql",
      ],
      [
        "docs/features/outbound-fulfillment/migrations/02_alter_stock_ledger_entries_add_outbound_reasons.down.sql",
        "migrations/0035_alter_stock_ledger_entries_add_outbound_reasons.down.sql",
      ],
      [
        "docs/features/outbound-fulfillment/migrations/03_create_outbound_orders.up.sql",
        "migrations/0036_create_outbound_orders.up.sql",
      ],
      [
        "docs/features/outbound-fulfillment/migrations/03_create_outbound_orders.down.sql",
        "migrations/0036_create_outbound_orders.down.sql",
      ],
      [
        "docs/features/outbound-fulfillment/migrations/04_create_outbound_order_lines.up.sql",
        "migrations/0037_create_outbound_order_lines.up.sql",
      ],
      [
        "docs/features/outbound-fulfillment/migrations/04_create_outbound_order_lines.down.sql",
        "migrations/0037_create_outbound_order_lines.down.sql",
      ],
      [
        "docs/features/outbound-fulfillment/migrations/05_create_outbound_order_allocations.up.sql",
        "migrations/0038_create_outbound_order_allocations.up.sql",
      ],
      [
        "docs/features/outbound-fulfillment/migrations/05_create_outbound_order_allocations.down.sql",
        "migrations/0038_create_outbound_order_allocations.down.sql",
      ],
      [
        "docs/features/outbound-fulfillment/migrations/06_create_outbound_shipping_parcels.up.sql",
        "migrations/0039_create_outbound_shipping_parcels.up.sql",
      ],
      [
        "docs/features/outbound-fulfillment/migrations/06_create_outbound_shipping_parcels.down.sql",
        "migrations/0039_create_outbound_shipping_parcels.down.sql",
      ],
      [
        "docs/features/outbound-fulfillment/migrations/07_create_outbound_shipping_parcel_items.up.sql",
        "migrations/0040_create_outbound_shipping_parcel_items.up.sql",
      ],
      [
        "docs/features/outbound-fulfillment/migrations/07_create_outbound_shipping_parcel_items.down.sql",
        "migrations/0040_create_outbound_shipping_parcel_items.down.sql",
      ],
      [
        "docs/features/outbound-fulfillment/migrations/08_create_outbound_discrepancies.up.sql",
        "migrations/0041_create_outbound_discrepancies.up.sql",
      ],
      [
        "docs/features/outbound-fulfillment/migrations/08_create_outbound_discrepancies.down.sql",
        "migrations/0041_create_outbound_discrepancies.down.sql",
      ],
      [
        "docs/features/outbound-fulfillment/migrations/09_alter_warehouse_tasks_for_outbound.up.sql",
        "migrations/0042_alter_warehouse_tasks_for_outbound.up.sql",
      ],
      [
        "docs/features/outbound-fulfillment/migrations/09_alter_warehouse_tasks_for_outbound.down.sql",
        "migrations/0042_alter_warehouse_tasks_for_outbound.down.sql",
      ],
    ] as const;

    for (const [stagedRelativePath, liveRelativePath] of pairs) {
      const stagedSql = readFileSync(path.join(REPO_ROOT, stagedRelativePath), "utf8");
      const liveSql = readFileSync(path.join(REPO_ROOT, liveRelativePath), "utf8");
      expect(liveSql).toBe(stagedSql);
    }
  });

  it("exports typed Drizzle tables and indexes matching the outbound SQL schema", () => {
    expect(getTableName(outboundOrders)).toBe("outbound_orders");
    expect(getTableName(outboundOrderLines)).toBe("outbound_order_lines");
    expect(getTableName(outboundOrderAllocations)).toBe("outbound_order_allocations");
    expect(getTableName(outboundShippingParcels)).toBe("outbound_shipping_parcels");
    expect(getTableName(outboundShippingParcelItems)).toBe("outbound_shipping_parcel_items");
    expect(getTableName(outboundDiscrepancies)).toBe("outbound_discrepancies");

    expect(outboundOrders.orderNumber.name).toBe("order_number");
    expect(outboundOrders.isVip.name).toBe("is_vip");
    expect(outboundOrders.isShortShipped.name).toBe("is_short_shipped");
    expect(outboundOrders.holdKind.name).toBe("hold_kind");
    expect(outboundOrderAllocations.stage.name).toBe("stage");
    expect(outboundShippingParcels.parcelSequence.name).toBe("parcel_sequence");
    expect(outboundShippingParcels.totalParcels.name).toBe("total_parcels");
    expect(outboundDiscrepancies.discrepancyKind.name).toBe("discrepancy_kind");

    expect(warehouseTasks.outboundOrderId.name).toBe("outbound_order_id");
    expect(warehouseTasks.isVip.name).toBe("is_vip");
    expect(warehouseTasks.sourceBinId.notNull).toBe(false);
    expect(warehouseTasks.skuId.notNull).toBe(false);
    expect(warehouseTasks.quantity.notNull).toBe(false);

    const tasksConfig = getTableConfig(warehouseTasks);
    const taskIndexNames = tasksConfig.indexes.map((item) => item.config.name);
    expect(taskIndexNames).toContain("uq_warehouse_tasks_open_blind_recount_per_bin");
    expect(taskIndexNames).toContain("idx_warehouse_tasks_warehouse_queue_vip");
    expect(taskIndexNames).toContain("idx_warehouse_tasks_warehouse_outbound_order");
    expect(taskIndexNames).toContain("idx_warehouse_tasks_warehouse_bound_pending_worker");

    expect(authRateLimits.scope.name).toBe("scope");
    expect(stockLedgerEntries.reasonCode.name).toBe("reason_code");
  });
});
