---
id: T2
title: "Implement outbound and tasks domain state machines and invariants"
layer: "domain"
deps: []
blocks: ["T4", "T5", "T6", "T7", "T8", "T9"]
acs: ["AC-01", "AC-02", "AC-03", "AC-05", "AC-06", "AC-08", "AC-10", "AC-12", "AC-13b"]
files_hint:
  - "src/modules/outbound/domain/index.ts"
  - "src/modules/outbound/domain/order-state-machine.ts"
  - "src/modules/outbound/domain/reason-codes.ts"
  - "src/modules/outbound/domain/parcel-invariants.ts"
  - "src/modules/outbound/domain/snake-route-sorter.ts"
  - "src/modules/outbound/domain/outbound-domain.test.ts"
  - "src/modules/tasks/domain/putaway-state-machine.ts"
  - "src/modules/tasks/domain/tasks-domain.test.ts"
owner: "Backend Lead"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T2 — Implement outbound and tasks domain state machines and invariants

## Place in the sequence

- **Blocked by:** none · **Blocks:** `T4`, `T5`, `T6`, `T7`, `T8`, `T9` · **Wave:** 1 (parallel with `T1` migration and `T3` shared labels).
- **Lane:** own lane (pure domain layer, zero DB/React/Next imports).

## Why (user story)

> **As a** Warehouse Manager / Supervisor
> **I want** to mark or clear VIP priority on `New` or `Allocated` `Outbound Order` records, resolve `Checker` discrepancy holds (approving `Short-Shipped` with damaged units moved to `Quarantine` and verified physical shortages written off to `lost_and_found`, or cancelling with a `Putback Task`), resolve `Soft Freeze`, `Batch Hold`, or expired-lot supervisor holds (re-allocating after unfreeze, hold lift, or replenishment, approving `Short-Shipped` if at least 1 eligible `good` unit is already picked, or cancelling with `Quarantine` routing for expired/held units and `Putback Task` for remaining `good` units), reclaim stalled `In Picking` tasks and virtual carts, and cancel post-pick orders (`In Picking`, `Picked`, `Checked`, or `Packed` to `Cancelled`) with a mandatory `Reason Code` spawning mandatory `Putback Task` work
> **So that** urgent orders jump the queue and every floor exception, bin freeze, lot hold, or late cancellation is resolved under auditable supervisor oversight with zero stranded transit stock.
>
> — `spec.md §4, US-02, verbatim` · full text: [spec.md](../spec.md)

This task implements all pure TypeScript domain state machines, per-flow `Reason Code` catalogs, parcel completeness rules, advisory `Pick Sequence` snake-route sorting, and extended `tasks` domain guards.

## Inlined context

> Orthogonal non-destructive `hold_kind` fields (`checker_discrepancy`, `soft_freeze`, `batch_hold`, `expired_batch`) preserve the underlying lifecycle stage (`in_picking`, `picked`, `checked`, `packed`) so supervisor resolution cleanly resumes, advances `Short-Shipped`, or cancels.
>
> — `sad.md §4, pillar 6 / ADR-0006, abridged` · full text: [ADR-0006](../adr/0006-orchestrate-outbound-writes-synchronously-in-acid-transactions-with-single-winner-shipped-and-non-destructive-supervisor-holds.md)

> **Hard rule:** `src/modules/*/domain/**` cannot import `react`, `next`, `drizzle-orm`, `@/shared/db/*`, outer layers, or deep cross-module paths (`biome.json`).
>
> — `docs/architecture-map.md §Conventions, verbatim` · full text: [architecture-map.md](../../../architecture-map.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [data-model.md](../data-model.md) · [adr/](../adr/)) and follow it. Do not guess.

## Data delta

No DB changes.

## API contract

Internal — no API surface.

## Acceptance criteria

### AC-02 — error
> **Given** an authorized WMS Operator / Dispatcher is creating, editing, allocating, or cancelling an `Outbound Order` in the active warehouse
> **When** the WMS Operator / Dispatcher selects an inactive or supplier-only Partner, submits zero lines or duplicate SKU lines, enters a non-positive or non-integer `Base UoM` quantity, references an inactive SKU or mismatched `SKU Packaging`, attempts to edit or remove an order after it has left `New`, or attempts to allocate an order when any line lacks sufficient eligible `good` `Available Stock` in active unfrozen `Storage` Bin locations (excluding expired lots in warehouse-local time and `Batch Hold` lots)
> **Then** the system blocks the action atomically with zero allocation mutations, keeps the order in `New` on allocation shortfall, and explains in plain language which validation rule failed or the exact per-SKU available shortfall.
>
> — `spec.md §5, AC-02, verbatim` · full text: [spec.md](../spec.md)

