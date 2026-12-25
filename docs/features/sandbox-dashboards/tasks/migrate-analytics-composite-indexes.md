---
id: T3
title: "Promote migration 03 (4 composite analytics indexes)"
layer: "migration"
deps: ["T2"]
blocks: ["T8", "T12", "T20"]
acs: ["AC-08", "AC-09", "AC-10", "AC-13", "AC-15", "AC-16", "AC-17"]
files_hint: ["docs/features/sandbox-dashboards/migrations/03_create_analytics_composite_indexes.up.sql", "docs/features/sandbox-dashboards/migrations/03_create_analytics_composite_indexes.down.sql"]
owner: "Nazarii Lesniak"
estimate: "S"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T3 — Promote migration 03 (4 composite analytics indexes)

## Place in the sequence

- **Blocked by:** T2 — Promote migration 02 · **Blocks:** T8 — Add inventory analytics facade, T12 — Implement analytics use-cases, T20 — Verify integration, benchmark, and E2E · **Wave:** 3 (final migration in `T1 → T2 → T3`).
- **Lane:** `layer: migration` (promoted to `migrations/0053_create_analytics_composite_indexes.{up,down}.sql`).

## Why (user story)

> **As a** Warehouse Manager / Supervisor or System Administrator
> **I want** to review inbound-versus-outbound flow trends in the warehouse's configured time zone, separated `Checker` discrepancy and distinct `Short-Pick` `Freeze Hold` counts, accurate cycle-count match rates, and `Reason Code`-separated write-offs and surpluses using manual refresh (without constant background polling)
> **So that** I can verify operational health, shrinkage, and audit performance accurately without double-counting internal moves, opening-balance seeds, or superseded recounts.
>
> — `spec.md §4, US-05, verbatim` · full text: [spec.md](../spec.md)

This task adds the four targeted composite indexes backing Operational Overview (`≤ 250 ms` p95) and 90-day Analytical Dashboard reads (`≤ 600 ms` p95) over the `100` `Bin` / `200` `SKU` / `10,000` ledger benchmark.

## Inlined context

> `idx_stock_ledger_entries_warehouse_from_location` and `idx_stock_ledger_entries_warehouse_to_location` are partial indexes with `WHERE from_location_id IS NOT NULL` / `WHERE to_location_id IS NOT NULL`. External boundary movements (`external_supplier`, `shipped`, `lost_and_found`) have `NULL` location IDs by `CHECK` constraint, so boundary queries would scan all warehouse ledger rows.
>
> — `data-model.md §Entities, stock_ledger_entries, abridged` · full text: [data-model.md](../data-model.md)

> Operational Overview summary read p95 `≤ 250 ms` ... Analytical Dashboard 90-day read p95 `≤ 600 ms` against `100` active `Bin`s, `200` active `SKU`s, and `10,000` 90-day `Stock Ledger` entries.
>
> — `sad.md §10, QG-3, abridged` · full text: [sad.md](../sad.md)

> **Hard rule:** Zero speculative indexes — every index maps directly to a `sad.md` §6 runtime flow and `spec.md` §5 AC.
>
> — `data-model.md §Indexes, verbatim` · full text: [data-model.md](../data-model.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [data-model.md](../data-model.md)) and follow it. Do not guess.

## Data delta

Staged pair: `docs/features/sandbox-dashboards/migrations/03_create_analytics_composite_indexes.up.sql` / `.down.sql` (promoted to live `migrations/0053_create_analytics_composite_indexes.{up,down}.sql`). Zero column changes.

| Index | Table | Columns / Predicate | Change |
|---|---|---|---|
| `idx_stock_ledger_entries_warehouse_movement_created` | `stock_ledger_entries` | `(warehouse_id, movement_kind, created_at DESC, sku_id)` | added |
| `idx_warehouse_tasks_warehouse_type_status_completed` | `warehouse_tasks` | `(warehouse_id, task_type, status, completed_at DESC)` | added |
| `idx_bin_freeze_holds_warehouse_origin_placed` | `bin_freeze_holds` | `(warehouse_id, hold_origin, placed_at DESC)` | added |
| `idx_outbound_orders_warehouse_shipped_at` | `outbound_orders` | `(warehouse_id, shipped_at DESC) WHERE status = 'shipped' AND shipped_at IS NOT NULL` | added |

