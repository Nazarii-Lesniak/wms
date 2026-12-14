---
id: T3
title: "Build Stock Quant, Ledger, Putaway Rule, and Expected Commitment Drizzle repositories"
layer: "infra"
deps: ["T1", "T2"]
blocks: ["T5", "T6", "T7", "T8"]
acs: ["AC-01", "AC-02", "AC-03", "AC-05", "AC-07", "AC-09", "AC-10", "AC-13"]
files_hint:
  - "src/modules/inventory/infrastructure/types.ts"
  - "src/modules/inventory/infrastructure/putaway-rule-repository.ts"
  - "src/modules/inventory/infrastructure/stock-quant-repository.ts"
  - "src/modules/inventory/infrastructure/stock-ledger-repository.ts"
  - "src/modules/inventory/infrastructure/expected-commitment-repository.ts"
  - "src/modules/inventory/infrastructure/index.ts"
  - "src/modules/inventory/infrastructure/inventory-repos.test.ts"
owner: "Backend Lead"
estimate: "L"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T3 — Build Stock Quant, Ledger, Putaway Rule, and Expected Commitment Drizzle repositories

## Place in the sequence

- **Blocked by:** T1 — Promote inventory-ledger SQL migrations and Drizzle schema, T2 — Implement inventory domain engine · **Blocks:** T5, T6, T7, T8 · **Wave:** 2 (parallel with T4).
- **Lane:** Own lane (`src/modules/inventory/infrastructure/**`, disjoint from T4's rate-limit & query files).

## Why (user story)

> **As a** Receiver, Picker / Storekeeper, WMS Operator / Dispatcher, or Loader / Shipper
> **I want** the system to suggest optimal target `Bin` locations via the four-tier `Putaway Rule` cascade (respecting `Quarantine`, static-bin bindings, metric weight including expected commitments, and per-unit dimensions), reserve, redirect upon `Soft Freeze`, or release expected stock commitments atomically, and expose service-level `Stock Ledger` posting primitives for `external_supplier`, `cart_user_<id>`, and `shipped`
> **So that** inbound putaways never exceed rack capacity, double-commit the same bin concurrently, or leave stranded expected stock when a bin is frozen, and Step 6–7 workflows can execute zero-sum receipts, cart picks/putbacks, and dispatches through one audited inventory boundary.
>
> — `spec.md §4, US-05, verbatim` · full text: [spec.md](../spec.md)

This task builds the transactional Drizzle repositories that own all mutations on `stock_quants`, `stock_ledger_entries`, `putaway_rules`, and `expected_commitments`.

## Inlined context

> **Chosen:** Option 1 (Idempotent upsert + canonical pessimistic `FOR UPDATE` + single `earliest_receipt_at` column). It guarantees deadlock-free execution across concurrent two-bin moves and allocations, avoids retry storms and latency spikes over Neon WebSocket connections (`p95 ≤ 250 ms`), prevents duplicate NULL-batch `Stock Quant` rows via partial unique indexes, and implements `AC-05`'s single-timestamp FIFO lineage directly on `stock_quants`.
>
> — `adr/0003, Decision outcome, verbatim` · full text: [0003](../adr/0003-serialize-stock-quants-via-canonical-for-update-and-fifo-lineage.md)

> **Hard rule:** Only `src/modules/inventory/infrastructure/**` and `src/shared/db/**` may import `@/shared/db/schema/inventory`. Zero external HTTP calls inside `withTransaction()`.
>
> — `sad.md §8, Transaction & Cache discipline, abridged` · full text: [sad.md](../sad.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([data-model.md](../data-model.md) · [sad.md](../sad.md) · [adr/](../adr/)) and follow it. Do not guess.

## Data delta

Reads/mutates `putaway_rules`, `stock_quants`, `stock_ledger_entries` (append-only), and `expected_commitments` via `@/shared/db/schema/inventory` (`data-model.md §Entities`).
- `stock_quants`: `INSERT ... ON CONFLICT DO NOTHING` + `ORDER BY location_id ASC, location_type ASC, sku_id ASC, batch_id ASC NULLS FIRST, quality_status ASC FOR UPDATE`.
- `putaway_rules`: reference checks against `expected_commitments` and `stock_ledger_entries.putaway_rule_id`.

— `data-model.md §Entities, abridged` · full text: [data-model.md](../data-model.md)

## API contract

Internal — no API surface.

## Acceptance criteria

### AC-13 (US-05) — happy
> **Given** an authorized downstream workflow or actor invokes Step 5's service-level virtual-location posting primitives in an active warehouse without Step 6/7 UI documents
> **When** (a) a Receiver posts an `external_supplier -> Bin` receipt onto an active, unfrozen physical Bin (optionally consuming a matching `expected` commitment and blocking `defect` / `quarantine` receipts to non-Quarantine Zones or metric-capacity overflows); (b) a Picker / Storekeeper posts a `Bin -> cart_user_<id>` pick transfer (requiring sufficient `allocated` or `Available Stock`, decrementing `allocated` first when picking reserved stock and blocking `Soft Freeze`, inactive, or `Batch Hold` picks) or a `cart_user_<id> -> Bin` putback transfer onto an eligible unfrozen physical Bin within metric limits; or (c) a Loader / Shipper posts a `cart_user_<id> -> shipped` dispatch outflow (never exceeding the actor's non-negative cart `Stock Quant` balance)
> **Then** the inventory service atomically updates `Stock Quant` balances on physical `Bin` and `cart_user_<id>` locations (preserving or initializing the Stock Quant's single earliest-receipt timestamp on inflows and putbacks), treats `external_supplier` and `shipped` strictly as signed ledger-aggregated boundary endpoints with no `Stock Quant` row, and appends immutable zero-sum `Stock Ledger` entries referencing the actor and caller-supplied operation reference.
>
> — `spec.md §5, AC-13, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Define repository types and interfaces in `src/modules/inventory/infrastructure/types.ts`
- [ ] Implement `putaway-rule-repository.ts` (CRUD, soft toggle, reference-lock check, cascade candidate queries)
- [ ] Implement `stock-quant-repository.ts` (idempotent `ON CONFLICT DO NOTHING` upsert, canonical `FOR UPDATE` locking, FEFO/FIFO candidate fetch, balance updates)
- [ ] Implement `stock-ledger-repository.ts` (append-only directed insert, zero-sum boundary aggregation)
- [ ] Implement `expected-commitment-repository.ts` (create, list active by bin/sku, consume/release/redirect)
- [ ] Export repos in `src/modules/inventory/infrastructure/index.ts` and write `inventory-repos.test.ts`

## Edge cases

| Case | Expected behaviour |
|---|---|
| Concurrent upsert for identical `(warehouse, location, sku, null batch, quality)` | `ON CONFLICT DO NOTHING` avoids unique violation before canonical `FOR UPDATE` (`ADR-0003`). |
| `stock_ledger_entries` mutation | Repository exposes only `insert` and `read` methods — zero update/delete methods (`AC-10`). |
