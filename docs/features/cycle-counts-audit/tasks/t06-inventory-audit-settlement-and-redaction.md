---
id: T6
title: "Add inventory audit settlement facade and auditor read redaction"
layer: "app"
deps: ["T1", "T3"]
blocks: ["T9", "T10", "T11"]
acs: ["AC-06", "AC-07", "AC-11", "AC-13"]
files_hint:
  - "src/modules/inventory/application/audit-settlement.ts"
  - "src/modules/inventory/infrastructure/inventory-query-repository.ts"
  - "src/modules/inventory/service.ts"
  - "src/modules/inventory/application/audit-settlement.test.ts"
owner: "Nazarii Lesniak"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T6 — Add inventory audit settlement facade and auditor read redaction

## Place in the sequence

- **Blocked by:** T1 — Promote freeze-hold and task-audit migrations with Drizzle schema, T3 — Implement audit domain rules, reason codes, and Zod schemas · **Blocks:** T9 — Implement campaign launch/cancel and blind recount use cases, T10 — Implement adjustment settlement, freeze-hold facades, and audit service, T11 — Wire cross-module IoC hooks and non-redacted prior-view logging · **Wave:** 2 (parallel with T2, T4, T5, T7).
- **Lane:** own lane (`src/modules/inventory/`; serialized before T11 which also edits `inventory/service.ts`).

## Why (user story)

> **As an** Inventory Auditor, System Administrator, Warehouse Manager / Supervisor, or Picker / Storekeeper
> **I want** expected `Stock Quant` and `Stock Ledger` balances (plus campaign target-`SKU` filters and all variance numbers) hidden/redacted during active `Inventory Auditor` sessions (with an *"expected stock may have been viewed"* audit badge whenever an `Account Holder` viewed inventory, inbound, outbound, or supervisor balances before submitting), role revocation and departure guards plus the persistent `Active Task/Cart Banner` for `in_progress` `Blind Recount Task` holders, and consistent single-active-task-per-worker enforcement across all floor task types
> **So that** blind audits cannot be bypassed through other workspace tabs and active recounts never leave workers or racks stranded.
>
> — `spec.md §4, US-05, verbatim` · full text: [spec.md](../spec.md)

Adds the single-owner in-transaction `settleAuditDiscrepancyInTx` primitive (preserving manual `lost_and_found` freeze protection), read helpers for campaign target resolution & baseline capture, and server-side `Inventory Auditor` redaction on `listStockQuants` and `listStockLedgerEntries`.

## Inlined context

> **Chosen:** Option 1. Participates in `audit`'s `withResultTransaction()`, bypasses manual `isFrozen` rejection only for audit settlement (verifying an active audit hold exists), checks `on_hand` baseline drift per `(SKU, Batch, Quality Status)` tuple, enforces `on_hand >= allocated` on write-offs and `Storage -> Quarantine` reclassifications, checks warehouse-local expiry at approval time, and posts balanced zero-sum `Stock Ledger` rows stamped with `cycle_count_variance`.
>
> — `adr/0004-whole-bin-atomic-discrepancy-settlement-with-on-hand-baseline-check.md §Decision outcome, abridged` · full text: [adr/0004](../adr/0004-whole-bin-atomic-discrepancy-settlement-with-on-hand-baseline-check.md)

> **Hard rule:** Lock order `warehouses -> documents -> tasks -> locations -> stock_quants -> stock_ledger`. Zero non-zero `Stock Ledger` drifts. Manual `createLostAndFoundAdjustment` stays blocked on `Soft Freeze` bins.
>
> — `docs/adr/0003 & sad.md §1, §2, abridged` · full text: [sad.md](../sad.md)