— `data-model.md §Indexes, composite analytics indexes, abridged` · full text: [data-model.md](../data-model.md)

## API contract

Internal — no API surface.

## Acceptance criteria

### AC-08 — happy path

> **Given** a member holds active role `Warehouse Manager / Supervisor` or `System Administrator` in a warehouse
> **When** the member opens Operational Overview
> **Then** the system shows live active task counts grouped by task type and status, `ASN` and `Outbound Order` document progress counts, stocked active `SKU` and `Bin` summary counts, frozen `Bin` count (including `Short-Pick` freeze counts and reasons), outbound shortage alerts, pending `Discrepancy Adjustment` count, a `Sandbox Warehouse` age notice once the most recent seed exceeds the fixed system age threshold (default 14 days, showing the `Sandbox Reset` shortcut strictly to the `Warehouse Owner` while viewing as `Warehouse Manager / Supervisor` or `System Administrator`—never cluttering floor or `Inventory Auditor` views), and quick actions strictly limited to commands the active role is permitted to run (so `System Administrator` does not see supervisor-only approval, freeze, or campaign launch actions, and `Warehouse Manager / Supervisor` does not see admin-only staff or settings actions).
>
> — `spec.md §5, AC-08, verbatim` · full text: [spec.md](../spec.md)

### AC-09 — happy path

> **Given** a member holds active floor or operator role `WMS Operator / Dispatcher`, `Receiver`, `Picker / Storekeeper`, `Checker`, `Packer`, or `Loader / Shipper`
> **When** the member opens Operational Overview on mobile or desktop
> **Then** the system omits restricted management stock metrics server-side (not merely hiding them in the interface) and returns only each role's actionable queue counts, their current active assigned task or virtual cart status matching the `Active Task/Cart Banner`, and direct shortcuts to resume work: `WMS Operator / Dispatcher` (`Draft`/`Expected`/`Discrepancy` `ASN`s, `New`/`Allocated` `Outbound Order`s, unassigned tasks), `Receiver` (`Expected`/`In Receiving` `ASN`s, dock tasks), `Picker / Storekeeper` (open `Putaway Task`s, `Putback Task`s, pick tasks, `Needs Target Bin` count), `Checker` (`Picked` orders awaiting verification), `Packer` (`Checked` orders awaiting packing), and `Loader / Shipper` (`Packed` orders awaiting loading and dispatch).
>
> — `spec.md §5, AC-09, verbatim` · full text: [spec.md](../spec.md)

### AC-10 — domain invariant

> **Given** a member holds active role `Inventory Auditor`
> **When** the member opens Operational Overview
> **Then** the system enforces blind-count secrecy by hiding expected stock balances, `SKU` lists, pending `Discrepancy Adjustment` counts, `Short-Pick` freeze counts or reasons, and outbound shortage alerts, displaying only generic personal `Blind Recount Task` queue counts and active recount status.
>
> — `spec.md §5, AC-10, verbatim` · full text: [spec.md](../spec.md)

### AC-13 — happy path

> **Given** an authorized `Warehouse Manager / Supervisor` or `System Administrator` views `ABC Classification` with dispatched outbound history across one or more `Base UoM` families
> **When** the actor selects a period (`7`, `30`, or `90` days) and a `Base UoM` filter (defaulting to the `Base UoM` with the highest active `SKU` count, breaking ties alphabetically by `Base UoM` code)
> **Then** the system calculates net dispatched outbound volume (total quantities dispatched to `shipped`, excluding cancelled-before-dispatch orders and supplier returns) strictly within that single `Base UoM` using calendar days in the warehouse's configured time zone, includes only active `SKU`s with strictly positive dispatched volume in the ranked table (displaying the count of zero-volume active `SKU`s separately and excluding deactivated `SKU`s), assigns `A` up to the first `SKU` crossing 80% cumulative volume, `B` up to the first `SKU` crossing 95%, and `C` for the remainder (breaking ties deterministically by `SKU` code), and never adds incompatible units such as grams and pieces together.
>
> — `spec.md §5, AC-13, verbatim` · full text: [spec.md](../spec.md)

### AC-15 — happy path

