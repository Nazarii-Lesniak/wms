---
id: T1
title: "Promote outbound-fulfillment SQL migrations and Drizzle schemas"
layer: "migration"
deps: []
blocks: ["T4", "T5"]
acs: ["AC-01", "AC-03", "AC-05", "AC-08", "AC-09", "AC-11", "AC-13"]
files_hint:
  - "docs/features/outbound-fulfillment/migrations/01_alter_auth_rate_limits_add_outbound_scope.up.sql"
  - "docs/features/outbound-fulfillment/migrations/01_alter_auth_rate_limits_add_outbound_scope.down.sql"
  - "docs/features/outbound-fulfillment/migrations/02_alter_stock_ledger_entries_add_outbound_reasons.up.sql"
  - "docs/features/outbound-fulfillment/migrations/02_alter_stock_ledger_entries_add_outbound_reasons.down.sql"
  - "docs/features/outbound-fulfillment/migrations/03_create_outbound_orders.up.sql"
  - "docs/features/outbound-fulfillment/migrations/03_create_outbound_orders.down.sql"
  - "docs/features/outbound-fulfillment/migrations/04_create_outbound_order_lines.up.sql"
  - "docs/features/outbound-fulfillment/migrations/04_create_outbound_order_lines.down.sql"
  - "docs/features/outbound-fulfillment/migrations/05_create_outbound_order_allocations.up.sql"
  - "docs/features/outbound-fulfillment/migrations/05_create_outbound_order_allocations.down.sql"
  - "docs/features/outbound-fulfillment/migrations/06_create_outbound_shipping_parcels.up.sql"
  - "docs/features/outbound-fulfillment/migrations/06_create_outbound_shipping_parcels.down.sql"
  - "docs/features/outbound-fulfillment/migrations/07_create_outbound_shipping_parcel_items.up.sql"
  - "docs/features/outbound-fulfillment/migrations/07_create_outbound_shipping_parcel_items.down.sql"
  - "docs/features/outbound-fulfillment/migrations/08_create_outbound_discrepancies.up.sql"
  - "docs/features/outbound-fulfillment/migrations/08_create_outbound_discrepancies.down.sql"
  - "docs/features/outbound-fulfillment/migrations/09_alter_warehouse_tasks_for_outbound.up.sql"
  - "docs/features/outbound-fulfillment/migrations/09_alter_warehouse_tasks_for_outbound.down.sql"
  - "src/shared/db/schema/auth.ts"
  - "src/shared/db/schema/inventory.ts"
  - "src/shared/db/schema/tasks.ts"
  - "src/shared/db/schema/outbound.ts"
  - "src/shared/db/schema/outbound.test.ts"
  - "src/shared/db/schema/index.ts"
owner: "Backend Lead"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T1 — Promote outbound-fulfillment SQL migrations and Drizzle schemas

## Place in the sequence

- **Blocked by:** none · **Blocks:** `T4 — Extend cross-module facades`, `T5 — Build outbound & tasks repositories` · **Wave:** 1 (parallel with `T2` domain and `T3` shared labels).
- **Lane:** serialized migration lane (`layer: migration`).

## Why (user story)

> **As a** WMS Operator / Dispatcher
> **I want** to create a `New` `Outbound Order` for an active `Partner` (`customer` or `both`) with one or more `SKU` lines (in integer `Base UoM` or valid active `SKU Packaging` multiples), edit or delete it while in `New`, run all-or-nothing 100% `FEFO / FIFO Allocation` (`New -> Allocated`), or cancel a pre-pick order (`New` or `Allocated` to `Cancelled`) releasing allocations immediately
> **So that** customer orders enter floor execution only when full sellable stock is reserved and pre-pick cancellations free shelf inventory cleanly without creating unnecessary floor work.
>
> — `spec.md §4, US-01, verbatim` · full text: [spec.md](../spec.md)

This task promotes the 9 staged PostgreSQL 18 migrations (`01`..`09` -> `0034`..`0042`) and mirrors every table, constraint, and index in Drizzle ORM schemas.

## Inlined context

> `stock_quants` remains aggregate per `(warehouse_id, location_type, location_id, sku_id, batch_id, quality_status)` while `outbound` owns explicit per-order allocation and bound transit holding rows across `Storage`, `cart_user_<id>`, `Packing`, and `Expedition`.
>
> — `sad.md §4, pillar 3 / ADR-0003, abridged` · full text: [ADR-0003](../adr/0003-track-per-order-bound-transit-in-outbound-with-aggregate-bin-allocations.md)

