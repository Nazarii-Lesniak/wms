---
id: T8
title: "Add indexed read-only analytics projection facade to @/modules/inventory"
layer: "infra"
deps: ["T3"]
blocks: ["T12"]
acs: ["AC-08", "AC-12", "AC-13", "AC-14", "AC-15", "AC-16", "AC-17"]
files_hint: ["src/modules/inventory/infrastructure/analytics-queries.ts", "src/modules/inventory/index.ts"]
owner: "Nazarii Lesniak"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T8 — Add indexed read-only `analytics` projection facade to `@/modules/inventory`

## Place in the sequence

- **Blocked by:** T3 — Promote migration 03 · **Blocks:** T12 — Implement analytics use-cases · **Wave:** 4 (runs once migration `0053` indexes exist).
- **Lane:** Shares `src/modules/inventory/index.ts` with T7 (serialized).

## Why (user story)

> **As a** Warehouse Manager / Supervisor or System Administrator
> **I want** to inspect `Fill Rate` per `Storage` `Zone` (including active `Soft Freeze` counts), unit-family-isolated `ABC Classification` over `7`, `30`, or `90` days, and age-gated `Dead Stock` at a `30`, `60`, or `90`-day threshold (distinguishing `Batch Hold` and expired lots)
> **So that** I can optimize slotting, spot slow-moving inventory honestly without distorting units or flagging fresh arrivals, and understand space utilization across the warehouse.
>
> — `spec.md §4, US-04, verbatim` · full text: [spec.md](../spec.md)

