---
id: T16
title: "Add PostgreSQL 18 concurrency integration suite and Playwright desktop/mobile E2E tests"
layer: "tests"
deps: ["T10", "T11", "T12", "T13", "T14", "T15"]
blocks: []
acs: ["AC-01", "AC-02", "AC-03", "AC-04", "AC-05", "AC-06", "AC-07", "AC-08", "AC-09", "AC-10", "AC-11", "AC-12", "AC-13", "AC-13b", "AC-14", "AC-15", "AC-16"]
files_hint:
  - "src/modules/outbound/application/outbound-concurrency.integration.test.ts"
  - "src/modules/outbound/application/outbound-authz.integration.test.ts"
  - "tests/e2e/outbound-fulfillment.spec.ts"
owner: "QA / Tech Lead"
estimate: "M"
context_budget: "L"   # justified: final cross-cutting verification task covering QG-1 concurrency, QG-2 NFRs/mobile E2E, and QG-3 9-role authz matrix across AC-01..AC-16
status: "done"
step: "COMMIT"
---

# T16 — Add PostgreSQL 18 concurrency integration suite and Playwright desktop/mobile E2E tests

## Place in the sequence

- **Blocked by:** `T10`, `T11`, `T12`, `T13`, `T14`, `T15` · **Blocks:** none (final wave) · **Wave:** 6.
- **Lane:** own lane (integration and E2E test suites).

## Why (user story)

> **As a** Loader / Shipper
> **I want** to scan every distinct `Shipping Parcel` label (`1/N` through `N/N`) staged at the `Expedition` Zone `Bin` and atomically confirm truck loading (`Packed -> Shipped`), writing off the order's bound transit stock to Virtual Location `shipped`
> **So that** incomplete multi-box shipments and duplicate write-offs are prevented and every dispatched unit balances to zero in the `Stock Ledger`.
>
> — `spec.md §4, US-06, verbatim` · full text: [spec.md](../spec.md)

This task verifies end-to-end correctness under concurrency, full 9-role RBAC + cross-tenant isolation, zero-sum `Stock Ledger` & `stock_quants.quantity_allocated` reconciliation, and Playwright desktop + mobile (`Pixel 7`) UX/NFR targets.

## Inlined context

> **QG-1:** 0 double-claimed picking or `Putback Task` records, 0 double-shipped orders, 0 stranded virtual-cart balances after cancellation or reclaim, 0 cross-order transit reservation collisions in co-mingled `Packing`/`Expedition` bins, and 0 non-zero `Stock Ledger` drifts (`SUM(stock_ledger_entries)` == 0 and `stock_quants.quantity_allocated == SUM(outbound_active_allocations)`).
> **QG-2:** 0 polling requests when hidden/idle `> 90s`, client PDF `<= 400 ms`, `CLS <= 0.1`, mobile touch targets `>= 44px`.
> **QG-3:** 9 roles × all outbound mutations authz matrix + cross-tenant `404` + `outbound_write` `429` burst test.
>
> — `sad.md §10, QG-1..QG-3, abridged` · full text: [sad.md](../sad.md)

> **Hard rule:** Invoke `registerWorkspaceCrossModuleProviders()` in `beforeAll` of every integration test suite; use `@example.test` synthetic identities only (zero PII).
>
> — `sad.md §11 & data-model.md §Test fixtures, abridged` · full text: [data-model.md](../data-model.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [screens.md](../screens.md)) and follow it. Do not guess.

## Data delta

No DB changes (uses integration test fixture factories documented in `data-model.md §Test fixtures`).

## API contract

Exercises all 25 operations from `contracts/openapi.yaml` via integration use cases, Route Handlers, and Playwright UI flows.

