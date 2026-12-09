---
id: T12
title: "Add PostgreSQL 18 concurrency/security integration tests and desktop + mobile Playwright E2E suite"
layer: "tests"
deps: ["T1", "T11"]
blocks: []
acs: ["AC-01", "AC-02", "AC-05", "AC-06", "AC-06b", "AC-08", "AC-09", "AC-10", "AC-12", "AC-13", "AC-14"]
files_hint:
  - "src/modules/topology/topology.integration.test.ts"
  - "tests/e2e/warehouse-topology.spec.ts"
owner: "Nazarii Lesniak"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T12 — Add PostgreSQL 18 concurrency/security integration tests and desktop + mobile Playwright E2E suite

## Place in the sequence

- **Blocked by:** T1 — Promote topology SQL migrations (01–04) and add Drizzle schema, T11 — Build SCR-01 (Topology Directory) and SCR-03 (Bin Detail & Freeze History) pages · **Blocks:** None (final verification task before `/sdd:review`). · **Wave:** 7 (end-to-end & concurrency verification).
- **Lane:** Own lane (`src/modules/topology/topology.integration.test.ts`, `tests/e2e/warehouse-topology.spec.ts`).

## Why (user story)

> **As a** System Administrator
> **I want** to generate multiple Bins at once from aisle, rack, tier, and slot ranges with automatic step-10 snake-route Pick Sequence assignment and pre-commit quota validation
> **So that** I can set up an entire manual-rack aisle in seconds without manually entering repetitive bin forms or misordering pick paths.
>
> — `spec.md §4, US-03, verbatim` · full text: [spec.md](../spec.md)

This task verifies all concurrency, quota, rate-limit, occupancy-port, security/RBAC, and desktop + mobile bilingual E2E quality gates (`QG-1`, `QG-2`, `QG-3`) against PostgreSQL 18 and Playwright (`desktop-chromium` + `mobile-chromium` Pixel 7).

## Inlined context

> - **QG-1 (Concurrency, quota & address integrity):** Vitest integration concurrency suite (`pnpm test:integration`) running parallel `Promise.all` requests against `postgres:18-alpine` asserting `0` active-Bin quota breaches (`>100` Custom / `>200` Sandbox), `0` duplicate canonical addresses across active+inactive rows, zero partial batches on bulk rejection, trailing 60s 11th-attempt `RATE_LIMITED` across Custom+Sandbox combined, `BinOccupancyPort` test doubles (`AC-09`), cross-tenant hide-existence (`AC-14`), and stale-role server denials (`AC-12`).
> - **QG-3 (Mobile & desktop bilingual layout stability and parity):** Playwright `desktop-chromium` and `mobile-chromium` (Pixel 7) E2E checks (`pnpm test:e2e`) asserting `CLS <= 0.1`, bounding-box hit targets `>= 44px` on mobile interactive controls, and end-to-end Zone/Bin/Bulk/Soft Freeze/Browse flows in both `uk` (default) and `en`.
>
> — `sad.md §10, QG-1 & QG-3, abridged` · full text: [sad.md](../sad.md)

> **Hard rule:** Use synthetic `example.test` emails only in test fixtures; inspect numeric `response.status` (never `response.statusText`); local Windows sandbox lacks Docker PG 18, so ensure tests skip cleanly or target `DATABASE_URL` and pass in GitHub Actions CI.
>
> — `data-model.md §Test fixtures & AGENTS.md, abridged` · full text: [data-model.md](../data-model.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [data-model.md](../data-model.md) · [screens.md](../screens.md)) and follow it. Do not guess.

## Data delta

No DB changes (uses `buildTestZone`, `buildTestBin`, `buildTestFreezeEvent`, and `buildTestBinOccupancyProvider` fixtures from `data-model.md §Test fixtures`).

## API contract

Tests all 13 operations end-to-end via application/Server Action boundaries and UI flows (`SCR-01`–`SCR-07`).

