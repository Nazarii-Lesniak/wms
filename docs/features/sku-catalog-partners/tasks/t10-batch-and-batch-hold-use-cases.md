---
id: T10
title: "Implement Batch registration and Supervisor Batch Hold use cases"
layer: "app"
deps: ["T2", "T7", "T8"]
blocks: ["T12"]
acs: ["AC-09", "AC-09b", "AC-10", "AC-10b", "AC-13"]
files_hint:
  - "src/modules/catalog/application/batches-use-cases.ts"
  - "src/modules/catalog/application/batch-holds-use-cases.ts"
  - "src/modules/catalog/application/batches-and-holds.test.ts"
owner: "Nazarii Lesniak"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T10 — Implement Batch registration and Supervisor Batch Hold use cases

## Place in the sequence

- **Blocked by:** T2 — Domain normalization/invariants, T7 — Batch/Hold/Partner/RateLimit repositories, T8 — `CatalogUsagePort` & SKU use cases · **Blocks:** T12 — Facade, Zod & Server Actions · **Wave:** 4 (parallel application branch — runs alongside T9 and T11).
- **Lane:** Own lane (`batches-use-cases.ts`, `batch-holds-use-cases.ts`).

## Why (user story)

> **As a** Warehouse Manager / Supervisor
> **I want** to place or lift a Batch Hold with a mandatory Reason Code, inspect the append-only hold history, and see any affected active allocations
> **So that** quarantined or recalled lots are immediately blocked from new outbound allocations with an accountable audit trail.
>
> — `spec.md §4, US-06, verbatim` · full text: [spec.md](../spec.md)

This task implements `US-05` (`createBatch`, pre-use `updateBatchDates`, unused `deleteBatch`) for `WMS Operator / Dispatcher` and `US-06` (`placeBatchHold`, `releaseBatchHold` with append-only `batch_hold_events` and affected active allocation surface) exclusively for `Warehouse Manager / Supervisor`.

## Inlined context

> `Service` locks target Batch row (`FOR UPDATE`). If unheld: updates `is_held` + `current_hold_reason_code` and appends `batch_hold_events` row, then queries `CatalogUsagePort` for affected active allocations. If already held: rolls back transaction (no audit row appended).
>
> — `sad.md §6, Critical flow 2, abridged` · full text: [sad.md](../sad.md)

> **Chosen:** Option 1 (`batches` materialized hold state + append-only `batch_hold_events`). Any `Batch` with `>= 1` row in `batch_hold_events` becomes permanently ineligible for date edits or hard-deletion (`AC-09b`), even if the hold is later lifted.
>
> — `adr/0006, Decision outcome & Neutral consequences, abridged` · full text: [ADR-0006](../adr/0006-persist-batch-hold-state-with-append-only-hold-events.md)

> **Hard rule:** `placeBatchHold` and `releaseBatchHold` must re-verify `Warehouse Manager / Supervisor` role (`WMS Operator / Dispatcher` denied `AC-13`) and work regardless of whether the parent SKU is active or inactive (`AC-10`), while registering a new `Batch` requires an active `track_batches = true` SKU (`AC-09b`).
>
> — `spec.md §5 & §6.1, abridged` · full text: [spec.md](../spec.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [ADR-0006](../adr/0006-persist-batch-hold-state-with-append-only-hold-events.md)) and follow it. Do not guess.

## Data delta

Mutates `batches` (`FOR UPDATE`) and appends immutable rows to `batch_hold_events` (`0017`, `0018`) inside `withTransaction()`.

— `data-model.md §Entities, batches & batch_hold_events, abridged` · full text: [data-model.md](../data-model.md)

## API contract

Application operations backing: `createBatch`, `updateBatchDates`, `deleteBatch`, `placeBatchHold` (returns updated Batch, newest event, `affected_active_allocations_count`, `open_picking_tasks_count`), `releaseBatchHold`.

