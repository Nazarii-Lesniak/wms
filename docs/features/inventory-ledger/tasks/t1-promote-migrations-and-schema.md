---
id: T1
title: "Promote inventory-ledger SQL migrations and Drizzle schema"
layer: "migration"
deps: []
blocks: ["T3", "T4"]
acs: ["AC-01", "AC-02", "AC-03", "AC-05", "AC-07", "AC-09", "AC-10"]
files_hint:
  - "docs/features/inventory-ledger/migrations/01_create_putaway_rules.up.sql"
  - "docs/features/inventory-ledger/migrations/01_create_putaway_rules.down.sql"
  - "docs/features/inventory-ledger/migrations/02_create_stock_quants.up.sql"
  - "docs/features/inventory-ledger/migrations/02_create_stock_quants.down.sql"
  - "docs/features/inventory-ledger/migrations/03_create_stock_ledger_entries.up.sql"
  - "docs/features/inventory-ledger/migrations/03_create_stock_ledger_entries.down.sql"
  - "docs/features/inventory-ledger/migrations/04_create_expected_commitments.up.sql"
  - "docs/features/inventory-ledger/migrations/04_create_expected_commitments.down.sql"
  - "docs/features/inventory-ledger/migrations/05_create_inventory_write_rate_limit_events.up.sql"
  - "docs/features/inventory-ledger/migrations/05_create_inventory_write_rate_limit_events.down.sql"
  - "src/shared/db/schema/inventory.ts"
  - "src/shared/db/schema/index.ts"
owner: "Backend Lead"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T1 — Promote inventory-ledger SQL migrations and Drizzle schema

## Place in the sequence

- **Blocked by:** None · **Blocks:** T3 — Build Stock Quant, Ledger, Putaway Rule, and Expected Commitment Drizzle repositories, T4 — Implement PostgreSQL sliding-window write rate limiter and read/query repositories · **Wave:** 1 (parallel start with T2).
- **Lane:** Serialized `layer: migration` lane; promotes staged `01..05` migrations into live `migrations/0021..0025` sequentially.

## Why (user story)

> **As a** System Administrator
> **I want** to create, edit, prioritize, softly deactivate or reactivate, and delete unused `Putaway Rule` entries—including binding a primary `SKU` to a `static` `Bin` and setting `SKU Category`, target `Zone`, `Tier Level` preference, and mixing rules—within the active warehouse
> **So that** incoming stock and putaway suggestions automatically direct each product to the right rack location without modifying physical `Bin` topology records.
>
> — `spec.md §4, US-01, verbatim` · full text: [spec.md](../spec.md)

This task establishes the PostgreSQL 18 tables, constraints, indexes, and Drizzle ORM schema (`inventory.ts`) that back `US-01`–`US-06`.

## Inlined context

> **Chosen:** Option 1 (Directed single-row `stock_ledger_entries` + `stock_quants` for `bin`/`cart` only). It makes unbalanced half-entries structurally impossible without deferred SQL triggers, cuts Neon storage consumption by 50–66%, renders `from -> to` movements on `SCR-02` without grouping self-joins, and executes zero-sum reconciliation via one fast SQL aggregation across `stock_quants` and `stock_ledger_entries`.
>
> — `adr/0002, Decision outcome, verbatim` · full text: [0002](../adr/0002-model-stock-quants-and-directed-zero-sum-ledger-entries.md)

> **Hard rule:** Single-owner stock invariant: only `src/modules/inventory/infrastructure/**` and `src/shared/db/**` may import `@/shared/db/schema/inventory` (`biome.json`, `ADR-0002`).
>
> — `sad.md §2, Technical, abridged` · full text: [sad.md](../sad.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [data-model.md](../data-model.md) · [adr/](../adr/)) and follow it. Do not guess.

## Data delta

Staged migrations to promote sequentially as `migrations/0021`..`0025`:
- `docs/features/inventory-ledger/migrations/01_create_putaway_rules.{up,down}.sql`
- `docs/features/inventory-ledger/migrations/02_create_stock_quants.{up,down}.sql`
- `docs/features/inventory-ledger/migrations/03_create_stock_ledger_entries.{up,down}.sql`
- `docs/features/inventory-ledger/migrations/04_create_expected_commitments.{up,down}.sql`
- `docs/features/inventory-ledger/migrations/05_create_inventory_write_rate_limit_events.{up,down}.sql`

