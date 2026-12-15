---
status: Accepted
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-12-14"
feature_size: "L"
ticket: "inventory-ledger"
---

# 0002 — Model Stock Quants for Physical/Cart Locations and Directed Zero-Sum Ledger Entries

- **Status:** Accepted
- **Date:** 2026-12-14
- **Deciders:** Nazarii Lesniak (Architect / Tech Lead)

## Context

`inventory-ledger` must maintain live three-counter balances (`quantity_on_hand`, `quantity_allocated`, `quantity_expected` in integer `Base UoM`) on physical `Bin` and transit `cart_user_<id>` locations while guaranteeing an immutable zero-sum double-entry `Stock Ledger` across both physical/transit locations and system boundary endpoints (`external_supplier`, `shipped`, `lost_and_found`) with zero `Stock Quant` rows on boundary endpoints (`spec.md` `AC-03`, `AC-10`, `AC-13`). Under `docs/adr/0003`, business logic stays in TypeScript rather than PL/pgSQL triggers, and production storage must fit comfortably within Neon Free's 1 GB limit.

## Decision drivers

- `spec.md` `AC-03`, `AC-05`, `AC-10`, `AC-13`: Strict non-negative `Stock Quant` rows exclusively for physical `Bin` and `cart_user_<id>`, zero `Stock Quant` rows for `external_supplier` / `shipped` / `lost_and_found`, and zero-sum reconciliation.
- `spec.md` §6: `p95 ≤ 200 ms` browse/filter up to 5,000 ledger rows and zero reconciliation drift under contention.
- `docs/adr/0001`, `docs/adr/0003`: Stay within Neon Free 1 GB storage and keep state transitions in TypeScript backed by PostgreSQL `CHECK` constraints (zero triggers).

## Considered options

1. **Directed single-row `stock_ledger_entries` (`from_location -> to_location`, `quantity > 0`) paired with `stock_quants` (`bin` and `cart` locations only)** — Each movement writes one immutable ledger row with explicit source/destination location types and IDs (`CHECK (from != to)`), updating `stock_quants` (`CHECK` `>= 0` and `allocated <= on_hand` on `bin` rows) in the same `withTransaction()`. Boundary endpoints (`external_supplier`, `shipped`, `lost_and_found`) are aggregated directly from `stock_ledger_entries` inflows minus outflows.
2. **Two-row debit/credit journal (`journal_entries` header + paired `-qty` / `+qty` `journal_lines`)** — Classic general-ledger lines where every movement writes a header plus two signed lines constrained to sum to zero.

## Decision outcome

**Chosen:** Option 1 (Directed single-row `stock_ledger_entries` + `stock_quants` for `bin`/`cart` only). It makes unbalanced half-entries structurally impossible without deferred SQL triggers, cuts Neon storage consumption by 50–66%, renders `from -> to` movements on `SCR-02` without grouping self-joins, and executes zero-sum reconciliation via one fast SQL aggregation across `stock_quants` and `stock_ledger_entries`.

## Consequences

**Positive**
- Structural zero-sum guarantee: every `stock_ledger_entries` row moves `quantity > 0` from one valid location/boundary to a distinct valid location/boundary in the same transaction as `stock_quants` updates.
- Lower row count and index footprint on Neon Free 1 GB, supporting `p95 ≤ 200 ms` cursor-paginated `SCR-02` queries.

**Negative**
- Location filtering on `SCR-02` (`where location = X`) must match `(from_location_type, from_location_id) OR (to_location_type, to_location_id)`, requiring paired composite indexes on both source and destination columns.

**Neutral**
- `Stock Ledger` immutability is enforced at the application/repository boundary (no `UPDATE`/`DELETE` methods exposed) and by omitting mutable columns (`updated_at`) on `stock_ledger_entries`.

## Links

- Spec: [[../spec.md]] (`US-02`, `US-03`, `US-05`, `US-06`, `AC-03`, `AC-05`, `AC-10`, `AC-13`)
- SAD: [[../sad.md]] §4, §5
- Related ADR: `docs/adr/0003-postgresql-acid-ledger-websocket-tx-lock-order-and-paired-migrations.md`