— `contracts/openapi.yaml & screens.md, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

### AC-01 (US-01) — happy

> **Given** an authorized System Administrator is working in an active warehouse
> **When** the System Administrator creates a Zone with a unique zone code (2–8 ASCII alphanumeric characters `A–Z`, `0–9`, no spaces or hyphens), a non-empty display name, and one of the five operational types (`Receiving`, `Storage`, `Quarantine`, `Packing`, or `Expedition`), updates the Zone's code, type, or display name while it contains zero Bins (active or inactive), updates its display name after it contains Bins, or deletes an empty Zone containing zero active and zero inactive Bins
> **Then** the system trims and normalizes the zone code to uppercase, records the Zone in that warehouse, confirms creation, persists the allowed updates (preserving code and type once populated), and permanently removes an empty Zone upon deletion.
>
> — `spec.md §5, AC-01, verbatim` · full text: [spec.md](../spec.md)

### AC-02 (US-01) — domain invariant

> **Given** a Zone in the active warehouse already contains at least one Bin (active or inactive)
> **When** the System Administrator attempts to change the Zone's code or operational type, or attempts to delete the Zone
> **Then** the system blocks the action atomically and explains in plain language that a populated Zone's code and operational type are immutable and that a Zone must contain zero active and zero inactive Bins before it can be deleted.
>
> — `spec.md §5, AC-02, verbatim` · full text: [spec.md](../spec.md)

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

### AC-12 (US-05) — authorization

> **Given** an active warehouse member whose current selected role in the warehouse is not Warehouse Manager / Supervisor (such as System Administrator or Picker / Storekeeper) attempts to freeze or unblock a Bin, or a member whose current selected role is not System Administrator attempts to create, edit, deactivate, or delete a Zone or Bin
> **When** the member submits the unauthorized action
> **Then** the system re-verifies the caller's active role and warehouse membership, denies the action in plain language, and leaves the Zone or Bin state unchanged.
>
> — `spec.md §5, AC-12, verbatim` · full text: [spec.md](../spec.md)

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

- [ ] Write PostgreSQL 18 integration tests in `src/modules/topology/topology.integration.test.ts` covering:
  - Parallel `Promise.all` single-Bin + Bulk + Reactivate concurrency at the `100` Custom cap and `200` Sandbox ceiling (`0` breaches, `0` duplicates).
  - Atomic bulk rollback on address collision with inactive Bin and trailing 60s 11th-attempt `RATE_LIMITED` across Custom + Sandbox combined.
  - `BinOccupancyPort` controlled test doubles (`hasCurrentStock`, `hasOpenTasks`, `hasHistoricalMovements`, `hasCompletedTasks`) + live `bin_freeze_events` hard-delete guard.
  - Cross-tenant hide-existence (`404`), stale-role server denials (`403`), and `Danger Zone` warehouse cascade deletion.
- [ ] Write Playwright E2E tests in `tests/e2e/warehouse-topology.spec.ts` running on `desktop-chromium` and `mobile-chromium` (Pixel 7) in `uk` (default) and `en`:
  - Admin creates Zone, runs Bulk Bin Generator, edits/deactivates/reactivates Bin, verifies readiness warning.
  - Supervisor places & lifts Soft Freeze (`SCR-07`) and inspects newest-first timeline (`SCR-03`).
  - Picker browses/filters `SCR-01` and inspects `SCR-03` read-only with zero mutation buttons.
  - Assert `CLS <= 0.1` and mobile interactive hit targets `>= 44px`.

## Edge cases

| Case | Behaviour |
|---|---|
| Two concurrent `bulkGenerateBins` requests of 60 Bins each on a fresh Custom Warehouse | Exactly 1 succeeds (`60` active Bins), 1 rejects atomically (`422 QUOTA_EXCEEDED`, `0` partial rows). |
| 10 failed bulk attempts followed by 1 valid bulk attempt within 60s across Custom + Sandbox | 11th attempt is rejected with `429 RATE_LIMITED` and positive `retryAfterSeconds`. |
| `Danger Zone` warehouse deletion after creating Zones, Bins, and Freeze events | Cascades cleanly with 0 orphan rows in `zones`, `bins`, or `bin_freeze_events`. |

## Definition of Done

- [ ] `src/modules/topology/topology.integration.test.ts` passes against PostgreSQL 18 verifying concurrency, quotas, rate limiting, occupancy doubles, RBAC, and tenant isolation.
- [ ] `tests/e2e/warehouse-topology.spec.ts` passes on both `desktop-chromium` and `mobile-chromium` (Pixel 7) in `uk` and `en` with `CLS <= 0.1` and `>= 44px` mobile touch targets.
- [ ] Full CI gate (`pnpm typecheck`, `pnpm lint`, `pnpm test:unit`, `pnpm test:integration`, `pnpm test:e2e`, `pnpm build`) is green.
