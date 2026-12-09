---
id: T1
title: "Promote topology SQL migrations (01–04) and add Drizzle schema"
layer: "migration"
deps: []
blocks: ["T5", "T12"]
acs: ["AC-01", "AC-03", "AC-06b", "AC-10"]
files_hint:
  - "docs/features/warehouse-topology/migrations/01_create_zones.up.sql"
  - "docs/features/warehouse-topology/migrations/01_create_zones.down.sql"
  - "docs/features/warehouse-topology/migrations/02_create_bins.up.sql"
  - "docs/features/warehouse-topology/migrations/02_create_bins.down.sql"
  - "docs/features/warehouse-topology/migrations/03_create_bin_freeze_events.up.sql"
  - "docs/features/warehouse-topology/migrations/03_create_bin_freeze_events.down.sql"
  - "docs/features/warehouse-topology/migrations/04_create_topology_bulk_rate_limit_events.up.sql"
  - "docs/features/warehouse-topology/migrations/04_create_topology_bulk_rate_limit_events.down.sql"
  - "src/shared/db/schema/topology.ts"
  - "src/shared/db/schema/index.ts"
owner: "Nazarii Lesniak"
estimate: "S"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T1 — Promote topology SQL migrations (01–04) and add Drizzle schema

## Place in the sequence

- **Blocked by:** None · **Blocks:** T5 — Implement Drizzle topology repositories and sliding-window bulk rate-limit repository, T12 — Add PostgreSQL 18 concurrency/security integration tests and desktop + mobile Playwright E2E suite · **Wave:** 1 (foundation — starts in parallel with T2, T3, T4).
- **Lane:** `layer: migration` (serialized migration sequence; promotes staged SQL into live `migrations/0009`–`0012`).

## Why (user story)

> **As a** System Administrator
> **I want** to create, edit (code, type, and display name while empty; display name only once populated), and delete empty typed Zones (`Receiving`, `Storage`, `Quarantine`, `Packing`, `Expedition`) with unique zone codes in my active warehouse
> **So that** every physical area of the warehouse is categorized unambiguously for receiving, storage, quarantine, packing, and expedition workflows.
>
> — `spec.md §4, US-01, verbatim` · full text: [spec.md](../spec.md)

This task establishes the persistent PostgreSQL 18 schema (`zones`, `bins`, `bin_freeze_events`, `topology_bulk_rate_limit_events`) and matching Drizzle definitions that all topology repositories and tests build on.

## Inlined context

> **Chosen:** Option 1 (Dedicated `zones`, `bins`, and append-only `bin_freeze_events` tables). It preserves clean single-module ownership for `topology`, enforces strict `NOT NULL` and `CHECK` invariants on physical 5-level Bins with zero premature Step 5 columns, guarantees relational append-only freeze history with live actor display-name resolution, and slots cleanly into the `locations` position of the repository lock hierarchy (`warehouses -> documents -> tasks -> bins/locations -> stock_quants -> stock_ledger`).
>
> — `adr/0002, Decision outcome, verbatim` · full text: [ADR-0002](../adr/0002-model-physical-topology-as-dedicated-zones-bins-and-append-only-freeze-events.md)

> **Chosen:** Option 1 (Topology-owned `topology_bulk_rate_limit_events` sliding-window log with pre-flight transaction and opportunistic cleanup). It satisfies `AC-06b`'s exact trailing 60-second window and rejected-attempt accounting across all Vercel instances at `$0` cost.
>
> — `adr/0005, Decision outcome, abridged` · full text: [ADR-0005](../adr/0005-enforce-bulk-generation-rate-limit-via-postgresql-sliding-window-log.md)

> **Hard rule:** Paired raw SQL migrations starting at `0009_<verb>_<entity>.{up,down}.sql`, app-generated monotonic RFC 9562 UUIDv7 primary keys (`generateUuidV7()`), non-abbreviated `snake_case`, declarative PostgreSQL `CHECK` constraints (zero business-logic triggers/SPs), and `ON DELETE CASCADE` from `warehouses(id)`.
>
> — `sad.md §2, Conventions, abridged` · full text: [sad.md](../sad.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [data-model.md](../data-model.md) · [adr/](../adr/)) and follow it. Do not guess.

## Data delta