> **Hard rule:** When `activeRole === "inventory_auditor"`, `listStockQuants` and `listStockLedgerEntries` omit quantities/balances from returned DTOs and exclude balance/SKU-in-bin predicates from SQL `WHERE` search filters.
>
> — `adr/0005-server-side-auditor-redaction-and-coarse-prior-view-ledger.md §Decision outcome, abridged` · full text: [adr/0005](../adr/0005-server-side-auditor-redaction-and-coarse-prior-view-ledger.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([sad.md](../sad.md) · [adr/0004](../adr/0004-whole-bin-atomic-discrepancy-settlement-with-on-hand-baseline-check.md) · [adr/0005](../adr/0005-server-side-auditor-redaction-and-coarse-prior-view-ledger.md)) and follow it. Do not guess.

## Data delta

| Table | Columns touched | Change |
|---|---|---|
| `stock_quants` | `on_hand`, `allocated`, `expected`, `quality_status`, `sku_id`, `batch_id`, `bin_id` | read + atomic locked update via `inventory` |
| `stock_ledger_entries` | `movement_kind = 'adjustment'`, `reason_code = 'cycle_count_variance'`, `from/to` bin & `lost_and_found` | append zero-sum entries (zero DDL changes) |

— `data-model.md §header, abridged` · full text: [data-model.md](../data-model.md)

## API contract

Internal module facades exported on `@/modules/inventory` (`service.ts`): `settleAuditDiscrepancyInTx`, `listBinOnHandBaselineInTx`, `listActiveStorageBinIdsForSkusInTx`, `inspectBinsAllocatedExpectedInTx`, `evaluateAuditAdvisoryWarningsInTx`, plus `activeRole`-aware redaction inside `listStockQuants` and `listStockLedgerEntries`. Errors: `INSUFFICIENT_STOCK` (`allocated_stock_protected`), `CONFLICT` (`stale_on_hand_baseline`, `missing_quarantine_bin`), `LOCATION_FROZEN`.

— `contracts/openapi.yaml, approveDiscrepancyAdjustment error rules, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

### AC-06 — happy

> **Given** an authorized Warehouse Manager / Supervisor opens a whole-`Bin` `Discrepancy Adjustment` in `Pending Review` (displaying matched, shorted, omitted-as-`0`, surplus, swapped-`Batch` pairs, `Batch Hold` and warehouse-local expiry badges, `Unmatched Finding` items, `static`-bin and weight-limit advisory warnings, and any *"expected stock may have been viewed"* audit badge)
> **When** the Warehouse Manager / Supervisor either chooses **Approve** (automatically stamping the `cycle_count_variance` `Reason Code`, using one auto-preselected default active unfrozen `Quarantine` Zone `Bin` at the adjustment level with optional per-row override when multiple exist for any `defect` or `quarantine` `Unmatched Finding` or surplus expired / `Batch Hold` lot, and re-linking any `SKU` / `Batch` newly registered or activated by a `WMS Operator / Dispatcher` onto its `Unmatched Finding` row before settling — whereas typoed or false findings with no real catalog item must be handled via **Reject** for a clean recount, never silently deleted) or chooses **Reject** with a mandatory `Reason Code` (plus free-text explanation when `other`)
> **Then** on **Approve**, the system re-verifies the live `Stock Quant` `on_hand` balance per `(SKU, Batch, Quality Status)` tuple against the count submission baseline (ignoring unrelated `allocated` or `expected` counter changes while still enforcing live `on_hand >= allocated`), evaluates `Batch` expiry for surplus routing against the warehouse-local calendar date **at Approval time**, atomically posts balanced zero-sum compensating `Bin <-> lost_and_found` `Stock Ledger` entries referencing the `Discrepancy Adjustment` and `cycle_count_variance` `Reason Code` (assigning `quarantine` `Quality Status` to surplus expired / `Batch Hold` lots, `defect` to physically damaged findings, and `quarantine` to suspect findings; when expected `good` units are physically found as `defect` / `quarantine`, reclassifying up to the minimum of expected `good` and found units directly via `Storage -> Quarantine Zone Bin` and posting any excess via `lost_and_found -> Quarantine Zone Bin`; and routing newly discovered `defect` / `quarantine` or surplus expired / `Batch Hold` units via `lost_and_found -> Quarantine Zone Bin`), advances and closes linked `Cycle Count Campaign` records when all their `Bin` counts settle, and releases only `cycle_count` and `short_pick` `Freeze Hold` records (leaving any manual supervisor `Freeze Hold` active); on **Reject**, the system closes `attempt N` as rejected, keeps the `Bin` frozen, and spawns a fresh `open` `Blind Recount Task` (`attempt + 1`) that in a `Custom Warehouse` blocks the prior `Account Holder` from claiming it—evaluated dynamically **at Claim time**—whenever at least one other active accepted member (excluding `Pending Invitation` seats and deactivated memberships) holds `Inventory Auditor` or `Warehouse Owner` authority (otherwise allowing same-auditor recount with an audit badge; in a `Sandbox Warehouse`, allowing same-auditor claim with a warning badge).
>
> — `spec.md §5, AC-06, verbatim` · full text: [spec.md](../spec.md)

### AC-07 — domain invariant

> **Given** a `Warehouse Manager / Supervisor` is reviewing one or more whole-`Bin` `Discrepancy Adjustment` records in an active warehouse
> **When** any actor attempts partial-line approval inside one `Bin` count, attempts to approve a negative variance or `Storage -> Quarantine` reclassification that would reduce physical `good` `on_hand` below `allocated`, attempts to approve an adjustment whose live `Stock Quant` `on_hand` balance per `(SKU, Batch, Quality Status)` drifted since count submission, submits concurrent duplicate Approve or Reject decisions, attempts to approve an unrecognized `Batch`, inactive `SKU`, or unlisted `SKU` `Unmatched Finding` before it is registered or activated by a `WMS Operator / Dispatcher` and re-linked to the finding row, or attempts to route a `defect`, `quarantine`, or surplus expired / `Batch Hold` finding when zero active unfrozen `Quarantine` Zone `Bin` locations exist
> **Then** the system blocks the settlement atomically and names the violated whole-`Bin` decision, `allocated` protection (directing the supervisor to cancel or re-allocate the blocking `Outbound Order` first or reject for a fresh recount), stale-snapshot, single-winner, catalog-registration, or `Quarantine` availability invariant in plain language, while never blocking a valid physically confirmed surplus solely due to rack weight limits or `static`-bin primary-`SKU` preferences (displaying an advisory warning instead).
>
> — `spec.md §5, AC-07, verbatim` · full text: [spec.md](../spec.md)

### AC-11 — happy

> **Given** an authenticated warehouse member holding any of the 9 operational roles accesses `Cycle Count Campaign`, `Blind Recount Task`, `Discrepancy Adjustment`, or inventory stock and ledger screens on mobile or desktop
> **When** the member browses, searches, or filters records by status, `Zone`, `Bin`, `SKU`, or assignee
> **Then** the system shows only active-warehouse records in `uk` (default) or `en` with full desktop and mobile parity, pauses periodic queue refresh when the browser tab is hidden or the user is idle for more than 90 seconds, and whenever the active role is `Inventory Auditor`, hides and redacts campaign titles/labels when `SKU`-scoped, campaign target-`SKU` filters/criteria, expected `SKU` lists, `Stock Quant` balances, `Stock Ledger` quantities, `Discrepancy Adjustment` detail rows and outcome tags (`matched`, `shorted`, `missing-in-full`, `surplus`), and all variance amounts (both pending and settled)—showing only campaign status/progress counts, `Bin` addresses, adjustment status (`Pending Review` / `Approved` / `Rejected`), timestamps, and the auditor's own submitted raw count lines, while ensuring search and filter queries never match redacted fields.
>
> — `spec.md §5, AC-11, verbatim` · full text: [spec.md](../spec.md)

### AC-13 — cross-context

> **Given** `cycle-counts-audit` operates alongside `outbound`, `inventory`, `topology`, `warehouses`, and `tasks` in the same warehouse
> **When** (a) outbound `Short-Pick` places a `short_pick` `Freeze Hold` and queues a deduplicated `Blind Recount Task` on a `Bin` later targeted by a `Cycle Count Campaign`; (b) a `Warehouse Manager / Supervisor` submits a manual `lost_and_found` adjustment against a `Soft Freeze` `Bin` versus approving a `Discrepancy Adjustment` against an audit-frozen `Bin`; (c) a `cycle_count` `Freeze Hold` is placed on a `Storage` `Bin` holding `expected` `Putaway Task` or `Putback Task` commitments, or an actor attempts to edit, deactivate, or remove a `Bin` with any active `Freeze Hold`, active `Blind Recount Task`, or pending `Discrepancy Adjustment`; (d) a `System Administrator` attempts to revoke a member's `Inventory Auditor` role or remove the member, or an invited `Account Holder` attempts voluntary warehouse departure, while holding an `in_progress` `Blind Recount Task`; (e) an `Account Holder` holding an `in_progress` `Blind Recount Task` switches active role via `Role Switcher`, or accesses any **non-redacted** balance-bearing view (`inventory` stock/ledger, `inbound` `ASN`/`Putaway Task`, `outbound` `Outbound Order` and picking queues, `Cycle Count Campaign` target-`SKU` details, or `Discrepancy Adjustment` reviews/history — never redacted `Inventory Auditor` routes) before submitting a blind count; or (f) a dual-role worker holding an active `Putaway Task`, picking task, or `Putback Task` attempts to claim a `Blind Recount Task`
> **Then** (a) the `Cycle Count Campaign` links to the single existing `Blind Recount Task` without creating duplicate active tasks on that `Bin`; (b) manual `lost_and_found` adjustments stay blocked on `Soft Freeze` `Bin` locations while approved `Discrepancy Adjustment` settlements post atomically through the extended single-owner `inventory` boundary against the count's active audit `Freeze Hold`; (c) `topology` triggers `inventory` `expected`-commitment redirection on `cycle_count` freeze, and `Bin` edit, deactivation, or removal stays blocked until every hold, count, and pending adjustment clears; (d) role revocation, member removal, and voluntary departure are blocked until the `in_progress` `Blind Recount Task` is submitted or supervisor-reclaimed; (e) the shell displays the persistent `Active Task/Cart Banner` until cleared, and non-redacted prior access tracked at `(Account Holder, warehouse)` granularity stamps a visible *"expected stock may have been viewed"* audit notice on the submitted count; and (f) the single-active-task-per-worker rule applies uniformly across `Putaway Task`, picking, `Putback Task`, and `Blind Recount Task`.
>
> — `spec.md §5, AC-13, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Add `src/modules/inventory/application/audit-settlement.ts` implementing `settleAuditDiscrepancyInTx`: verify active `short_pick`/`cycle_count` hold exists, lock `stock_quants` in deterministic order, verify live `on_hand` matches baseline per `(SKU, Batch, Quality Status)` (ignoring unrelated `allocated`/`expected` shifts), check `on_hand >= allocated` on negative variances & direct `Storage -> Quarantine` reclassifications, evaluate `Batch` expiry at approval-time warehouse-local date, split `min(expectedGood, found)` direct reclass + excess via `lost_and_found -> Quarantine`, route expired/`Batch Hold` surplus as `quarantine`, verify target `Quarantine` `Bin` is active and unfrozen, post zero-sum `Stock Ledger` pairs stamped `cycle_count_variance`.
- [ ] Add read helpers `listBinOnHandBaselineInTx`, `listActiveStorageBinIdsForSkusInTx` (`on_hand > 0` only, ignoring `expected`-only bins), `inspectBinsAllocatedExpectedInTx`, and non-blocking `evaluateAuditAdvisoryWarningsInTx` (`exceedsBinMaxWeight`, `staticBinPrimarySkuMismatch`).
- [ ] Update `src/modules/inventory/infrastructure/inventory-query-repository.ts` to redact quantities and exclude balance/SKU search predicates when `activeRole === "inventory_auditor"`.
- [ ] Export new facades from `src/modules/inventory/service.ts` (re-exported via `index.ts`).
- [ ] Write unit tests in `src/modules/inventory/application/audit-settlement.test.ts` covering drift rejection, `allocated` protection, direct reclass split, expiry-at-approval, zero-sum ledger balance, manual `lost_and_found` freeze preservation, and auditor read redaction.

## Edge cases

| Case | Behaviour |
|---|---|
| `allocated` or `expected` changed since submission, `on_hand` unchanged | Settlement succeeds as long as post-settlement `on_hand >= allocated` |
| Write-off or `Storage -> Quarantine` reclass drops `good on_hand < allocated` | Blocked with `INSUFFICIENT_STOCK` (`allocated_stock_protected`) directing supervisor to cancel/re-allocate blocking `Outbound Order` or Reject |
| `defect`/`quarantine` or expired surplus with zero active unfrozen `Quarantine` `Bin`s | Blocked with `CONFLICT` (`missing_quarantine_bin`) |
| Confirmed surplus exceeds `bins.max_weight_kg` or differs from `static` primary `SKU` | Allowed (never blocked); returns advisory warning flags |

## Definition of Done

- [ ] `src/modules/inventory/application/audit-settlement.test.ts` passes under `pnpm test:unit`.
- [ ] Existing `src/modules/inventory/application/adjustments-and-moves.test.ts` still confirms manual `lost_and_found` is blocked on frozen bins.
- [ ] Zero direct `stock_quants`/`stock_ledger_entries` writes added outside `src/modules/inventory`.
- [ ] `pnpm typecheck` and `pnpm lint` clean.
