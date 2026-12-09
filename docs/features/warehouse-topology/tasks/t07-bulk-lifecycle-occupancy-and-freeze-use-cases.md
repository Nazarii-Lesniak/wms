---
id: T7
title: "Implement BinOccupancyPort, Bulk Bin Generator, Bin lifecycle, and Soft Freeze use cases"
layer: "app"
deps: ["T2", "T3", "T5"]
blocks: ["T8"]
acs: ["AC-05", "AC-06", "AC-06b", "AC-07", "AC-08", "AC-09", "AC-10", "AC-11", "AC-12"]
files_hint:
  - "src/modules/topology/application/ports.ts"
  - "src/modules/topology/application/bulk-generate-use-case.ts"
  - "src/modules/topology/application/bin-lifecycle-use-cases.ts"
  - "src/modules/topology/application/soft-freeze-use-cases.ts"
owner: "Nazarii Lesniak"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T7 — Implement BinOccupancyPort, Bulk Bin Generator, Bin lifecycle, and Soft Freeze use cases

## Place in the sequence

- **Blocked by:** T2 — Implement topology domain invariants, snake-route generator, and freeze unions, T3 — Extend warehouses facade with lockWarehouseForUpdate and 9-role topology nav, T5 — Implement Drizzle topology repositories and sliding-window bulk rate-limit repository · **Blocks:** T8 — Wire topology service, public facade, Zod schemas, Server Actions, and error mapping · **Wave:** 3 (application layer — runs in parallel with T6).
- **Lane:** Own lane (`ports.ts`, `bulk-generate-use-case.ts`, `bin-lifecycle-use-cases.ts`, `soft-freeze-use-cases.ts` — disjoint from T6).

## Why (user story)

> **As a** Warehouse Manager / Supervisor
> **I want** to place or lift a Soft Freeze on an active Bin with a mandatory Reason Code (and explanation when required) and inspect its append-only freeze history
> **So that** problematic bins are immediately excluded from new allocations and putaway suggestions while preserving an accountable operational audit trail.
>
> — `spec.md §4, US-05, verbatim` · full text: [spec.md](../spec.md)

This task implements `BinOccupancyPort` + `noopBinOccupancyProvider` (`ADR-0004`), atomic Bulk Bin Generator with pre-flight sliding-window rate limiting (`ADR-0005`), Bin deactivate/delete/reactivate lifecycle guards (`US-04`), manual Supervisor Soft Freeze/unblock (`US-05`), and isolated internal transactional `applyAutomaticShortPickFreeze(tx, ...)` (`ADR-0006`).

## Inlined context

> **Chosen:** Option 1 (Transactional read-only IoC `BinOccupancyPort` owned by `topology/application/ports.ts`, returning `BinOccupancySnapshot` inside `tx`, defaulting to `noopBinOccupancyProvider` in Wave 3). `Soft Freeze` history checks are NOT delegated to `BinOccupancyPort` — they always execute live against `bin_freeze_events`.
>
> — `adr/0004, Decision outcome & Neutral, abridged` · full text: [ADR-0004](../adr/0004-isolate-wave-3-occupancy-guards-behind-transactional-bin-occupancy-port.md)

> Critical flow 1 (`bulkGenerateBins`): verify `system_administrator` → pre-flight rate-limit tx (`<= 10` / 60s across Custom+Sandbox, commit attempt even if batch fails) → validate range `1..100` → main tx `lockWarehouseForUpdate` → check quota (`100`/`200`) & active+inactive address collisions → batch insert with snake-route `max + 10` step `+10`.
> `US-04` (`deactivateBin` / `deleteBin` / `reactivateBin`): `system_administrator`; lock `bins` row (and `warehouses` row first on `reactivateBin`); block frozen (`423`), occupied (`hasCurrentStock` / `hasOpenTasks`), or historically used (`hasHistoricalMovements` / `hasCompletedTasks` / live `hasFreezeHistory`); return `zoneTypeReadinessWarning` when 0 active unfrozen Bins remain warehouse-wide for that Zone type.
> `US-05` (`softFreezeBin` / `unblockBin`): `warehouse_manager` only; manual freeze accepts strictly 5 manual codes (never `short_pick_discrepancy`); lock `bins` row; reject inactive or already-in-state with zero history row; append `bin_freeze_events` + readiness check.
>
> — `sad.md §6, Critical flows 1–2 & US-04/US-05, abridged` · full text: [sad.md](../sad.md)

