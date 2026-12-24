---
id: T11
title: "Wire cross-module IoC hooks and non-redacted prior-view logging"
layer: "wiring"
deps: ["T4", "T5", "T6", "T10"]
blocks: ["T19", "T20"]
acs: ["AC-13"]
files_hint:
  - "src/instrumentation.ts"
  - "src/modules/inventory/service.ts"
  - "src/modules/inbound/service.ts"
  - "src/modules/outbound/service.ts"
  - "src/modules/audit/application/prior-view-wiring.test.ts"
owner: "Nazarii Lesniak"
estimate: "S"
context_budget: "S"
status: "done"
step: "COMMIT"
---

# T11 — Wire cross-module IoC hooks and non-redacted prior-view logging

## Place in the sequence

- **Blocked by:** T4 — topology freeze holds, T5 — tasks blind recount, T6 — inventory settle + redact, T10 — adjustment + hold UCs & service · **Blocks:** T19 — PG18 integration tests, T20 — Playwright E2E tests · **Wave:** 6 (parallel with T12/T14).
- **Lane:** own lane (`src/instrumentation.ts` + thin IoC logger hooks in `inventory`, `inbound`, `outbound`).

## Why (user story)

> **As an** Inventory Auditor, System Administrator, Warehouse Manager / Supervisor, or Picker / Storekeeper
> **I want** expected `Stock Quant` and `Stock Ledger` balances (plus campaign target-`SKU` filters and all variance numbers) hidden/redacted during active `Inventory Auditor` sessions (with an *"expected stock may have been viewed"* audit badge whenever an `Account Holder` viewed inventory, inbound, outbound, or supervisor balances before submitting), role revocation and departure guards plus the persistent `Active Task/Cart Banner` for `in_progress` `Blind Recount Task` holders, and consistent single-active-task-per-worker enforcement across all floor task types
> **So that** blind audits cannot be bypassed through other workspace tabs and active recounts never leave workers or racks stranded.
>
> — `spec.md §4, US-05, verbatim` · full text: [spec.md](../spec.md)

Registers `audit` occupancy blockers, `Active Task/Cart Banner` resume path for `blind_recount`, and a decoupled `setBalanceViewLogger` port across `inventory`, `inbound`, and `outbound` inside `src/instrumentation.ts`.

## Inlined context

> `src/instrumentation.ts` registers `audit` hooks into `setBinOccupancyProvider` (block Bin edit/deactivate/remove on active recount or pending adjustment) and `setActiveWorkProvider` (block `inventory_auditor` role revoke/removal/leave on `in_progress` recount).
>
> — `sad.md §8, Cross-Module IoC Wiring, verbatim` · full text: [sad.md](../sad.md)