Staged paired migrations to promote into `migrations/0009`–`0012`:
- `docs/features/warehouse-topology/migrations/01_create_zones.{up,down}.sql` → `migrations/0009_create_zones.{up,down}.sql`
- `docs/features/warehouse-topology/migrations/02_create_bins.{up,down}.sql` → `migrations/0010_create_bins.{up,down}.sql`
- `docs/features/warehouse-topology/migrations/03_create_bin_freeze_events.{up,down}.sql` → `migrations/0011_create_bin_freeze_events.{up,down}.sql`
- `docs/features/warehouse-topology/migrations/04_create_topology_bulk_rate_limit_events.{up,down}.sql` → `migrations/0012_create_topology_bulk_rate_limit_events.{up,down}.sql`

| Table | Key columns & constraints | Key indexes |
|---|---|---|
| `zones` | `id UUID PK`, `warehouse_id FK CASCADE`, `code VARCHAR(8) CHECK ^[A-Z0-9]{2,8}$`, `display_name VARCHAR(80)`, `zone_type IN ('receiving','storage','quarantine','packing','expedition')` | `uq_zones_warehouse_id_id`, `uq_zones_warehouse_code` |
| `bins` | `id UUID PK`, `warehouse_id`, `zone_id FK(warehouse_id,zone_id) CASCADE`, `aisle/rack/slot VARCHAR(4)`, `tier/tier_level SMALLINT 1..99`, `canonical_address VARCHAR(32)`, `storage_mode`, `pick_sequence`, `max_* NUMERIC`, `is_active`, `is_frozen`, `CHECK (is_active OR NOT is_frozen)` | `uq_bins_warehouse_id_id`, `uq_bins_warehouse_canonical_address`, `idx_bins_warehouse_zone_id`, `idx_bins_warehouse_active_frozen`, `idx_bins_warehouse_pick_sequence_address` |
| `bin_freeze_events` | `id UUID PK`, `warehouse_id`, `bin_id FK(warehouse_id,bin_id) CASCADE`, `actor_user_id FK users SET NULL`, `action IN ('freeze','unblock')`, `reason_code`, `note TEXT` (required when `other`, `<= 500`), `created_at` (append-only, no `updated_at`) | `idx_bin_freeze_events_warehouse_bin_created`, `idx_bin_freeze_events_actor_user_id` |
| `topology_bulk_rate_limit_events` | `id UUID PK`, `user_id FK users CASCADE`, `attempted_at TIMESTAMPTZ` | `idx_topology_bulk_rate_limit_events_user_attempted` |

— `data-model.md §Entities & §Indexes, tables zones, bins, bin_freeze_events, topology_bulk_rate_limit_events, abridged` · full text: [data-model.md](../data-model.md)

## API contract

Internal — no API surface.

## Acceptance criteria

### AC-01 (US-01) — happy

> **Given** an authorized System Administrator is working in an active warehouse
> **When** the System Administrator creates a Zone with a unique zone code (2–8 ASCII alphanumeric characters `A–Z`, `0–9`, no spaces or hyphens), a non-empty display name, and one of the five operational types (`Receiving`, `Storage`, `Quarantine`, `Packing`, or `Expedition`), updates the Zone's code, type, or display name while it contains zero Bins (active or inactive), updates its display name after it contains Bins, or deletes an empty Zone containing zero active and zero inactive Bins
> **Then** the system trims and normalizes the zone code to uppercase, records the Zone in that warehouse, confirms creation, persists the allowed updates (preserving code and type once populated), and permanently removes an empty Zone upon deletion.
>
> — `spec.md §5, AC-01, verbatim` · full text: [spec.md](../spec.md)

### AC-03 (US-02) — happy

> **Given** an authorized System Administrator has an existing Zone in the active warehouse
> **When** the System Administrator creates a 5-level Bin (`Zone -> Aisle -> Rack -> Tier -> Slot`, where Aisle and Rack are 1–4 ASCII alphanumeric characters with single-digit numbers zero-padded to 2 digits, Tier is an unpadded positive integer `1..99`, and Slot is 1–4 ASCII alphanumeric characters preserved after trim/uppercase) with storage mode (`static` or `dynamic`), an optional Pick Sequence (positive integer `≥ 1`, duplicates allowed with canonical barcode address as deterministic tie-breaker), and up to four independently optional positive metric capacity limits with up to 2 decimal places (maximum weight in `kg`, maximum length, width, and height in `cm`), and later updates its storage mode, Pick Sequence, or capacity limits while the Bin is active and not frozen
> **Then** the system generates the unique hyphen-delimited uppercase canonical barcode address (`<ZONE>-<AISLE>-<RACK>-<TIER>-<SLOT>`, e.g., `STG-01-02-1-A`), derives and stores Tier Level directly from the numeric `Tier` segment (`1..99`, where `1` is the lowest floor level) as an immutable putaway preference hint, auto-assigns `(warehouse highest existing Pick Sequence across all active and inactive Bins, or 0 if none) + 10` when Pick Sequence is omitted in a `Storage` Zone (leaving it unset in non-Storage Zones), records the Bin as active, confirms creation, and persists the updated mutable attributes while keeping the canonical barcode address unchanged.
>
> — `spec.md §5, AC-03, verbatim` · full text: [spec.md](../spec.md)