> **Hard rule:** `applyAutomaticShortPickFreeze(tx, ...)` participates in the caller's transaction without manual Supervisor RBAC and is strictly isolated from `softFreezeBin` (`ADR-0006`).
>
> — `adr/0006, Decision outcome, abridged` · full text: [ADR-0006](../adr/0006-expose-typed-topology-facade-with-isolated-automatic-freeze-and-minimal-warehouses-extensions.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [openapi.yaml](../contracts/openapi.yaml) · [adr/](../adr/)) and follow it. Do not guess.

## Data delta

No DB changes (consumes repositories from T5 and `warehouses.lockWarehouseForUpdate` from T3).

## API contract

- `POST /api/v1/warehouses/{warehouse_id}/topology/bins/bulk` (`bulkGenerateBins`) → `201 BulkGenerateBinsResponse` · errors: `400`, `401`, `403`, `404`, `409 topology.bin_address_duplicate`, `422`, `429 topology.bulk_rate_limit_exceeded`.
- `POST /api/v1/warehouses/{warehouse_id}/topology/bins/{bin_id}/deactivate` (`deactivateBin`) → `200 BinDeactivateResponse` · errors: `401`, `403`, `404`, `409 topology.bin_has_active_stock | topology.bin_has_open_tasks | topology.bin_already_inactive`, `423`.
- `DELETE /api/v1/warehouses/{warehouse_id}/topology/bins/{bin_id}` (`deleteBin`) → `200 DeleteBinResponse` · errors: `401`, `403`, `404`, `409 topology.bin_has_history_use_deactivate`, `423`.
- `POST /api/v1/warehouses/{warehouse_id}/topology/bins/{bin_id}/reactivate` (`reactivateBin`) → `200 BinReactivateResponse` · errors: `401`, `403`, `404`, `409 topology.bin_already_active`, `422`.
- `POST /api/v1/warehouses/{warehouse_id}/topology/bins/{bin_id}/freeze` (`softFreezeBin`) → `200 BinFreezeMutationResponse` · errors: `400`, `401`, `403 topology.supervisor_required`, `404`, `409 topology.bin_inactive_freeze_blocked | topology.bin_already_frozen`.
- `POST /api/v1/warehouses/{warehouse_id}/topology/bins/{bin_id}/unblock` (`unblockBin`) → `200 BinUnblockMutationResponse` · errors: `400`, `401`, `403 topology.supervisor_required`, `404`, `409 topology.bin_inactive_freeze_blocked | topology.bin_already_unfrozen`.