| Table | Key Constraints & Indexes | Change |
|---|---|---|
| `putaway_rules` | `UNIQUE (warehouse_id, id)`, `uq_putaway_rules_active_static_bin` partial unique, `CHECK` static vs dynamic | added |
| `stock_quants` | `UNIQUE NULLS NOT DISTINCT` natural key, `CHECK (allocated <= on_hand)`, `earliest_receipt_at` check | added |
| `stock_ledger_entries` | Append-only `CHECK (quantity > 0)`, distinct endpoints, `reason_code` / `reason_explanation` checks | added |
| `expected_commitments` | `CHECK (quantity > 0)`, `CHECK (status = 'active' OR is_unplaced = FALSE)` | added |
| `inventory_write_rate_limit_events` | `(warehouse_id, user_id, attempted_at DESC)` sliding-window index | added |

— `data-model.md §Entities, abridged` · full text: [data-model.md](../data-model.md)

## API contract

Internal — no API surface.

## Acceptance criteria

### AC-01 (US-01) — happy
> **Given** an authorized System Administrator is working in an active warehouse with configured Zone and Bin locations and catalog SKU and SKU Category records
> **When** the System Administrator creates a Putaway Rule (either binding one primary SKU to an active static Bin—allowing a SKU to bind one or more static Bins while limiting each static Bin to at most one active primary SKU—or configuring a dynamic rule specifying at least one matching scope (`SKU` or `SKU Category`) and at least one Storage placement criterion across target Storage Zone, preferred Tier Level range, or mixed-SKU / mixed-Batch flags, with ascending priority rank where equal ranks are allowed), updates its priority or preferences, softly deactivates or reactivates it, or deletes a rule that has never been referenced by any `expected` commitment or recorded putaway / Stock Ledger entry
> **Then** the system persists the Putaway Rule within that warehouse, confirms the change, and immediately applies active rules to subsequent putaway suggestions without altering underlying Bin topology records.
>
> — `spec.md §5, AC-01, verbatim` · full text: [spec.md](../spec.md)

### AC-03 (US-02) — happy
> **Given** an authorized Warehouse Manager / Supervisor is working in an active warehouse with an active, unfrozen physical Bin and an active SKU (and Batch when the SKU tracks batches)
> **When** the Warehouse Manager / Supervisor submits a positive or negative compensating adjustment of an integer Base UoM quantity for a specific Quality Status (`good`, `defect`, or `quarantine`, with any `defect` or `quarantine` positive adjustment placed strictly in a `Quarantine` Zone Bin, referencing an existing active `Batch` owned by the catalog when the SKU tracks batches) against the `lost_and_found` Virtual Location with a valid Reason Code (`opening_balance`, `found_stock`, `damage_write_off`, `missing_write_off`, `cycle_count_variance`, or `other` paired with a non-empty explanation)
> **Then** the system atomically updates the physical Bin's Stock Quant on-hand balance (keeping all Stock Quant counters strictly non-negative, and initializing the Stock Quant's single earliest-receipt timestamp to the current time if on-hand was zero), appends an immutable zero-sum Stock Ledger entry pair referencing the Reason Code, actor, and `lost_and_found` boundary endpoint (tracking `lost_and_found` strictly as a signed ledger-aggregated boundary endpoint with no Stock Quant row), and confirms the updated balance while keeping `lost_and_found` excluded from allocatable shelf stock.
>
> — `spec.md §5, AC-03, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Promote `docs/features/inventory-ledger/migrations/01..05_*.{up,down}.sql` into `migrations/0021..0025_*.{up,down}.sql`
- [ ] Run up/down/up migration verification against PostgreSQL 18
- [ ] Implement `src/shared/db/schema/inventory.ts` matching all 5 tables, composite FKs, and indexes, and export from `src/shared/db/schema/index.ts`
- [ ] Add `src/shared/db/schema/inventory.test.ts` and verify `pnpm typecheck` and `pnpm lint`

## Edge cases

| Case | Expected behaviour |
|---|---|
| `stock_quants` row with `batch_id IS NULL` | `UNIQUE NULLS NOT DISTINCT` prevents duplicate natural-key rows (`AC-05`, `ADR-0003`). |
| Two active `static_bin` rules for same `static_bin_id` | Partial unique index `uq_putaway_rules_active_static_bin` rejects second active binding (`AC-02`). |
| `cart_user` quant with `quantity_allocated > 0` or `quantity_expected > 0` | `CHECK` constraint rejects non-zero `allocated`/`expected` on `cart_user` (`ADR-0002`). |