### AC-06b (US-03) — error

> **Given** an Account Holder has already submitted 10 Bulk Bin Generator attempts (successful or rejected, across Custom and Sandbox Warehouses combined) within the trailing 60-second window
> **When** the Account Holder submits another Bulk Bin Generator request before the window resets
> **Then** the system blocks the request with zero Bins created and explains in plain language that the bulk-generation rate limit has been reached and how many seconds to wait before retrying.
>
> — `spec.md §5, AC-06b, verbatim` · full text: [spec.md](../spec.md)

### AC-10 (US-05) — happy

> **Given** an authorized Warehouse Manager / Supervisor views an active Bin in the active warehouse
> **When** the Warehouse Manager / Supervisor places a Soft Freeze on an unfrozen Bin using a freeze Reason Code (`Damaged Rack / Safety Hazard`, `Quality / Contamination Hold`, `Inventory Discrepancy / Cycle Count`, `Blocked Access / Maintenance`, or `Other`; with `Short-Pick Discrepancy` reserved for downstream automatic freezes) or lifts an existing Soft Freeze using an unblock Reason Code (`Issue Resolved / Repaired`, `Count / Audit Verified`, `Freeze Placed in Error`, or `Other`), providing a mandatory explanation when `Other` is chosen (and an optional note for other codes)
> **Then** the system updates the Bin's Soft Freeze state, appends an immutable freeze history record containing actor, timestamp, action, Reason Code, and explanation/note, confirms the change, and displays a non-blocking readiness warning if zero active unfrozen Bins remain warehouse-wide across all Zones of that operational type.
>
> — `spec.md §5, AC-10, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Promote staged migrations `01`–`04` from `docs/features/warehouse-topology/migrations/` to `migrations/0009`–`0012` preserving exact paired `.up.sql` and `.down.sql` SQL.
- [ ] Add Drizzle table definitions (`zones`, `bins`, `binFreezeEvents`, `topologyBulkRateLimitEvents`) matching exact SQL types, constraints, and indexes in `src/shared/db/schema/topology.ts`.
- [ ] Re-export topology tables from `src/shared/db/schema/index.ts`.
- [ ] Verify migration round-trip (`pnpm db:migrate` → `pnpm db:rollback` × 4 → `pnpm db:migrate`) when PostgreSQL 18 is available (or in CI).

## Edge cases

| Case | Behaviour |
|---|---|
| `DELETE FROM warehouses` (`Danger Zone`) | `ON DELETE CASCADE` on `zones`, `bins`, and `bin_freeze_events` removes all topology rows atomically with zero `RESTRICT` cascade-order errors. |
| Deleted `Account Holder` referenced by `bin_freeze_events.actor_user_id` | `ON DELETE SET NULL` preserves the append-only freeze history row with `actor_user_id = NULL`. |
| Attempt to insert an inactive frozen Bin (`is_active = FALSE, is_frozen = TRUE`) | PostgreSQL `CHECK (is_active OR NOT is_frozen)` rejects the row at the database layer. |
| Attempt to insert `reason_code = 'other'` with blank `note` | PostgreSQL `CHECK` constraint rejects the insert at the database layer. |

## Definition of Done

- [ ] Staged migrations `01`–`04` are promoted to live `migrations/0009`–`0012`, and apply/rollback/re-apply cleanly against PostgreSQL 18.
- [ ] `src/shared/db/schema/topology.ts` matches every column, constraint, and index in the SQL migrations and is re-exported from `src/shared/db/schema/index.ts`.
- [ ] Every Hard Rule inlined above still holds (zero premature Step 5 virtual-location columns).
- [ ] `pnpm typecheck` and `pnpm lint` pass cleanly.