### AC-10 — error
> **Given** an authorized Packer interacts with outbound packing in the active warehouse
> **When** the Packer attempts to pack or modify parcel assignments on an order not in `Checked` state (including one under `Checker` discrepancy hold), create zero `Shipping Parcel` packages or leave verified units unassigned across parcels, enter invalid custom label millimeter dimensions outside width `30..210 mm` or height `20..297 mm`, or stage parcels into a non-`Expedition`, inactive, or `Soft Freeze` `Bin`
> **Then** the system blocks the operation and explains in plain language which packing, parcel-assignment, label-dimension, or destination-bin rule failed without altering order status or stock balances.
>
> — `spec.md §5, AC-10, verbatim` · full text: [spec.md](../spec.md)

### AC-12 — domain invariant
> **Given** outbound operations are running in an active warehouse with shared `Packing` or `Expedition` Bin locations and concurrent floor workers
> **When** a Loader / Shipper attempts to confirm loading before every distinct `Shipping Parcel` (`1/N` through `N/N`) is scanned or scans a parcel belonging to a different `Outbound Order`, any actor attempts to cancel or edit a `Shipped` order, a Picker / Storekeeper attempts to claim a picking or `Putback Task` while already holding an `In Progress` floor task, or a cancellation, discrepancy, or shipment attempts to consume bound transit stock belonging to another order co-mingled in the same `Packing` or `Expedition` `Bin`
> **Then** the system blocks the action atomically and names the violated parcel-completeness, terminal-shipment, single-active-task, or per-order-reservation invariant in plain language, preserving exact per-order stock isolation and zero-sum ledger reconciliation.
>
> — `spec.md §5, AC-12, verbatim` · full text: [spec.md](../spec.md)

### AC-13b — error
> **Given** an authorized Picker / Storekeeper is claiming or executing a `Putback Task` in the active warehouse
> **When** the worker attempts to place putback stock into an inactive, `Soft Freeze`, non-`Storage`, wrong-SKU `static`, or over-capacity `Bin`, submits a manual target-`Bin` override without a valid `Reason Code` (or explanation when `other`), attempts to abort a cart-origin `Putback Task` (which must be completed or supervisor-reassigned after physical handoff), or attempts to claim a staging-origin `Putback Task` while already holding another `In Progress` floor task
> **Then** the system blocks the action atomically and explains the violated placement, override-reason, cart-ownership, or single-active-task rule in plain language without mutating `Stock Quant` balances or task state.
>
> — `spec.md §5, AC-13b, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Implement `order-state-machine.ts` (all 8 statuses, orthogonal `hold_kind`, terminal `shipped`/`cancelled` guards, pre-pick vs post-pick cancel authority check) in `src/modules/outbound/domain/`.
- [ ] Implement `reason-codes.ts` with all 4 typed outbound `Reason Code` catalogs + mandatory trimmed explanation check when `'other'`.
- [ ] Implement `parcel-invariants.ts` (100% unit assignment check across `1..N`, parcel barcode completeness set equality, `<= 50` parcels) and `snake-route-sorter.ts` (`pick_sequence ASC`, canonical address tie-breaker).
- [ ] Extend `src/modules/tasks/domain/putaway-state-machine.ts` for `pick`, `putback`, `blind_recount`, `bound_pending`, and cart-origin abort prohibition.
- [ ] Write comprehensive pure unit tests in `outbound-domain.test.ts` and `tasks-domain.test.ts`.

## Edge cases

| Case | Behaviour |
|---|---|
| `other` reason code with whitespace-only explanation | Rejected with `VALIDATION_ERROR` |
| Edit/cancel on terminal `shipped` order | Rejected with `CONFLICT` naming terminal shipment invariant |
| Abort on `outbound_cancel_cart` `Putback Task` | Rejected with `CONFLICT` instructing completion or supervisor reassignment |
| Parcel assignment sum != verified line/batch qty | Rejected with `VALIDATION_ERROR` naming exact unassigned/over-assigned SKU |

## Definition of Done

- [ ] `pnpm test:unit` passes for `outbound-domain.test.ts` and `tasks-domain.test.ts`
- [ ] Zero restricted imports in `domain/**`
- [ ] `pnpm typecheck` and `pnpm lint` clean