> **Hard rule:** Respect Biome `noImportCycles` and `noRestrictedImports`: `inventory`, `inbound`, and `outbound` must NOT import `@/modules/audit`. Register callbacks centrally in `src/instrumentation.ts`.
>
> — `sad.md §2 & §5, Modular boundaries, abridged` · full text: [sad.md](../sad.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([sad.md](../sad.md) · [spec.md](../spec.md) · [adr/0005](../adr/0005-server-side-auditor-redaction-and-coarse-prior-view-ledger.md)) and follow it. Do not guess.

## Data delta

No DDL changes. Triggers `audit_balance_view_logs` upserts strictly through the injected `recordNonRedactedBalanceViewInTx` callback.

## API contract

Internal — no API surface.

## Acceptance criteria

### AC-13 — cross-context

> **Given** `cycle-counts-audit` operates alongside `outbound`, `inventory`, `topology`, `warehouses`, and `tasks` in the same warehouse
> **When** (a) outbound `Short-Pick` places a `short_pick` `Freeze Hold` and queues a deduplicated `Blind Recount Task` on a `Bin` later targeted by a `Cycle Count Campaign`; (b) a `Warehouse Manager / Supervisor` submits a manual `lost_and_found` adjustment against a `Soft Freeze` `Bin` versus approving a `Discrepancy Adjustment` against an audit-frozen `Bin`; (c) a `cycle_count` `Freeze Hold` is placed on a `Storage` `Bin` holding `expected` `Putaway Task` or `Putback Task` commitments, or an actor attempts to edit, deactivate, or remove a `Bin` with any active `Freeze Hold`, active `Blind Recount Task`, or pending `Discrepancy Adjustment`; (d) a `System Administrator` attempts to revoke a member's `Inventory Auditor` role or remove the member, or an invited `Account Holder` attempts voluntary warehouse departure, while holding an `in_progress` `Blind Recount Task`; (e) an `Account Holder` holding an `in_progress` `Blind Recount Task` switches active role via `Role Switcher`, or accesses any **non-redacted** balance-bearing view (`inventory` stock/ledger, `inbound` `ASN`/`Putaway Task`, `outbound` `Outbound Order` and picking queues, `Cycle Count Campaign` target-`SKU` details, or `Discrepancy Adjustment` reviews/history — never redacted `Inventory Auditor` routes) before submitting a blind count; or (f) a dual-role worker holding an active `Putaway Task`, picking task, or `Putback Task` attempts to claim a `Blind Recount Task`
> **Then** (a) the `Cycle Count Campaign` links to the single existing `Blind Recount Task` without creating duplicate active tasks on that `Bin`; (b) manual `lost_and_found` adjustments stay blocked on `Soft Freeze` `Bin` locations while approved `Discrepancy Adjustment` settlements post atomically through the extended single-owner `inventory` boundary against the count's active audit `Freeze Hold`; (c) `topology` triggers `inventory` `expected`-commitment redirection on `cycle_count` freeze, and `Bin` edit, deactivation, or removal stays blocked until every hold, count, and pending adjustment clears; (d) role revocation, member removal, and voluntary departure are blocked until the `in_progress` `Blind Recount Task` is submitted or supervisor-reclaimed; (e) the shell displays the persistent `Active Task/Cart Banner` until cleared, and non-redacted prior access tracked at `(Account Holder, warehouse)` granularity stamps a visible *"expected stock may have been viewed"* audit notice on the submitted count; and (f) the single-active-task-per-worker rule applies uniformly across `Putaway Task`, picking, `Putback Task`, and `Blind Recount Task`.
>
> — `spec.md §5, AC-13, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Add `setBalanceViewLogger` (default no-op) to `src/modules/inventory/service.ts` (invoked on non-redacted `listStockQuants` and `listStockLedgerEntries` — never when `activeRole === "inventory_auditor"`), `src/modules/inbound/service.ts` (`listAsns`, `getAsnDetail`, `listQuarantineDispositions`), and `src/modules/outbound/service.ts` (`listOutboundOrders`, `getOutboundOrderDetail`).
- [ ] Update `src/instrumentation.ts` `setBinOccupancyProvider` to include `inspectActiveAuditBlockersInTx` in both `inspectBinOccupancy` (`hasOpenTasks` / `hasHistoricalMovementsOrTasks`) and the new `inspectActiveAuditBlockersInTx` hook used by `topology` `full_unblock`.
- [ ] Update `src/instrumentation.ts` `setActiveWorkProvider` so `activeTask.taskType === "blind_recount"` returns `owningRole: "inventory_auditor"`, `summary: "Blind recount task ..."`, and `resumePath: "/w/${warehouseId}/audit/recounts/${activeTask.id}"`.
- [ ] Register `recordNonRedactedBalanceViewInTx` into all 3 `setBalanceViewLogger` hooks inside `src/instrumentation.ts`.
- [ ] Add unit test `src/modules/audit/application/prior-view-wiring.test.ts` verifying redacted reads never invoke the logger while non-redacted reads do, and `blind_recount` returns the correct `ActiveWorkBanner` entry.

## Edge cases

| Case | Behaviour |
|---|---|
| `Inventory Auditor` opens `/inventory` or `/inventory/ledger` | Logger NOT called (`audit_balance_view_logs` unchanged) |
| Same `Account Holder` switches role to `picker` and opens `/outbound` or `/inbound`, then switches back and submits count | Logger upserts `(warehouse_id, user_id)`; submission stamps `prior_balance_viewed_flag = true` |
| `Bin` has `Pending Review` `Discrepancy Adjustment` with zero open tasks | `inspectBinOccupancy` blocks Bin edit/deactivate/remove via `inspectActiveAuditBlockersInTx` |

## Definition of Done

- [ ] `src/modules/audit/application/prior-view-wiring.test.ts` passes under `pnpm test:unit`.
- [ ] Biome `noImportCycles` and `noRestrictedImports` pass with zero cross-module boundary violations.
- [ ] `pnpm typecheck` and `pnpm lint` clean.
