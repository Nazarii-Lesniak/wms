import { sql } from "drizzle-orm";
import { getDatabase } from "@/shared/db/client";

export interface OverviewStockSummary {
  readonly stockedActiveSkusCount: number;
  readonly occupiedBinsCount: number;
  readonly quarantineLotsCount: number;
}

export interface DispatchedSkuVolumeRow {
  readonly skuId: string;
  readonly skuCode: string;
  readonly skuName: string;
  readonly shippedQuantity: number;
}

export interface DeadStockCandidateRow {
  readonly skuId: string;
  readonly skuCode: string;
  readonly skuName: string;
  readonly baseUom: string;
  readonly batchId: string | null;
  readonly batchCode: string | null;
  readonly binId: string;
  readonly canonicalAddress: string;
  readonly quantityOnHand: number;
  readonly earliestReceiptAt: Date;
  readonly isBatchHold: boolean;
  readonly expiryDate: string | null;
  readonly hadOutboundInWindow: boolean;
}

export interface DailyExternalFlowRow {
  readonly day: string;
  readonly inboundQuantity: number;
  readonly outboundQuantity: number;
  readonly returnToSupplierQuantity: number;
}

export interface AdjustmentReasonTotalRow {
  readonly reasonCode: string;
  readonly movementKind: string;
  readonly isLoss: boolean;
  readonly quantity: number;
}

export async function getOverviewStockSummary(warehouseId: string): Promise<OverviewStockSummary> {
  const database = getDatabase();
  const result = await database.execute<{
    stocked_skus: string;
    occupied_bins: string;
    quarantine_lots: string;
  }>(sql`
    SELECT
      COUNT(DISTINCT CASE WHEN s.is_active AND sq.quantity_on_hand > 0 THEN sq.sku_id END)::text AS stocked_skus,
      COUNT(DISTINCT CASE WHEN sq.location_type = 'bin' AND b.is_active AND z.zone_type = 'storage' AND sq.quantity_on_hand > 0 THEN sq.location_id END)::text AS occupied_bins,
      COUNT(CASE WHEN sq.quality_status = 'quarantine' AND sq.quantity_on_hand > 0 THEN 1 END)::text AS quarantine_lots
    FROM stock_quants sq
    INNER JOIN skus s ON s.warehouse_id = sq.warehouse_id AND s.id = sq.sku_id
    LEFT JOIN bins b ON sq.location_type = 'bin' AND b.warehouse_id = sq.warehouse_id AND b.id = sq.location_id
    LEFT JOIN zones z ON z.warehouse_id = b.warehouse_id AND z.id = b.zone_id
    WHERE sq.warehouse_id = ${warehouseId}
      AND sq.quantity_on_hand > 0
  `);

  const row = result.rows[0];
  return {
    stockedActiveSkusCount: Number(row?.stocked_skus ?? 0),
    occupiedBinsCount: Number(row?.occupied_bins ?? 0),
    quarantineLotsCount: Number(row?.quarantine_lots ?? 0),
  };
}

export async function getEarliestLedgerEntryAt(warehouseId: string): Promise<Date | null> {
  const database = getDatabase();
  const result = await database.execute<{ earliest_at: string | Date | null }>(sql`
    SELECT MIN(created_at) AS earliest_at
    FROM stock_ledger_entries
    WHERE warehouse_id = ${warehouseId}
  `);

  const raw = result.rows[0]?.earliest_at;
  if (!raw) {
    return null;
  }
  return raw instanceof Date ? raw : new Date(raw);
}

export async function getStorageBinPositiveStockIds(
  warehouseId: string,
): Promise<readonly string[]> {
  const database = getDatabase();
  const result = await database.execute<{ bin_id: string }>(sql`
    SELECT sq.location_id AS bin_id
    FROM stock_quants sq
    INNER JOIN bins b ON b.warehouse_id = sq.warehouse_id AND b.id = sq.location_id
    INNER JOIN zones z ON z.warehouse_id = b.warehouse_id AND z.id = b.zone_id
    WHERE sq.warehouse_id = ${warehouseId}
      AND sq.location_type = 'bin'
      AND b.is_active = TRUE
      AND z.zone_type = 'storage'
    GROUP BY sq.location_id
    HAVING SUM(sq.quantity_on_hand) > 0
  `);

  return result.rows.map((row) => row.bin_id);
}

