---
id: T4
title: "Implement PostgreSQL sliding-window write rate limiter and read/query repositories"
layer: "infra"
deps: ["T1", "T2"]
blocks: ["T5", "T6", "T7", "T8"]
acs: ["AC-07", "AC-10", "AC-11"]
files_hint:
  - "src/modules/inventory/infrastructure/write-rate-limit-repository.ts"
  - "src/modules/inventory/infrastructure/inventory-query-repository.ts"
  - "src/modules/inventory/infrastructure/rate-limit-and-queries.test.ts"
owner: "Backend Lead"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T4 — Implement PostgreSQL sliding-window write rate limiter and read/query repositories

## Place in the sequence

- **Blocked by:** T1 — Promote inventory-ledger SQL migrations and Drizzle schema, T2 — Implement inventory domain engine · **Blocks:** T5, T6, T7, T8 · **Wave:** 2 (parallel with T3).
- **Lane:** Own lane (`write-rate-limit-repository.ts` + `inventory-query-repository.ts`).

## Why (user story)

> **As a** System Administrator, Warehouse Manager / Supervisor, WMS Operator / Dispatcher, Receiver, Picker / Storekeeper, Checker, Packer, Loader / Shipper, or Inventory Auditor
> **I want** to browse, filter, and search live `Stock Quant` balances (on-hand, allocated, available, expected, and quality status) by `Bin`, `SKU`, `Batch`, `Zone`, or quality status and inspect the immutable `Stock Ledger` history across physical `Bin` and `Virtual Location` movements on mobile and desktop
> **So that** every warehouse role has real-time, verifiable stock visibility and full traceability from receipt to shipment or adjustment.
>
> — `spec.md §4, US-06, verbatim` · full text: [spec.md](../spec.md)

This task implements the PostgreSQL sliding-window external write rate limiter (`<= 60 req/min`) and the keyset-cursor-paginated query repository (`<= 100` rows/page) with zero-sum reconciliation and boundary totals.

## Inlined context

> **Chosen:** Option 1 (Sliding-window PostgreSQL event log + keyset cursor pagination). It eliminates 2× minute-boundary burst spikes, keeps internal Step 6–9 batch primitives completely unthrottled by gating only external Step 5 write actions, reuses the exact advisory-lock + opportunistic pruning pattern from `topology` and `catalog` at `$0` cost, and avoids `OFFSET` degradation as `stock_ledger_entries` grows past 5,000 rows.
>
> — `adr/0008, Decision outcome, verbatim` · full text: [0008](../adr/0008-enforce-sliding-window-write-rate-limit-and-keyset-pagination.md)

> **Hard rule:** Zero `use cache` on `warehouse_id`-scoped or authenticated reads (`AGENTS.md`); cursor limit capped at `<= 100` rows/page (`spec.md` §6.1).
>
> — `sad.md §8, Transaction & Cache discipline, abridged` · full text: [sad.md](../sad.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([data-model.md](../data-model.md) · [openapi.yaml](../contracts/openapi.yaml) · [adr/](../adr/)) and follow it. Do not guess.

## Data delta

Reads/writes `inventory_write_rate_limit_events` (`pg_advisory_xact_lock` + 60s window count + opportunistic prune); reads `stock_quants`, `stock_ledger_entries`, `expected_commitments`, `putaway_rules` joined with `bins`/`zones`/`skus`/`batches` (`data-model.md §Indexes`).

— `data-model.md §Indexes, abridged` · full text: [data-model.md](../data-model.md)

## API contract

- `GET /api/warehouses/{warehouseId}/inventory/quants` → `200 StockQuantPage` (`items`, `reconciliation`, `unplacedCommitmentsCount`, `has_next`, `has_prev`, `next_cursor`, `limit <= 100`).
- `GET /api/warehouses/{warehouseId}/inventory/ledger` → `200 StockLedgerPage` (`items`, `boundaryTotals`, `has_next`, `has_prev`, `next_cursor`, `limit <= 100`).

— `contracts/openapi.yaml, listStockQuants & listStockLedgerEntries, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

### AC-10 (US-06) — happy
> **Given** an authenticated warehouse member holding any of the 9 operational roles accesses the inventory stock and ledger views on mobile or desktop
> **When** the member browses, searches, or filters Stock Quant balances (on-hand, allocated, available, expected, and Quality Status: `good`, `defect`, or `quarantine`) by SKU, Batch, Zone, Bin, or Quality Status or inspects the Stock Ledger audit log (including Virtual Location endpoints such as `cart_user_<id>`, `external_supplier`, `shipped`, and `lost_and_found`)
> **Then** the system displays only records belonging to the active warehouse, renders localized labels (`uk` default, `en`), and exposes zero-sum reconciliation totals confirming that physical `Bin` and `cart_user_<id>` `Stock Quant` on-hand balances equal net `Stock Ledger` inflows minus outflows across all endpoints (with `external_supplier`, `shipped`, and `lost_and_found` summarized as signed ledger-aggregated boundary offsets rather than `Stock Quant` rows).
>
> — `spec.md §5, AC-10, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Implement `write-rate-limit-repository.ts` (`consumeWriteAttempt` with `pg_advisory_xact_lock`, 60-second window check, `retryAfterSeconds`, and opportunistic pruning)
- [ ] Implement `inventory-query-repository.ts` (cursor-paginated Stock Quants + zero-sum reconciliation + `unplacedCommitmentsCount`, cursor-paginated Stock Ledger + `boundaryTotals`, Putaway Rules list)
- [ ] Write unit/integration tests in `rate-limit-and-queries.test.ts`

## Edge cases

| Case | Expected behaviour |
|---|---|
| 61st external write within 60 seconds | Returns `{ allowed: false, retryAfterSeconds }` (`429 RATE_LIMITED`). |
| Caller requests `limit > 100` | Clamped/validated to `<= 100` rows/page (`spec.md` §6.1). |
| Warehouse with `0` quants and `0` ledger entries | Reconciliation returns `totalPhysicalAndCartOnHand: 0`, `netBoundaryOffset: 0`, `discrepancy: 0`. |
