---
id: T5
title: "Implement Drizzle topology repositories and sliding-window bulk rate-limit repository"
layer: "infra"
deps: ["T1", "T2"]
blocks: ["T6", "T7"]
acs: ["AC-02", "AC-06b", "AC-09", "AC-13", "AC-14"]
files_hint:
  - "src/modules/topology/infrastructure/"
owner: "Nazarii Lesniak"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T5 — Implement Drizzle topology repositories and sliding-window bulk rate-limit repository

## Place in the sequence

- **Blocked by:** T1 — Promote topology SQL migrations (01–04) and add Drizzle schema, T2 — Implement topology domain invariants, snake-route generator, and freeze unions · **Blocks:** T6 — Implement Zone CRUD, individual Bin CRUD, and read-only topology query use cases, T7 — Implement BinOccupancyPort, Bulk Bin Generator, Bin lifecycle, and Soft Freeze use cases · **Wave:** 2 (infrastructure persistence).
- **Lane:** Own lane (`src/modules/topology/infrastructure/`).

## Why (user story)

> **As a** System Administrator
> **I want** to generate multiple Bins at once from aisle, rack, tier, and slot ranges with automatic step-10 snake-route Pick Sequence assignment and pre-commit quota validation
> **So that** I can set up an entire manual-rack aisle in seconds without manually entering repetitive bin forms or misordering pick paths.
>
> — `spec.md §4, US-03, verbatim` · full text: [spec.md](../spec.md)

This task implements the PostgreSQL 18 / Drizzle persistence adapters for `zones`, `bins`, append-only `bin_freeze_events`, and the advisory-locked sliding-window `topology_bulk_rate_limit_events` pre-flight check.

## Inlined context

> `infrastructure/` owns Drizzle repositories for `zones`, `bins`, `bin_freeze_events` (`ADR-0002`), and `topology_bulk_rate_limit_events` (`ADR-0005`). Every repository query explicitly filters by verified `warehouse_id`.
>
> — `sad.md §5 & §8, Building block view & AuthZ, abridged` · full text: [sad.md](../sad.md)

> Before the bulk-generation transaction opens, a short transaction locks per user (`pg_advisory_xact_lock`), deletes expired rows (`attempted_at <= now - 60s`), counts rows in `(now - 60s, now]`, rejects with `RATE_LIMITED` and exact `retryAfterSeconds = ceil((oldestAttempt + 60s - now) / 1000)` when `>= 10`, or inserts 1 row and commits so rejected batches remain counted.
>
> — `adr/0005, Considered options (Option 1), verbatim` · full text: [ADR-0005](../adr/0005-enforce-bulk-generation-rate-limit-via-postgresql-sliding-window-log.md)

> **Hard rule:** `bin_freeze_events` is strictly append-only (no update/delete repository methods exposed); `drizzle-orm/neon-http` is banned by Biome; single-Bin `SELECT ... FOR UPDATE` and batch inserts execute inside `withTransaction()`.
>
> — `adr/0002 & sad.md §8, abridged` · full text: [sad.md](../sad.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [data-model.md](../data-model.md) · [adr/](../adr/)) and follow it. Do not guess.

## Data delta

Queries and writes across the 4 topology tables using the indexes defined in `data-model.md`:

| Repository | Table(s) | Key queries & indexes used |
|---|---|---|
| `ZoneRepository` | `zones`, `bins` | List zones with `total_bin_count`/`active_bin_count` (`uq_zones_warehouse_code`, `idx_bins_warehouse_zone_id`), create/update/delete scoped by `warehouse_id`, populated-Zone count |
| `BinRepository` | `bins`, `zones`, `bin_freeze_events` | Filtered directory (`ORDER BY pick_sequence ASC NULLS LAST, canonical_address ASC` via `idx_bins_warehouse_pick_sequence_address`) with latest freeze reason, `lockBinForUpdate(tx, warehouseId, binId)` (`uq_bins_warehouse_id_id`), `countActiveBins`, `getMaxPickSequence`, batch collision lookup (`uq_bins_warehouse_canonical_address`), batch insert, warehouse-wide Zone-type readiness count (`idx_bins_warehouse_active_frozen`) |
| `BinFreezeEventRepository` | `bin_freeze_events`, `users` | Append-only `insert(tx, event)`, `hasFreezeHistory(tx, warehouseId, binId)`, newest-first timeline with `users.display_name` (`idx_bin_freeze_events_warehouse_bin_created`) |
| `BulkRateLimitRepository` | `topology_bulk_rate_limit_events` | Pre-flight `consumeBulkAttempt(userId, now)` with per-user `pg_advisory_xact_lock`, opportunistic delete `<= now - 60s`, trailing 60s count & oldest timestamp (`idx_topology_bulk_rate_limit_events_user_attempted`) |

— `data-model.md §Entities & §Indexes, abridged` · full text: [data-model.md](../data-model.md)

## API contract

Internal — no API surface.

## Acceptance criteria

### AC-02 (US-01) — domain invariant

> **Given** a Zone in the active warehouse already contains at least one Bin (active or inactive)
> **When** the System Administrator attempts to change the Zone's code or operational type, or attempts to delete the Zone
> **Then** the system blocks the action atomically and explains in plain language that a populated Zone's code and operational type are immutable and that a Zone must contain zero active and zero inactive Bins before it can be deleted.
>
> — `spec.md §5, AC-02, verbatim` · full text: [spec.md](../spec.md)

### AC-06b (US-03) — error

