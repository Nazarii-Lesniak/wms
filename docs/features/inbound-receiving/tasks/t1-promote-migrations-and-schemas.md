---
id: T1
title: "Promote inbound-receiving SQL migrations and Drizzle schemas"
layer: "migration"
deps: []
blocks: ["T4", "T5"]
acs: ["AC-01", "AC-03", "AC-04", "AC-05", "AC-08", "AC-09", "AC-10", "AC-11"]
files_hint:
  - "docs/features/inbound-receiving/migrations/01_alter_auth_rate_limits_add_inbound_tasks_scope.up.sql"
  - "docs/features/inbound-receiving/migrations/01_alter_auth_rate_limits_add_inbound_tasks_scope.down.sql"
  - "docs/features/inbound-receiving/migrations/02_alter_stock_ledger_entries_for_quality_conversion.up.sql"
  - "docs/features/inbound-receiving/migrations/02_alter_stock_ledger_entries_for_quality_conversion.down.sql"
  - "docs/features/inbound-receiving/migrations/03_alter_expected_commitments_add_warehouse_id_unique.up.sql"
  - "docs/features/inbound-receiving/migrations/03_alter_expected_commitments_add_warehouse_id_unique.down.sql"
  - "docs/features/inbound-receiving/migrations/04_create_asns.up.sql"
  - "docs/features/inbound-receiving/migrations/04_create_asns.down.sql"
  - "docs/features/inbound-receiving/migrations/05_create_asn_lines.up.sql"
  - "docs/features/inbound-receiving/migrations/05_create_asn_lines.down.sql"
  - "docs/features/inbound-receiving/migrations/06_create_inbound_receipt_batches.up.sql"
  - "docs/features/inbound-receiving/migrations/06_create_inbound_receipt_batches.down.sql"
  - "docs/features/inbound-receiving/migrations/07_create_quarantine_dispositions.up.sql"
  - "docs/features/inbound-receiving/migrations/07_create_quarantine_dispositions.down.sql"
  - "docs/features/inbound-receiving/migrations/08_create_warehouse_tasks.up.sql"
  - "docs/features/inbound-receiving/migrations/08_create_warehouse_tasks.down.sql"
  - "src/shared/db/schema/auth.ts"
  - "src/shared/db/schema/inventory.ts"
  - "src/shared/db/schema/inbound.ts"
  - "src/shared/db/schema/tasks.ts"
  - "src/shared/db/schema/index.ts"
owner: "Backend Lead"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T1 — Promote inbound-receiving SQL migrations and Drizzle schemas

## Place in the sequence

- **Blocked by:** none · **Blocks:** T4, T5 · **Wave:** 1 (parallel with T2, T3).
- **Lane:** `layer: migration` (serialized migration promotion).

## Why (user story)

> **As a** WMS Operator / Dispatcher
> **I want** to create a `Draft` `ASN` for an active `Partner` (`supplier` or `both`) with expected `SKU` lines (in `Base UoM` or `SKU Packaging` multiples), edit or delete it while in `Draft`, release it from `Draft` to `Expected`, or cancel an `Expected` `ASN` before receiving starts
> **So that** incoming supplier deliveries are scheduled cleanly with verifiable expected quantities before trucks arrive at the dock.
>
> — `spec.md §4, US-01, verbatim` · full text: [spec.md](../spec.md)

Promotes all 8 staged SQL migration pairs (`01`..`08` → `0026`..`0033`) and synchronizes Drizzle TypeScript schemas (`auth.ts`, `inventory.ts`, `inbound.ts`, `tasks.ts`, `index.ts`).

## Inlined context

> Paired `.up.sql`/`.down.sql` migrations promote directly from `/sdd:data-model` with zero `_journal.json` merge conflicts and satisfy full up/down rollback verification in CI.
>
> — `docs/adr/0003 §Consequences, abridged` · full text: [0003](../../../adr/0003-postgresql-acid-ledger-websocket-tx-lock-order-and-paired-migrations.md)

> **Hard rule:** Claiming an open `Putaway Task` locks the row via `FOR UPDATE SKIP LOCKED` and is guarded by a PostgreSQL partial unique index `UNIQUE(warehouse_id, assigned_to_user_id) WHERE status = 'in_progress'`.
>
> — `sad.md §4, Strategic choice 4, verbatim` · full text: [sad.md](../sad.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [data-model.md](../data-model.md) · [adr/](../adr/)) and follow it. Do not guess.

## Data delta