export async function getDispatchedVolumeBySku(
  warehouseId: string,
  options: {
    readonly baseUom: string;
    readonly fromUtc: Date;
    readonly toUtc: Date;
  },
): Promise<readonly DispatchedSkuVolumeRow[]> {
  const database = getDatabase();
  const result = await database.execute<{
    sku_id: string;
    sku_code: string;
    sku_name: string;
    shipped_quantity: string;
  }>(sql`
    SELECT
      s.id AS sku_id,
      s.sku_code,
      s.name AS sku_name,
      SUM(sle.quantity)::text AS shipped_quantity
    FROM stock_ledger_entries sle
    INNER JOIN skus s ON s.warehouse_id = sle.warehouse_id AND s.id = sle.sku_id
    WHERE sle.warehouse_id = ${warehouseId}
      AND sle.movement_kind = 'dispatch'
      AND sle.to_location_type = 'shipped'
      AND sle.created_at >= ${options.fromUtc}
      AND sle.created_at <= ${options.toUtc}
      AND s.is_active = TRUE
      AND s.base_uom = ${options.baseUom}
    GROUP BY s.id, s.sku_code, s.name
    HAVING SUM(sle.quantity) > 0
    ORDER BY SUM(sle.quantity) DESC, s.sku_code ASC
  `);

  return result.rows.map((row) => ({
    skuId: row.sku_id,
    skuCode: row.sku_code,
    skuName: row.sku_name,
    shippedQuantity: Number(row.shipped_quantity),
  }));
}

export async function getDeadStockCandidateLots(
  warehouseId: string,
  options: {
    readonly thresholdFromUtc: Date;
    readonly thresholdToUtc: Date;
  },
): Promise<readonly DeadStockCandidateRow[]> {
  const database = getDatabase();
  const result = await database.execute<{
    sku_id: string;
    sku_code: string;
    sku_name: string;
    base_uom: string;
    batch_id: string | null;
    batch_code: string | null;
    bin_id: string;
    canonical_address: string;
    quantity_on_hand: string;
    earliest_receipt_at: string | Date;
    is_batch_hold: boolean;
    expiry_date: string | null;
    had_outbound_in_window: boolean;
  }>(sql`
    -- Single-pass CTE avoids a correlated EXISTS scan of stock_ledger_entries per storage lot.
    WITH shipped_lots AS (
      SELECT DISTINCT sle.sku_id, sle.batch_id
      FROM stock_ledger_entries sle
      WHERE sle.warehouse_id = ${warehouseId}
        AND sle.movement_kind = 'dispatch'
        AND sle.to_location_type = 'shipped'
        AND sle.created_at >= ${options.thresholdFromUtc}
        AND sle.created_at <= ${options.thresholdToUtc}
    ),
    shipped_unbatched_skus AS (
      SELECT sku_id
      FROM shipped_lots
      WHERE batch_id IS NULL
    ),
    shipped_batched_lots AS (
      SELECT sku_id, batch_id
      FROM shipped_lots
      WHERE batch_id IS NOT NULL
    )
    SELECT
      s.id AS sku_id,
      s.sku_code,
      s.name AS sku_name,
      s.base_uom,
      sq.batch_id,
      bt.batch_number AS batch_code,
      b.id AS bin_id,
      b.canonical_address,
      sq.quantity_on_hand::text AS quantity_on_hand,
      sq.earliest_receipt_at,
      COALESCE(bt.is_held, FALSE) AS is_batch_hold,
      bt.expiry_date::text AS expiry_date,
      CASE
        WHEN sq.batch_id IS NULL THEN (su.sku_id IS NOT NULL)
        ELSE (sb.sku_id IS NOT NULL)
      END AS had_outbound_in_window
    FROM stock_quants sq
    INNER JOIN skus s ON s.warehouse_id = sq.warehouse_id AND s.id = sq.sku_id
    INNER JOIN bins b ON b.warehouse_id = sq.warehouse_id AND b.id = sq.location_id
    INNER JOIN zones z ON z.warehouse_id = b.warehouse_id AND z.id = b.zone_id
    LEFT JOIN batches bt ON bt.warehouse_id = sq.warehouse_id AND bt.id = sq.batch_id
    LEFT JOIN shipped_unbatched_skus su
      ON sq.batch_id IS NULL
     AND su.sku_id = sq.sku_id
    LEFT JOIN shipped_batched_lots sb
      ON sq.batch_id IS NOT NULL
     AND sb.sku_id = sq.sku_id
     AND sb.batch_id = sq.batch_id
    WHERE sq.warehouse_id = ${warehouseId}
      AND sq.location_type = 'bin'
      AND sq.quality_status = 'good'
      AND sq.quantity_on_hand > 0
      AND sq.earliest_receipt_at IS NOT NULL
      AND s.is_active = TRUE
      AND b.is_active = TRUE
      AND z.zone_type = 'storage'
  `);

  return result.rows.map((row) => ({
    skuId: row.sku_id,
    skuCode: row.sku_code,
    skuName: row.sku_name,
    baseUom: row.base_uom,
    batchId: row.batch_id,
    batchCode: row.batch_code,
    binId: row.bin_id,
    canonicalAddress: row.canonical_address,
    quantityOnHand: Number(row.quantity_on_hand),
    earliestReceiptAt:
      row.earliest_receipt_at instanceof Date
        ? row.earliest_receipt_at
        : new Date(row.earliest_receipt_at),
    isBatchHold: Boolean(row.is_batch_hold),
    expiryDate: row.expiry_date,
    hadOutboundInWindow: Boolean(row.had_outbound_in_window),
  }));
}