— `contracts/openapi.yaml, operationIds bulkGenerateBins, deactivateBin, deleteBin, reactivateBin, softFreezeBin, unblockBin, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

### AC-05 (US-03) — happy

> **Given** an authorized System Administrator selects an existing Zone in the active warehouse with sufficient remaining active-Bin quota
> **When** the System Administrator runs the Bulk Bin Generator with inclusive integer ranges (`from ≤ to`) for Aisle, Rack, and Tier, and either an inclusive integer range or single-letter alphabetic range (`A–Z`) for Slot producing between 1 and 100 Bins, along with a shared storage mode (default `dynamic`) and optional shared metric capacity limits
> **Then** the system atomically creates all Bins in the range with normalized canonical barcode addresses and the shared attributes, assigns snake-route Pick Sequences traversing Aisles ascending, Racks ascending on odd Aisle numbers and descending on even Aisle numbers, Tiers ascending (bottom-to-top), and Slots ascending, starting at `(warehouse highest existing Pick Sequence across all active and inactive Bins, or 0 if none) + 10` in increments of 10 (using canonical barcode address as the deterministic tie-breaker), and confirms the total count created.
>
> — `spec.md §5, AC-05, verbatim` · full text: [spec.md](../spec.md)

### AC-06 (US-03) — domain invariant

> **Given** an authorized System Administrator is configuring a Custom Warehouse subject to the Free-tier 100-active-Bin cap
> **When** the System Administrator submits a Bulk Bin Generator range whose bounds are inverted (`from > to`), whose size exceeds 100 Bins, would push the warehouse's active Bins above 100 (including under concurrent creation requests), or contains any address colliding with an existing active or inactive Bin in that warehouse
> **Then** the system rejects the entire batch atomically with zero partial Bins created and explains the invalid range, the remaining active-Bin quota, or the conflicting canonical address.
>
> — `spec.md §5, AC-06, verbatim` · full text: [spec.md](../spec.md)

### AC-06b (US-03) — error

> **Given** an Account Holder has already submitted 10 Bulk Bin Generator attempts (successful or rejected, across Custom and Sandbox Warehouses combined) within the trailing 60-second window
> **When** the Account Holder submits another Bulk Bin Generator request before the window resets
> **Then** the system blocks the request with zero Bins created and explains in plain language that the bulk-generation rate limit has been reached and how many seconds to wait before retrying.
>
> — `spec.md §5, AC-06b, verbatim` · full text: [spec.md](../spec.md)

### AC-07 (US-04) — happy

> **Given** an authorized System Administrator manages an unfrozen Bin
> **When** the System Administrator hard-deletes an unused empty Bin (active or already inactive, with zero current or historical inventory movements, zero open or completed warehouse tasks, and zero Soft Freeze history records), or softly deactivates an active Bin with zero current stock balance and zero open warehouse tasks and later reactivates it while active-Bin quota remains
> **Then** the system permanently removes the unused Bin or marks the deactivated Bin inactive (excluding it from active operations and freeing one slot in the active-Bin quota), displays a non-blocking readiness warning if zero active unfrozen Bins remain warehouse-wide across all Zones of that operational type, and restores the Bin to active status upon reactivation.
>
> — `spec.md §5, AC-07, verbatim` · full text: [spec.md](../spec.md)

### AC-08 (US-04) — domain invariant

> **Given** a Custom Warehouse has reached 100 active Bins, a Bin currently has an active Soft Freeze, or a Bin is inactive
> **When** the System Administrator attempts to create a new Bin or reactivate an inactive Bin at the quota cap (including under concurrent requests), attempts to edit, deactivate, or delete a currently frozen Bin, or attempts to edit mutable attributes of an inactive Bin
> **Then** the system blocks the action and explains plainly that the Free-tier 100-active-Bin quota is full, that a Warehouse Manager / Supervisor must lift the Soft Freeze before topology changes are allowed, or that an inactive Bin must be reactivated before its attributes can be edited.
>
> — `spec.md §5, AC-08, verbatim` · full text: [spec.md](../spec.md)

### AC-09 (US-04) — cross-context

> **Given** a Bin holds any inventory balance (on-hand, allocated, or expected stock) or is referenced by an open warehouse task in downstream operational modules, or has any historical inventory movement, completed task, or Soft Freeze history record (evaluated live for Soft Freeze history and via a pluggable cross-module occupancy boundary defaulting to unoccupied in Wave 3 until Steps 5–7 wire live inventory and task sources), or a System Administrator is working in the Sandbox Warehouse
> **When** the System Administrator attempts to deactivate a currently occupied or open-task-referenced Bin, attempts to hard-delete a Bin with any current or historical movement, task, or Soft Freeze history record, or creates or reactivates Bins in the Sandbox Warehouse
> **Then** the system blocks deactivation of the occupied or open-task-referenced Bin naming the active stock or task occupancy invariant (verified in Step 3 via controlled test doubles for stock/task occupancy), blocks hard-deletion of any historically used or previously frozen Bin instructing the administrator to softly deactivate it instead to preserve audit history, and enforces an independent 200-active-Bin ceiling inside the Sandbox Warehouse without counting Sandbox Bins against the Custom Warehouse Free-tier 100-Bin cap (blocking further Sandbox additions at 200 with guidance to deactivate Bins or reset the Sandbox).
>
> — `spec.md §5, AC-09, verbatim` · full text: [spec.md](../spec.md)

### AC-10 (US-05) — happy

> **Given** an authorized Warehouse Manager / Supervisor views an active Bin in the active warehouse
> **When** the Warehouse Manager / Supervisor places a Soft Freeze on an unfrozen Bin using a freeze Reason Code (`Damaged Rack / Safety Hazard`, `Quality / Contamination Hold`, `Inventory Discrepancy / Cycle Count`, `Blocked Access / Maintenance`, or `Other`; with `Short-Pick Discrepancy` reserved for downstream automatic freezes) or lifts an existing Soft Freeze using an unblock Reason Code (`Issue Resolved / Repaired`, `Count / Audit Verified`, `Freeze Placed in Error`, or `Other`), providing a mandatory explanation when `Other` is chosen (and an optional note for other codes)
> **Then** the system updates the Bin's Soft Freeze state, appends an immutable freeze history record containing actor, timestamp, action, Reason Code, and explanation/note, confirms the change, and displays a non-blocking readiness warning if zero active unfrozen Bins remain warehouse-wide across all Zones of that operational type.
>
> — `spec.md §5, AC-10, verbatim` · full text: [spec.md](../spec.md)

### AC-11 (US-05) — error

> **Given** an authorized Warehouse Manager / Supervisor attempts to change a Bin's Soft Freeze state
> **When** the target Bin is inactive, the target Bin is already in the requested freeze state (freezing an already-frozen Bin or unblocking an already-unfrozen Bin), or the submitted Reason Code or required `Other` explanation is missing or blank
> **Then** the system blocks the action without appending a history record and explains in plain language that only active Bins can be frozen, the Bin is already in that state, or a valid Reason Code and non-empty explanation are required.
>
> — `spec.md §5, AC-11, verbatim` · full text: [spec.md](../spec.md)

### AC-12 (US-05) — authorization

> **Given** an active warehouse member whose current selected role in the warehouse is not Warehouse Manager / Supervisor (such as System Administrator or Picker / Storekeeper) attempts to freeze or unblock a Bin, or a member whose current selected role is not System Administrator attempts to create, edit, deactivate, or delete a Zone or Bin
> **When** the member submits the unauthorized action
> **Then** the system re-verifies the caller's active role and warehouse membership, denies the action in plain language, and leaves the Zone or Bin state unchanged.
>
> — `spec.md §5, AC-12, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Define `BinOccupancyPort` and `noopBinOccupancyProvider` in `src/modules/topology/application/ports.ts`.
- [ ] Implement `bulkGenerateBins` in `src/modules/topology/application/bulk-generate-use-case.ts` (pre-flight rate-limit tx → range/limit validation → main tx `lockWarehouseForUpdate` → quota & collision check → snake-route batch insert).
- [ ] Implement `deactivateBin`, `deleteBin`, and `reactivateBin` in `src/modules/topology/application/bin-lifecycle-use-cases.ts` (occupancy port + live freeze history + frozen/quota guards + warehouse-wide Zone-type readiness check).
- [ ] Implement `softFreezeBin`, `unblockBin`, and isolated internal `applyAutomaticShortPickFreeze(tx, ...)` in `src/modules/topology/application/soft-freeze-use-cases.ts`.
- [ ] Add unit tests in `src/modules/topology/application/bulk-lifecycle-freeze.test.ts` including `buildTestBinOccupancyProvider` doubles for every `AC-09` guard and `applyAutomaticShortPickFreeze` idempotency/audit behavior.