Promote staged migrations `01`..`08` from `docs/features/inbound-receiving/migrations/` to `migrations/0026`..`0033`:
- `01_alter_auth_rate_limits_add_inbound_tasks_scope` → `auth_rate_limits` (`inbound_tasks_write` scope)
- `02_alter_stock_ledger_entries_for_quality_conversion` → `stock_ledger_entries` (`source_quality_status`, `quality_conversion`, reason codes)
- `03_alter_expected_commitments_add_warehouse_id_unique` → `expected_commitments` (`uq_expected_commitments_warehouse_id_id`)
- `04_create_asns` → `asns`
- `05_create_asn_lines` → `asn_lines`
- `06_create_inbound_receipt_batches` → `inbound_receipt_batches`
- `07_create_quarantine_dispositions` → `quarantine_dispositions`
- `08_create_warehouse_tasks` → `warehouse_tasks` (`uq_warehouse_tasks_single_active_per_worker`)

— `data-model.md §Entities, abridged` · full text: [data-model.md](../data-model.md)

## API contract

Internal — no API surface.

## Acceptance criteria

### AC-01 (US-01) — happy

> **Given** an authorized WMS Operator / Dispatcher is working in an active warehouse with an active supplier Partner (tagged `supplier` or `both`) and active catalog SKU items
> **When** the WMS Operator / Dispatcher creates a `Draft` `ASN` with one or more expected SKU lines (specified in integer `Base UoM` or valid active `SKU Packaging` multiples), edits or removes it while in `Draft`, releases it from `Draft` to `Expected`, or cancels an `Expected` `ASN` before any receiving begins
> **Then** the system persists the `ASN` and its expected line quantities within that warehouse, transitions its lifecycle state cleanly (where cancelling an `Expected` `ASN` persists a terminal `Cancelled` state visible in `ASN` history without requiring a `Reason Code`), and makes `Expected` `ASN` documents visible for receiving without mutating any physical `Stock Quant` balances until dock receipt occurs.
>
> — `spec.md §5, AC-01, verbatim` · full text: [spec.md](../spec.md)

### AC-09 (US-05) — happy

> **Given** an authorized Picker / Storekeeper opens the shared `Putaway Task` queue in an active warehouse where an open `Putaway Task` is staged in its designated source `Bin` (`Receiving` Zone `Bin` from receipt or `Quarantine` Zone `Bin` from `Release to Good`)
> **When** the Picker / Storekeeper claims the task, scans the designated source `Bin` to move the staged quantity into `cart_user_<id>`, and scans the suggested target `Storage` `Bin` to confirm placement—or, when the target `Bin` receives `Soft Freeze` or the task is in `Needs Target Bin`, follows the newly auto-suggested `Storage` `Bin`, overrides manually to another active unfrozen capacity-valid `Storage` `Bin` with a mandatory `Reason Code`, or aborts and returns the cart stock to the source `Bin` (or an eligible active unfrozen `Bin` in the same source zone if the original became inactive or frozen)
> **Then** claiming atomically assigns the task to at most one Picker / Storekeeper (enforcing at most one active `In Progress` `Putaway Task` per worker in the warehouse at a time) and immediately transitions it to `In Progress` (even before source-`Bin` pickup, activating `Active Task/Cart Banner` and role-revocation guards; claiming a `Needs Target Bin` task lazily re-evaluates `Putaway Rule` on claim to attach any newly available `Storage` `Bin`, or lets the worker pick via manual override with a `Reason Code` or abort), completing placement transfers the stock out of `cart_user_<id>` into the target `Storage` `Bin` while releasing the expected-stock commitment and recording balanced `Stock Ledger` entries, manual override atomically releases the old expected commitment and validates new capacity, and aborting returns any cart stock cleanly to the source zone (or simply releases the assignment if pickup has not yet occurred) and re-queues the task.
>
> — `spec.md §5, AC-09, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Promote `docs/features/inbound-receiving/migrations/01..08` into `migrations/0026..0033`
- [ ] Update `src/shared/db/schema/auth.ts` and `src/shared/db/schema/inventory.ts`
- [ ] Create `src/shared/db/schema/inbound.ts` and `src/shared/db/schema/tasks.ts` and export in `src/shared/db/schema/index.ts`
- [ ] Add schema unit tests (`inbound.test.ts`, `tasks.test.ts`) and run `pnpm db:migrate` / `pnpm db:rollback` / `pnpm db:migrate`

## Edge cases

| Case | Behaviour |
|---|---|
| Rollback `0027` after `quality_conversion` rows exist | `.down.sql` deletes `quality_conversion` / new reason rows before restoring `CHECK` constraints |
| Partial unique index on `warehouse_tasks` | Only `status = 'in_progress'` enforces `(warehouse_id, assigned_to_user_id)` uniqueness |

## Definition of Done

- [ ] Staged migrations `01`..`08` apply and revert cleanly as `0026`..`0033` against PostgreSQL 18
- [ ] Drizzle schema unit tests, `pnpm typecheck`, and `pnpm lint` pass