> Extend existing `warehouse_tasks` with `task_type IN ('putaway','pick','putback','blind_recount')`, `status IN ('open','in_progress','bound_pending','completed','cancelled')`, `is_vip`, `outbound_order_id`, and partial unique index `uq_warehouse_tasks_open_blind_recount_per_bin`.
>
> — `sad.md §4, pillar 4 / ADR-0004, abridged` · full text: [ADR-0004](../adr/0004-extend-unified-warehouse-tasks-for-pick-putback-and-blind-recount.md)

> **Hard rule:** Paired raw SQL migrations (`NNNN_<verb>_<entity>.{up,down}.sql`) applied transactionally via `src/shared/db/migrate.ts`; app-generated RFC 9562 UUIDv7 PKs; non-abbreviated `snake_case`; zero business-logic triggers.
>
> — `sad.md §2, Conventions, abridged` · full text: [sad.md](../sad.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [data-model.md](../data-model.md) · [adr/](../adr/)) and follow it. Do not guess.

## Data delta

| Staged pair (promote to `0034`..`0042`) | Target table | Change |
|---|---|---|
| `01_alter_auth_rate_limits_add_outbound_scope` | `auth_rate_limits` | Widen `chk_auth_rate_limits_scope` with `'outbound_write'` |
| `02_alter_stock_ledger_entries_add_outbound_reasons` | `stock_ledger_entries` | Widen `chk_stock_ledger_entries_reason_code` with 6 outbound codes |
| `03_create_outbound_orders` | `outbound_orders` | Added aggregate root + orthogonal hold & reason-code `CHECK`s + 11 indexes |
| `04_create_outbound_order_lines` | `outbound_order_lines` | Added with `UNIQUE (warehouse_id, outbound_order_id, sku_id)` |
| `05_create_outbound_order_allocations` | `outbound_order_allocations` | Added per-order shelf & transit holdings + oldest-first location index |
| `06_create_outbound_shipping_parcels` | `outbound_shipping_parcels` | Added flat `1/N..N/N` parcels + `UNIQUE (warehouse_id, parcel_barcode)` |
| `07_create_outbound_shipping_parcel_items` | `outbound_shipping_parcel_items` | Added parcel item breakdown + `UNIQUE NULLS NOT DISTINCT` |
| `08_create_outbound_discrepancies` | `outbound_discrepancies` | Added `Checker` shortage/damage records + resolution audit |
| `09_alter_warehouse_tasks_for_outbound` | `warehouse_tasks` | Added `outbound_order_id`, `is_vip`, nullable `source_bin_id`/`sku_id`/`quantity`, 4 indexes |

— `data-model.md §Entities & §Indexes, abridged` · full text: [data-model.md](../data-model.md)

## API contract

Internal — no API surface.

## Acceptance criteria

### AC-01 — happy
> **Given** an authorized WMS Operator / Dispatcher is working in an active warehouse with an active customer Partner (tagged `customer` or `both`) and active catalog SKU items with sufficient `Available Stock` in active unfrozen `Storage` Bin locations
> **When** the WMS Operator / Dispatcher creates a `New` `Outbound Order` with one or more SKU lines (specified in integer `Base UoM` or valid active `SKU Packaging` multiples), edits or removes it while in `New`, executes all-or-nothing 100% `FEFO / FIFO Allocation` (`New` to `Allocated`), or cancels a pre-pick order (`New` or `Allocated` to `Cancelled`)
> **Then** the system persists the `Outbound Order` within that warehouse, reserves 100% of every line's requested quantity through the single-owner inventory boundary bound explicitly to that order, spawns one open single-order picking task in the shared queue upon `Allocated`, and on pre-pick cancellation atomically releases all shelf allocations back to `Available Stock` without spawning any `Putback Task`.
>
> — `spec.md §5, AC-01, verbatim` · full text: [spec.md](../spec.md)