— `contracts/openapi.yaml, full surface, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

### AC-12 — domain invariant
> **Given** outbound operations are running in an active warehouse with shared `Packing` or `Expedition` Bin locations and concurrent floor workers
> **When** a Loader / Shipper attempts to confirm loading before every distinct `Shipping Parcel` (`1/N` through `N/N`) is scanned or scans a parcel belonging to a different `Outbound Order`, any actor attempts to cancel or edit a `Shipped` order, a Picker / Storekeeper attempts to claim a picking or `Putback Task` while already holding an `In Progress` floor task, or a cancellation, discrepancy, or shipment attempts to consume bound transit stock belonging to another order co-mingled in the same `Packing` or `Expedition` `Bin`
> **Then** the system blocks the action atomically and names the violated parcel-completeness, terminal-shipment, single-active-task, or per-order-reservation invariant in plain language, preserving exact per-order stock isolation and zero-sum ledger reconciliation.
>
> — `spec.md §5, AC-12, verbatim` · full text: [spec.md](../spec.md)

### AC-15 — authorization
> **Given** an authenticated Account Holder lacks active membership in a target warehouse, or a warehouse member switches via `Role Switcher` to an operational role without mutation authority for the requested outbound action
> **When** the caller reads outbound orders, parcels, or tasks for a non-member warehouse, attempts order creation, editing, deletion, allocation, or pre-pick cancellation as a role other than `WMS Operator / Dispatcher` (with pre-pick cancellation also permitted for `Warehouse Manager / Supervisor`), attempts VIP priority toggle, post-pick cancellation, `Checker` discrepancy or hold resolution, or stalled task reclaim as a role other than `Warehouse Manager / Supervisor`, attempts picking or `Putback Task` execution as a role other than `Picker / Storekeeper`, attempts order checking or discrepancy flagging as a role other than `Checker`, attempts parceling or `Expedition` staging as a role other than `Packer` (with `Packed` parcel label re-printing permitted for `Packer` and `Loader / Shipper`), or attempts parcel load verification or `Shipped` write-off as a role other than `Loader / Shipper`
> **Then** the system hides non-member warehouse existence completely and denies unauthorized or stale-tab role mutations with a clear authorization explanation without mutating any order, task, or stock balance.
>
> — `spec.md §5, AC-15, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Write `src/modules/outbound/application/outbound-concurrency.integration.test.ts` running parallel `Promise.all` claim, `Short-Pick`, co-mingled `Packing`/`Expedition` bin, post-pick cancel, two-mode reclaim, and duplicate-ship races + zero-sum ledger & allocation reconciliation assertions.
- [ ] Write `src/modules/outbound/application/outbound-authz.integration.test.ts` verifying all 9 roles × all outbound mutations, cross-tenant hide-existence `404`, and `outbound_write` `429` burst.
- [ ] Write `tests/e2e/outbound-fulfillment.spec.ts` covering end-to-end `New -> Allocated -> In Picking (Simulate Scan + Short-Pick) -> Picked -> Checked -> Packed (2 parcels + vector PDF) -> Shipped`, post-pick cancel + `Putback Task`, `uk`/`en` switching, idle-90s polling pause, `CLS <= 0.1`, and `>= 44px` mobile (`Pixel 7`) targets.

## Edge cases

| Case | Behaviour |
|---|---|
| 5 parallel `confirmOrderShipment` calls on same `Packed` order | Exactly 1 succeeds (`Shipped`), 4 receive `CONFLICT`; `Stock Ledger` sum == 0 |
| 2 co-mingled orders in same `Packing` Bin; Order A cancelled | Only Order A's bound stock spawns `Putback Task`; Order B's reservation stays untouched |
| Concurrent `Short-Pick` on same `Bin` by 2 pickers | Exactly 1 open `blind_recount` task created in `warehouse_tasks` |

## Definition of Done

- [ ] `pnpm test:integration` passes with 0 concurrency, ledger, or allocation drifts
- [ ] `pnpm test:e2e` passes on both `desktop-chromium` and `mobile-chromium` (`Pixel 7`)
- [ ] `pnpm build`, `pnpm typecheck`, and `pnpm lint` clean