export async function getDailyExternalFlowBuckets(
  warehouseId: string,
  options: {
    readonly baseUom: string;
    readonly timezone: string;
    readonly fromUtc: Date;
    readonly toUtc: Date;
  },
): Promise<readonly DailyExternalFlowRow[]> {
  const database = getDatabase();
  const result = await database.execute<{
    day: string;
    inbound_quantity: string;
    outbound_quantity: string;
    return_to_supplier_quantity: string;
  }>(sql`
    SELECT
      to_char(sle.created_at AT TIME ZONE ${options.timezone}, 'YYYY-MM-DD') AS day,
      SUM(CASE WHEN sle.movement_kind = 'receipt' AND sle.from_location_type = 'external_supplier' THEN sle.quantity ELSE 0 END)::text AS inbound_quantity,
      SUM(CASE WHEN sle.movement_kind = 'dispatch' AND sle.to_location_type = 'shipped' THEN sle.quantity ELSE 0 END)::text AS outbound_quantity,
      SUM(CASE WHEN sle.to_location_type = 'external_supplier' AND sle.reason_code = 'quarantine_return_to_supplier' THEN sle.quantity ELSE 0 END)::text AS return_to_supplier_quantity
    FROM stock_ledger_entries sle
    INNER JOIN skus s ON s.warehouse_id = sle.warehouse_id AND s.id = sle.sku_id
    WHERE sle.warehouse_id = ${warehouseId}
      AND sle.created_at >= ${options.fromUtc}
      AND sle.created_at <= ${options.toUtc}
      AND s.base_uom = ${options.baseUom}
      AND sle.movement_kind IN ('receipt', 'dispatch', 'adjustment')
      AND (sle.reason_code IS NULL OR sle.reason_code <> 'opening_balance')
    GROUP BY 1
    ORDER BY 1 ASC
  `);

  return result.rows.map((row) => ({
    day: row.day,
    inboundQuantity: Number(row.inbound_quantity),
    outboundQuantity: Number(row.outbound_quantity),
    returnToSupplierQuantity: Number(row.return_to_supplier_quantity),
  }));
}

export async function getAdjustmentReasonTotals(
  warehouseId: string,
  options: {
    readonly baseUom: string;
    readonly fromUtc: Date;
    readonly toUtc: Date;
  },
): Promise<readonly AdjustmentReasonTotalRow[]> {
  const database = getDatabase();
  const result = await database.execute<{
    reason_code: string;
    movement_kind: string;
    is_loss: boolean;
    quantity: string;
  }>(sql`
    SELECT
      COALESCE(sle.reason_code, 'other') AS reason_code,
      sle.movement_kind,
      (sle.to_location_type = 'lost_and_found') AS is_loss,
      SUM(sle.quantity)::text AS quantity
    FROM stock_ledger_entries sle
    INNER JOIN skus s ON s.warehouse_id = sle.warehouse_id AND s.id = sle.sku_id
    WHERE sle.warehouse_id = ${warehouseId}
      AND sle.movement_kind = 'adjustment'
      AND (sle.from_location_type = 'lost_and_found' OR sle.to_location_type = 'lost_and_found')
      AND sle.created_at >= ${options.fromUtc}
      AND sle.created_at <= ${options.toUtc}
      AND s.base_uom = ${options.baseUom}
    GROUP BY 1, 2, 3
    ORDER BY 1 ASC
  `);

  return result.rows.map((row) => ({
    reasonCode: row.reason_code,
    movementKind: row.movement_kind,
    isLoss: Boolean(row.is_loss),
    quantity: Number(row.quantity),
  }));
}

export async function getUserCartItemCount(warehouseId: string, userId: string): Promise<number> {
  const database = getDatabase();
  const result = await database.execute<{ total_quantity: string }>(sql`
    SELECT COALESCE(SUM(quantity_on_hand), 0)::text AS total_quantity
    FROM stock_quants
    WHERE warehouse_id = ${warehouseId}
      AND location_type = 'cart_user'
      AND location_id = ${userId}
      AND quantity_on_hand > 0
  `);
  return Number(result.rows[0]?.total_quantity ?? 0);
}