### AC-05 — happy
> **Given** an authorized Picker / Storekeeper is executing an `In Picking` task and discovers a `Short-Pick` where the physical quantity in the allocated `Storage` Bin is lower than the allocated quantity
> **When** the Picker / Storekeeper records the actual physical quantity found (zero or a positive integer below the allocated quantity) and triggers `Short-Pick`
> **Then** the system atomically transfers any positive found quantity into `cart_user_<id>` (preserving the order's bound transit reservation), places `Soft Freeze` on that source `Bin`, releases the unpicked shortfall reservation on the frozen `Bin` so future audit write-offs are never blocked, queues at most one open blind recount task for that `Bin` (deduplicating concurrent `Short-Pick` triggers on the same `Bin` for Step 8), and runs partial-allowed automatic alternate-Bin `FEFO / FIFO Allocation` for the shortfall—adding new picking stops for any alternate stock found, and for any remaining uncovered shortfall letting the Picker / Storekeeper select a mandatory `Reason Code` and confirm continuing as `Short-Shipped` (requiring at least 1 `Base UoM` picked across the entire order once all stops are processed), or automatically cancelling the order with that `Reason Code` only when no pickable stops remain and total picked quantity across the entire order including `cart_user_<id>` is zero.
>
> — `spec.md §5, AC-05, verbatim` · full text: [spec.md](../spec.md)

### AC-09 — happy
> **Given** an authorized Packer opens a `Checked` `Outbound Order` staged at a `Packing` Zone Bin in a warehouse with at least one active unfrozen `Expedition` Zone Bin
> **When** the Packer assigns all verified units across one or more numbered `Shipping Parcel` packages (`1/N` through `N/N`), previews and generates on-demand client-side vector Code128 or QR package labels (supporting thermal presets `58x40 mm` and `100x50 mm`, custom user-defined millimeter dimensions within width `30..210 mm` and height `20..297 mm`, and A4 sheets without blocking packing; and allowing `Packer` or `Loader / Shipper` to re-print existing parcel labels while the order is `Packed` without altering parcel contents or count), scans or selects an active unfrozen `Expedition` Zone Bin (auto-preselected when only one active `Expedition` Bin exists), and confirms staging
> **Then** the system locks the `Shipping Parcel` count `N`, moves the order's bound transit stock and per-order reservation atomically from the `Packing` Bin to the `Expedition` Bin with balanced `Stock Ledger` entries, and transitions the `Outbound Order` from `Checked` to `Packed`.
>
> — `spec.md §5, AC-09, verbatim` · full text: [spec.md](../spec.md)

### AC-13 — happy
> **Given** a post-pick `Cancelled` `Outbound Order` has spawned one mandatory `Putback Task` per distinct `(origin location, SKU, optional Batch)` tuple holding cancelled transit stock in `cart_user_<id>`, a `Packing` Bin, or an `Expedition` Bin (where `cart_user_<id>`-origin tasks start immediately `In Progress` bound to the holding worker—blocking new task claims until the cart is cleared—and staging-origin tasks start open in the shared queue)
> **When** an authorized Picker / Storekeeper executes a bound cart-origin `Putback Task` (or claims a staging-origin `Putback Task` from the shared queue, lazily re-evaluating `Putaway Rule` if in `Needs Target Bin`), confirms source pickup if staged in `Packing` or `Expedition`, and places the stock into the `Putaway Rule`-suggested `Storage` `Bin`—or follows automatic `Soft Freeze` redirection, recovers a `Needs Target Bin` task via manual override to another active unfrozen capacity-valid `Storage` `Bin` with a mandatory `Reason Code`, or aborts a staging-origin task returning any cart stock to the source staging `Bin`
> **Then** the system atomically clears the order's bound transit reservation, returns the stock to sellable `Available Stock` in the target `Storage` `Bin`, releases any expected-stock commitment, and records balanced zero-sum `Stock Ledger` entries.
>
> — `spec.md §5, AC-13, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Promote staged `01`..`09` pairs into `migrations/0034`..`0042` in exact ordinal order.
- [ ] Mirror `outbound_orders`, `outbound_order_lines`, `outbound_order_allocations`, `outbound_shipping_parcels`, `outbound_shipping_parcel_items`, and `outbound_discrepancies` in `src/shared/db/schema/outbound.ts` and export from `src/shared/db/schema/index.ts`.
- [ ] Update `src/shared/db/schema/auth.ts`, `src/shared/db/schema/inventory.ts`, and `src/shared/db/schema/tasks.ts` to match `0034`, `0035`, and `0042`.
- [ ] Add Drizzle schema unit tests in `src/shared/db/schema/outbound.test.ts` and update `tasks.test.ts`.
- [ ] Run `pnpm db:migrate`, `pnpm db:rollback`, `pnpm db:migrate` against PostgreSQL 18.

## Edge cases

| Case | Behaviour |
|---|---|
| Rollback of `0034` / `0042` after test data exists | `.down.sql` cleans `outbound_write` and non-putaway rows before restoring narrower `CHECK` constraints so rollback never fails |
| Re-running partially applied `.up.sql` | `CREATE TABLE IF NOT EXISTS`, `ADD COLUMN IF NOT EXISTS`, `DROP CONSTRAINT IF EXISTS`, `CREATE INDEX IF NOT EXISTS` stay idempotent |
| Concurrent `Short-Pick` on same `Bin` | `uq_warehouse_tasks_open_blind_recount_per_bin` enforces `<= 1` open/`in_progress` `blind_recount` per `(warehouse_id, source_bin_id)` |

## Definition of Done

- [ ] All 9 staged migrations promoted to live `migrations/` and round-trip (`up -> down -> up`) cleanly against PostgreSQL 18
- [ ] `src/shared/db/schema/outbound.test.ts` and existing schema tests pass
- [ ] Every Hard Rule inlined above still holds
- [ ] `pnpm typecheck` and `pnpm lint` clean