> **Given** an Account Holder has already submitted 10 Bulk Bin Generator attempts (successful or rejected, across Custom and Sandbox Warehouses combined) within the trailing 60-second window
> **When** the Account Holder submits another Bulk Bin Generator request before the window resets
> **Then** the system blocks the request with zero Bins created and explains in plain language that the bulk-generation rate limit has been reached and how many seconds to wait before retrying.
>
> — `spec.md §5, AC-06b, verbatim` · full text: [spec.md](../spec.md)

### AC-09 (US-04) — cross-context

> **Given** a Bin holds any inventory balance (on-hand, allocated, or expected stock) or is referenced by an open warehouse task in downstream operational modules, or has any historical inventory movement, completed task, or Soft Freeze history record (evaluated live for Soft Freeze history and via a pluggable cross-module occupancy boundary defaulting to unoccupied in Wave 3 until Steps 5–7 wire live inventory and task sources), or a System Administrator is working in the Sandbox Warehouse
> **When** the System Administrator attempts to deactivate a currently occupied or open-task-referenced Bin, attempts to hard-delete a Bin with any current or historical movement, task, or Soft Freeze history record, or creates or reactivates Bins in the Sandbox Warehouse
> **Then** the system blocks deactivation of the occupied or open-task-referenced Bin naming the active stock or task occupancy invariant (verified in Step 3 via controlled test doubles for stock/task occupancy), blocks hard-deletion of any historically used or previously frozen Bin instructing the administrator to softly deactivate it instead to preserve audit history, and enforces an independent 200-active-Bin ceiling inside the Sandbox Warehouse without counting Sandbox Bins against the Custom Warehouse Free-tier 100-Bin cap (blocking further Sandbox additions at 200 with guidance to deactivate Bins or reset the Sandbox).
>
> — `spec.md §5, AC-09, verbatim` · full text: [spec.md](../spec.md)

### AC-13 (US-06) — happy

> **Given** any active warehouse member (Picker / Storekeeper, WMS Operator / Dispatcher, Receiver, Checker, Packer, Loader / Shipper, Inventory Auditor, System Administrator, or Warehouse Manager / Supervisor) opens the warehouse topology directory on desktop or mobile
> **When** the member browses, filters, or searches by Zone, Zone type, canonical barcode address, storage mode, active/inactive status, or Soft Freeze status, or opens a Bin's details to inspect its Soft Freeze history
> **Then** the system displays matching Zones and Bins with their canonical barcode address, Pick Sequence, metric capacity limits, active state, Soft Freeze status, current freeze Reason Code (when frozen), and read-only append-only Soft Freeze history sorted newest-first (timestamp, action, Reason Code, explanation/note, and actor display name), while hiding Zone/Bin configuration and Soft Freeze action controls from roles that lack permission for them.
>
> — `spec.md §5, AC-13, verbatim` · full text: [spec.md](../spec.md)

### AC-14 (US-06) — authorization

> **Given** an Account Holder does not hold an active membership in a target Custom Warehouse
> **When** the Account Holder attempts to view, search, or mutate any Zone or Bin belonging to that warehouse
> **Then** the system denies access and hides the existence of the target warehouse's Zones and Bins completely so no cross-tenant topology data is disclosed.
>
> — `spec.md §5, AC-14, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Implement `ZoneRepository` in `src/modules/topology/infrastructure/zone-repository.ts` with `warehouse_id`-scoped CRUD, zone-code lookup, and active+inactive Bin counts.
- [ ] Implement `BinRepository` in `src/modules/topology/infrastructure/bin-repository.ts` with filtered/sorted directory query (`ORDER BY pick_sequence ASC NULLS LAST, canonical_address ASC`), latest freeze Reason Code join, `lockBinForUpdate`, `countActiveBins`, `getMaxPickSequence`, collision check, batch insert, and Zone-type readiness count.
- [ ] Implement append-only `BinFreezeEventRepository` in `src/modules/topology/infrastructure/bin-freeze-event-repository.ts` (insert, `hasFreezeHistory`, newest-first timeline joining `users.display_name`; strictly zero update/delete methods).
- [ ] Implement `BulkRateLimitRepository` in `src/modules/topology/infrastructure/bulk-rate-limit-repository.ts` using a short pre-flight `withTransaction()`, per-user `pg_advisory_xact_lock`, opportunistic expired-row delete, trailing 60s count, and `retryAfterSeconds` calculation.
- [ ] Add `src/modules/topology/infrastructure/index.ts` and repository unit/integration tests (`*.test.ts`).

## Edge cases

| Case | Behaviour |
|---|---|
| Cross-warehouse `zoneId` or `binId` queried with caller's `warehouseId` | Returns `null` / empty set — never leaks existence of another tenant's record. |
| `bin_freeze_events` row whose `actor_user_id` is `NULL` (deleted user) | Timeline query succeeds with `actorDisplayName: null` instead of dropping the row via `INNER JOIN` (use `LEFT JOIN users`). |
| 11th bulk attempt within trailing 60s when oldest attempt was 18s ago | Pre-flight tx returns `{ allowed: false, retryAfterSeconds: 42 }` without inserting an 11th row. |
| Warehouse has only inactive Bins with `pick_sequence = 50` | `getMaxPickSequence` scans both active and inactive Bins and returns `50` (next auto-assigned sequence is `60`). |

## Definition of Done

- [ ] All 4 Drizzle repositories exist under `src/modules/topology/infrastructure/` with strict `warehouse_id` scoping and zero `update`/`delete` methods on `BinFreezeEventRepository`.
- [ ] Repository tests verify directory sorting, `LEFT JOIN` freeze history, `MAX(pick_sequence)` across active+inactive rows, and sliding-window rate-limit `retryAfterSeconds`.
- [ ] Every Hard Rule inlined above still holds (no `drizzle-orm/neon-http`, no direct queries to `warehouses` table).
- [ ] `pnpm typecheck` and `pnpm lint` pass cleanly.