## Edge cases

| Case | Behaviour |
|---|---|
| `bulkGenerateBins` fails validation or quota check after pre-flight tx | Pre-flight attempt stays committed and counts toward the 10-attempt trailing 60s limit; 0 Bins created. |
| `deleteBin` on an unfrozen inactive Bin that was previously frozen and unblocked | Live `hasFreezeHistory` returns `true` → returns `409 topology.bin_has_history_use_deactivate`. |
| `deactivateBin` when test double returns `hasCurrentStock: true` or `hasOpenTasks: true` | Returns `409 topology.bin_has_active_stock` or `409 topology.bin_has_open_tasks`. |
| `System Administrator` attempts `softFreezeBin`, or `Warehouse Manager` attempts `deactivateBin` | Denied with `403 FORBIDDEN` (`topology.supervisor_required` / `topology.system_admin_required`). |

## Definition of Done

- [ ] Unit tests in `src/modules/topology/application/bulk-lifecycle-freeze.test.ts` pass covering `BinOccupancyPort` test doubles, bulk generation + rate-limit, lifecycle + readiness warnings, manual freeze/unblock, and `applyAutomaticShortPickFreeze`.
- [ ] Every Hard Rule inlined above still holds (lock order `warehouses -> bins`, zero `short_pick_discrepancy` in manual freeze).
- [ ] `pnpm typecheck` and `pnpm lint` pass cleanly.