> **Given** a warehouse holds both newly received stock and older slow-moving stock, plus some lots under `Batch Hold` or past expiry
> **When** an authorized `Warehouse Manager / Supervisor` or `System Administrator` views `Dead Stock` at a `30`, `60`, or `90`-day threshold
> **Then** the system evaluates `good` `Storage` stock per `(SKU, Batch, Storage Bin)` balance (using the lot's earliest recorded receipt-to-warehouse timestamp, unaffected by internal moves or putaway), selects only lots whose age meets or exceeds the chosen threshold and whose exact `(SKU, Batch)` (or unbatched `SKU`) recorded zero dispatched outbound movement during that threshold window (never flagging freshly received stock), and presents `Batch Hold` and expired lots in a separate visually badged section excluded from the headline actionable `Dead Stock` count.
>
> — `spec.md §5, AC-15, verbatim` · full text: [spec.md](../spec.md)

### AC-16 — happy path

> **Given** a warehouse has external supplier receipts, customer dispatches, `Quarantine` supplier returns, internal moves, putaways, picks, putbacks, and same-`Bin` quality conversions across the selected period
> **When** an authorized `Warehouse Manager / Supervisor` or `System Administrator` loads the Analytical Dashboard, changes filters, or presses manual refresh
> **Then** the system displays inbound-versus-outbound movement trends strictly within the selected single `Base UoM` family (matching `ABC Classification` so incompatible units are never summed together) in daily calendar buckets in the warehouse's configured time zone—including zero-activity days and the current partial day as a continuous axis—counting only external supplier receipts as inbound (excluding opening-balance seeds) and customer dispatches as outbound, reporting `Return to Supplier` outflows from `Quarantine` as a separate counter or series (never netted from inbound or merged into customer dispatches), excluding internal transfers and same-`Bin` quality conversions, and updating only on visit, filter change, or manual refresh with no automatic 9-second background polling.
>
> — `spec.md §5, AC-16, verbatim` · full text: [spec.md](../spec.md)

### AC-17 — happy path

> **Given** a warehouse has `Checker` packing discrepancies, `Short-Pick` `Freeze Hold`s, completed `Blind Recount Task`s, cancelled or rejected recount attempts, pending reviews, opening-balance seeds, `Quarantine` write-offs, and `lost and found` adjustments
> **When** an authorized `Warehouse Manager / Supervisor` or `System Administrator` inspects quality exceptions, cycle-count accuracy, and shrinkage on the Analytical Dashboard
> **Then** the system reports `Checker` discrepancies (counted per recorded discrepancy line during the selected period) separately from distinct `Short-Pick` `Freeze Hold` events created during the selected period (both active and already resolved, noting that repeat `Short-Pick` events on an already-frozen `Bin` are not double-counted); computes cycle-count accuracy as the percentage of completed `Blind Recount Task`s in the period with zero variance and zero `Unmatched Finding`s (treating any `Unmatched Finding` as inaccurate, excluding cancelled and superseded rejected attempts, and showing pending reviews separately); separates `lost and found` entries strictly by `Reason Code` so opening-balance seeds are excluded from shrinkage, includes `Quarantine` `Write-off / Scrap` in total write-off shrinkage as its own broken-out line, and displays surpluses separately rather than netting them against write-offs; and renders the corresponding self-approval audit badge beside each self-approved record and summary count for both `Sandbox Warehouse` self-approvals and sole-supervisor `Custom Warehouse` self-approvals.
>
> — `spec.md §5, AC-17, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Copy staged `03_create_analytics_composite_indexes.{up,down}.sql` to live `migrations/0053_create_analytics_composite_indexes.{up,down}.sql`.
- [ ] Run migration up → down → up against PostgreSQL 18 and confirm all 4 indexes appear in `pg_indexes` on up and drop cleanly on down.
- [ ] Check whether existing Drizzle schema files require mirroring these indexes (add only if matching existing repo convention; keep column definitions untouched).

## Edge cases

| Case | Behaviour |
|---|---|
| Re-running `.up.sql` on an already-migrated schema | Idempotent (`CREATE INDEX IF NOT EXISTS`). |
| Rollback runs on populated tables | `DROP INDEX IF EXISTS` drops all 4 indexes cleanly without touching rows. |

## Definition of Done

- [ ] Staged migration `03` promoted to `migrations/0053_create_analytics_composite_indexes.{up,down}.sql` and applies/reverts cleanly.
- [ ] All 4 indexes verified in `pg_indexes` matching exact column orders and partial predicate.
- [ ] Every Hard Rule inlined above still holds.
- [ ] `pnpm lint` + TypeScript typecheck clean.
