---
status: Accepted
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-12-09"
feature_size: "M"
ticket: "warehouse-topology"
---

# 0002 — Model Physical Topology as Dedicated `zones`, `bins`, and Append-Only `bin_freeze_events` Tables

- **Status:** Accepted
- **Date:** 2026-12-09
- **Deciders:** Nazarii Lesniak (Owner / Architect)

## Context

`warehouse-topology` (Wave 3) must persist typed `Zone`s (`Receiving`, `Storage`, `Quarantine`, `Packing`, `Expedition`), physical 5-level `Bin`s (`Zone -> Aisle -> Rack -> Tier -> Slot`) with unique immutable canonical barcode addresses across active and inactive rows per warehouse, derived immutable `Tier Level`, optional metric capacity limits, and an append-only `Soft Freeze` history sorted newest-first. Per `spec.md` §3 Non-goals, virtual transit and system locations (`cart_user_<id>`, `external_supplier`, `shipped`, `lost_and_found`) belong strictly to Step 5 (`inventory`), not physical warehouse topology.

## Decision drivers

- **Wave 3 parallel safety & strict module ownership** (`spec.md` §1, §3, `docs/adr/0002`): Keep `topology` owning physical rack entities without premature Step 5 virtual-location columns or placeholder tables.
- **Address uniqueness & append-only audit integrity** (`spec.md` §5 AC-01..AC-11, §6.1): Enforce per-warehouse canonical barcode uniqueness across active + inactive Bins, immutable populated Zone codes/types, and non-editable/non-deletable freeze history with referential integrity to `users(id)`.
- **Fast topology browse/search & freeze timeline reads** (`spec.md` §6 NFR): Sustain `p95 <= 200 ms` browse/filter/search (up to 500 Bins) via targeted composite B-tree indexes.
- **Clean multi-tenant cascade** (`docs/adr/0003`): Every topology table carries `warehouse_id UUID NOT NULL REFERENCES warehouses(id) ON DELETE CASCADE` so owner `Danger Zone` deletion remains atomic.

## Considered options

1. **Dedicated physical tables: `zones`, `bins`, and normalized append-only `bin_freeze_events`** — Clean single-owner schema inside `topology` with strict `NOT NULL` physical address/type columns, `UNIQUE(warehouse_id, canonical_address)` across active + inactive rows, composite tenant-safe FKs (`(warehouse_id, zone_id)`), and a dedicated append-only `bin_freeze_events` table indexed by `(warehouse_id, bin_id, created_at DESC, id DESC)` with FK to `users(id)`. Step 5 (`inventory`) later maps physical `bins(id)` alongside virtual locations in its own ledger-location model.
2. **Unified extensible `locations` table (`zones`, `locations`, `location_freeze_events`) prepared upfront for Step 5 `stock_quants`** — Uses the table name `locations` directly so Step 5 `stock_quants.location_id` points straight to it without a bridge, at the cost of widening physical columns to nullable with conditional `CHECK` constraints in Step 5, sharing writes to one table across `topology` and `inventory`, and requiring every topology query/quota count to guard against virtual rows.
3. **Physical `zones` + `bins` with Soft Freeze history embedded as a `freeze_history jsonb` column on `bins`** — Saves one table and join on `SCR-03`, at the cost of losing SQL FK integrity to `users(id)`, weakening append-only enforcement, rewriting full `bins` rows on every freeze/unblock (MVCC bloat), and complicating actor display-name freshness and audit queries.

## Decision outcome

**Chosen:** Option 1 (Dedicated `zones`, `bins`, and append-only `bin_freeze_events` tables). It preserves clean single-module ownership for `topology`, enforces strict `NOT NULL` and `CHECK` invariants on physical 5-level Bins with zero premature Step 5 columns, guarantees relational append-only freeze history with live actor display-name resolution, and slots cleanly into the `locations` position of the repository lock hierarchy (`warehouses -> documents -> tasks -> bins/locations -> stock_quants -> stock_ledger`).

## Consequences

**Positive**
- Zero premature virtual-location columns or conditional nullability in Step 3 (`spec.md` §3 Non-goals respected strictly).
- Relational `bin_freeze_events` table provides genuine append-only audit semantics (no update/delete repository methods exposed), FK integrity to `users(id)`, and fast newest-first timeline reads (`SCR-03`).
- `UNIQUE(warehouse_id, canonical_address)` on `bins` guarantees `0` duplicate canonical addresses across active and inactive rows at the database layer.
- `ON DELETE CASCADE` from `warehouses(id)` keeps Step 2's `Danger Zone` deletion atomic with zero orphan topology rows.

**Negative**
- Step 5 (`inventory`) will introduce a thin `inventory_locations` (or `locations` referencing optional `bin_id -> bins.id`) abstraction to unify physical Bins with virtual transit locations (`cart_user_<id>`, `shipped`, etc.), adding one indirection when joining stock balances to physical rack metadata.

**Neutral**
- `bins` acts as the physical `locations` lock level in `src/modules/AGENTS.md` (`warehouses -> documents -> tasks -> locations -> stock_quants -> stock_ledger`), so locking `warehouses` before `bins` remains 100% compliant with ADR-0003.

## Links

- Spec: [[../spec.md]]
- SAD: [[../sad.md]] §4
- Related ADR: `docs/adr/0003-postgresql-acid-ledger-websocket-tx-lock-order-and-paired-migrations.md`