This task adds bounded, SQL-aggregated read-only projections over `stock_quants` and `stock_ledger_entries` (using migration `0053`'s composite indexes) inside `src/modules/inventory` so `analytics` never touches `@/shared/db/schema/inventory`.

## Inlined context

> Expose narrow, typed facade functions on `@/modules/inventory` — Add read-only indexed analytics query functions (consumed by `analytics`) ... to `src/modules/inventory/index.ts`.
>
> — `adr/0004-access-inventory-via-typed-facade-for-sandbox-and-analytics.md §Considered options & Decision outcome, abridged` · full text: [ADR-0004](../adr/0004-access-inventory-via-typed-facade-for-sandbox-and-analytics.md)

> Operational Overview summary read p95 `≤ 250 ms` ... Analytical Dashboard 90-day read p95 `≤ 600 ms` against `100` active `Bin`s, `200` active `SKU`s, and `10,000` 90-day `Stock Ledger` entries.
>
> — `sad.md §10, QG-3, abridged` · full text: [sad.md](../sad.md)

> **Hard rule:** Aggregate in PostgreSQL (never load raw 90-day ledger rows into JS memory — `ADR-0004` rejected option 2); never opt authenticated or `warehouse_id`-scoped reads into `use cache`.
>
> — `adr/0004-access-inventory-via-typed-facade-for-sandbox-and-analytics.md & AGENTS.md, abridged` · full text: [ADR-0004](../adr/0004-access-inventory-via-typed-facade-for-sandbox-and-analytics.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [data-model.md](../data-model.md) · [ADR-0004](../adr/0004-access-inventory-via-typed-facade-for-sandbox-and-analytics.md)) and follow it. Do not guess.

## Data delta

Read-only queries over existing `stock_quants` and `stock_ledger_entries` (using `idx_stock_ledger_entries_warehouse_movement_created` from `T3`). No schema changes.

— `data-model.md §Indexes, idx_stock_ledger_entries_warehouse_movement_created, abridged` · full text: [data-model.md](../data-model.md)

## API contract

Internal — typed read-only exports on `@/modules/inventory`:
- `getOverviewStockSummary(warehouseId)` (stocked active `SKU` count, occupied `Storage` `Bin` count, `quarantine` lot count).
- `getEarliestLedgerEntryAt(warehouseId)` (for `history.earliestRecordAt`).
- `getStorageBinPositiveStockIds(warehouseId)` (positive summed on-hand `bin_id`s across any `Quality Status`).
- `getDispatchedVolumeBySku(warehouseId, { baseUom, fromUtc, toUtc })` (excludes cancelled-before-dispatch and supplier returns).
- `getDeadStockCandidateLots(warehouseId, { thresholdFromUtc, thresholdToUtc })` (`good` `Storage` `(sku, batch, bin)` with earliest receipt timestamp + dispatch-presence flag).
- `getDailyExternalFlowBuckets(warehouseId, { baseUom, timezone, fromUtc, toUtc })` (`receipt`, `dispatch`, separate `quarantine_return_to_supplier`; excludes `opening_balance`, internal transfers, same-`Bin` conversions).
- `getAdjustmentReasonTotals(warehouseId, { baseUom, fromUtc, toUtc })` (grouped strictly by `reason_code` and sign).

## Acceptance criteria

### AC-08 — happy path

> **Given** a member holds active role `Warehouse Manager / Supervisor` or `System Administrator` in a warehouse
> **When** the member opens Operational Overview
> **Then** the system shows live active task counts grouped by task type and status, `ASN` and `Outbound Order` document progress counts, stocked active `SKU` and `Bin` summary counts, frozen `Bin` count (including `Short-Pick` freeze counts and reasons), outbound shortage alerts, pending `Discrepancy Adjustment` count, a `Sandbox Warehouse` age notice once the most recent seed exceeds the fixed system age threshold (default 14 days, showing the `Sandbox Reset` shortcut strictly to the `Warehouse Owner` while viewing as `Warehouse Manager / Supervisor` or `System Administrator`—never cluttering floor or `Inventory Auditor` views), and quick actions strictly limited to commands the active role is permitted to run (so `System Administrator` does not see supervisor-only approval, freeze, or campaign launch actions, and `Warehouse Manager / Supervisor` does not see admin-only staff or settings actions).
>
> — `spec.md §5, AC-08, verbatim` · full text: [spec.md](../spec.md)

### AC-12 — happy path

> **Given** an authorized `Warehouse Manager / Supervisor` or `System Administrator` opens the Analytical Dashboard
> **When** the actor views space utilization with default or selected period (`7`, `30`, or `90` days; default `30`) and `Dead Stock` threshold (`30`, `60`, or `90` days; default `30`)
> **Then** the system displays `Fill Rate` as the percentage of active `Storage` `Bin`s holding summed positive on-hand stock across any `Quality Status` (`good`, `defect`, or `quarantine`) broken down by `Storage` `Zone` (excluding non-`Storage` `Zone`s and zero-balance records; showing empty `Storage` `Zone`s with zero active `Bin`s explicitly as no-capacity dash rather than `0%` or omitting them) alongside the count of active `Storage` `Bin`s currently under `Soft Freeze`.
>
> — `spec.md §5, AC-12, verbatim` · full text: [spec.md](../spec.md)

### AC-13 — happy path

> **Given** an authorized `Warehouse Manager / Supervisor` or `System Administrator` views `ABC Classification` with dispatched outbound history across one or more `Base UoM` families
> **When** the actor selects a period (`7`, `30`, or `90` days) and a `Base UoM` filter (defaulting to the `Base UoM` with the highest active `SKU` count, breaking ties alphabetically by `Base UoM` code)
> **Then** the system calculates net dispatched outbound volume (total quantities dispatched to `shipped`, excluding cancelled-before-dispatch orders and supplier returns) strictly within that single `Base UoM` using calendar days in the warehouse's configured time zone, includes only active `SKU`s with strictly positive dispatched volume in the ranked table (displaying the count of zero-volume active `SKU`s separately and excluding deactivated `SKU`s), assigns `A` up to the first `SKU` crossing 80% cumulative volume, `B` up to the first `SKU` crossing 95%, and `C` for the remainder (breaking ties deterministically by `SKU` code), and never adds incompatible units such as grams and pieces together.
>
> — `spec.md §5, AC-13, verbatim` · full text: [spec.md](../spec.md)

### AC-14 — error

> **Given** the selected period (`7`, `30`, or `90` days) or `Base UoM` has zero dispatched outbound movements, or the warehouse's recorded history is shorter than the selected period (`7`, `30`, or `90` days) or `Dead Stock` threshold (`30`, `60`, or `90` days)
> **When** the actor views `ABC Classification`, flow trends, or `Dead Stock`
> **Then** the system explains clearly that no shipped volume exists for the selected filter (never displaying invalid percentages or broken charts) and states how many days of history are currently recorded—measured in calendar days in the warehouse's configured time zone from the earliest recorded `Stock Ledger` entry (or the warehouse creation date when zero entries exist)—when the selected window exceeds the recorded history span.
>
> — `spec.md §5, AC-14, verbatim` · full text: [spec.md](../spec.md)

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

- [ ] Inspect exact `movement_kind` and `reason_code` literals in `src/shared/db/schema/inventory.ts`.
- [ ] Create `src/modules/inventory/infrastructure/analytics-queries.ts` using parameterized SQL aggregations and timezone conversion (`AT TIME ZONE`).
- [ ] Export the 7 typed projection functions from `src/modules/inventory/index.ts`.
- [ ] Add query tests confirming `opening_balance`, internal transfers, and same-`Bin` quality conversions never pollute flow trends or shrinkage.

## Edge cases

| Case | Behaviour |
|---|---|
| Warehouse has zero `stock_ledger_entries` | `getEarliestLedgerEntryAt` returns `null` (caller falls back to `warehouses.created_at`). |
| Unbatched `SKU` vs batched `SKU` in `Dead Stock` | Dispatch exclusion matches `(sku_id, batch_id)` strictly via `IS NOT DISTINCT FROM` so dispatching Batch A does not hide dead Batch B. |
| Same-`Bin` `good -> defect` conversion | Excluded from daily external flow totals. |

## Definition of Done

- [ ] All 7 read-only query helpers exported from `@/modules/inventory` with zero Biome boundary violations.
- [ ] Queries filter strictly by `warehouse_id` and single `base_uom` where applicable, matching `AC-12`–`AC-17`.
- [ ] Every Hard Rule inlined above still holds.
- [ ] `pnpm lint` + TypeScript typecheck clean.