— `contracts/openapi.yaml §paths /catalog/skus/{sku_id}/batches* & /catalog/batches/{batch_id}/*, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

### AC-09 (US-05) — happy
> **Given** an authorized WMS Operator / Dispatcher manages a Batch in the active warehouse (the target SKU must be active and have `track_batches` enabled to register a new Batch; existing strictly unused Batches may still be hard-deleted even if the parent SKU is later deactivated)
> **When** the WMS Operator / Dispatcher registers a Batch with a non-empty normalized batch number (trimmed uppercase ASCII alphanumeric or hyphen/underscore/dot/slash with no internal whitespace, 1–64 characters, unique per `(warehouse, SKU, batch_number)`), an optional manufacturing date, and an expiry date (mandatory when `requires_expiry` is enabled on the SKU, optional otherwise), or updates manufacturing/expiry dates or hard-deletes a strictly unused Batch that has zero stock, zero document references, and zero Batch Hold history records
> **Then** the system records the Batch in that warehouse with unheld status, displays its lot and expiry metadata alongside the SKU, persists allowed pre-use date corrections (enforcing `requires_expiry` and date order), and permanently removes strictly unused Batches upon deletion.
>
> — `spec.md §5, AC-09, verbatim` · full text: [spec.md](../spec.md)

### AC-09b (US-05) — error
> **Given** an authorized WMS Operator / Dispatcher attempts to register, edit, or delete a Batch
> **When** the target SKU is inactive during new Batch creation or has `track_batches` disabled, the SKU has `requires_expiry` enabled and `expiry_date` is omitted, `expiry_date` is earlier than the provided manufacturing date, the batch number is blank or violates the 1–64 character uppercase ASCII lot format (no internal whitespace or unsupported characters), the normalized batch number matches any existing Batch (including case or outer whitespace variants) for that SKU in the warehouse, or the operator attempts to modify the batch number, edit dates, or hard-delete a Batch that already has stock, document references, or any Batch Hold history
> **Then** the system blocks the action without mutating or silently overwriting existing Batch data and explains the exact validation, duplicate-lot conflict, or post-use immutability invariant in plain language.
>
> — `spec.md §5, AC-09b, verbatim` · full text: [spec.md](../spec.md)

### AC-10 (US-06) — happy
> **Given** an authorized Warehouse Manager / Supervisor inspects an existing Batch in the active warehouse (regardless of whether the parent SKU is currently active or inactive)
> **When** the Warehouse Manager / Supervisor places a Batch Hold on an unheld Batch using a hold Reason Code (`Quality / Contamination Hold`, `Supplier Recall`, `Damaged / Compromised Lot`, `Expired / Near-Expiry Hold`, or `Other`) or lifts an existing Batch Hold using a release Reason Code (`Issue Resolved / Cleared`, `Re-inspection Passed`, `Hold Placed in Error`, or `Other`), with a mandatory explanation when `Other` is selected
> **Then** the system updates the Batch Hold state, appends an immutable hold-history record containing actor, timestamp, action, Reason Code, and explanation/note, blocks new outbound allocations for that Batch while keeping stock visible, and surfaces any active allocations or open picking counts reported by the cross-module usage boundary.
>
> — `spec.md §5, AC-10, verbatim` · full text: [spec.md](../spec.md)

### AC-10b (US-06) — error
> **Given** an authorized Warehouse Manager / Supervisor attempts to change a Batch Hold state
> **When** the Batch is already in the requested hold state, or the Reason Code or required `Other` explanation is missing or blank
> **Then** the system blocks the action without appending a history record and explains in plain language that the Batch is already in that state or that a valid Reason Code and explanation are required.
>
> — `spec.md §5, AC-10b, verbatim` · full text: [spec.md](../spec.md)

### AC-13 (US-01, US-02, US-03, US-04, US-05, US-06, US-07, US-08) — authorization
> **Given** an Account Holder lacks active membership in a target Custom Warehouse, or holds an active membership whose current selected role lacks privilege for the requested mutation (such as a `Picker / Storekeeper` attempting catalog edits, or a `WMS Operator / Dispatcher` attempting to place or lift a Batch Hold)
> **When** the caller attempts to read, search, or mutate any SKU Category, SKU, thumbnail, SKU Packaging, Batch, Batch Hold, or Partner
> **Then** the system re-verifies warehouse membership and active role on every operation, completely hides existence across non-member tenants, denies unauthorized role actions in plain language, and leaves all catalog, Batch Hold, and external media state unchanged.
>
> — `spec.md §5, AC-13, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Implement `createBatch`, `updateBatchDates`, and `deleteBatch` in `src/modules/catalog/application/batches-use-cases.ts` (enforcing `track_batches`, `requires_expiry`, date order, and post-use `countHoldEventsInTx + CatalogUsagePort` immutability).
- [ ] Implement `placeBatchHold` and `releaseBatchHold` in `src/modules/catalog/application/batch-holds-use-cases.ts` (Supervisor-only, row lock, same-state conflict, `Other` note validation, append audit event, surface `CatalogUsagePort` active allocations).
- [ ] Write unit tests in `src/modules/catalog/application/batches-and-holds.test.ts` covering operator vs supervisor RBAC, inactive parent SKU hold/delete parity, and `CatalogUsagePort` doubles.

## Edge cases

| Case | Behaviour |
|---|---|
| `WMS Operator / Dispatcher` attempts `placeBatchHold` | Denied with `FORBIDDEN` (`catalog.supervisor_required`) (`AC-13`) |
| `updateBatchDates` or `deleteBatch` after a Batch Hold was placed AND released | `countHoldEventsInTx >= 1` permanently blocks date edits and hard-delete (`AC-09b`) |
| `placeBatchHold` on already-held Batch | Rolls back with `CONFLICT` (`catalog.batch_already_held`) and zero appended audit row (`AC-10b`) |

## Definition of Done

- [ ] `batches-use-cases.ts` and `batch-holds-use-cases.ts` satisfy `AC-09`, `AC-09b`, `AC-10`, `AC-10b`, and `AC-13`.
- [ ] Unit tests in `src/modules/catalog/application/batches-and-holds.test.ts` pass cleanly.
- [ ] `pnpm typecheck`, `pnpm lint`, and `pnpm test:unit` pass cleanly.
