---
id: T16
title: "Build SCR-03 Recount Queue and SCR-04 Blind Count Execution Terminal"
layer: "ui"
deps: ["T12", "T14", "T18"]
blocks: ["T19", "T20"]
acs: ["AC-03", "AC-04", "AC-05", "AC-11", "AC-12"]
files_hint:
  - "src/modules/audit/presentation/recount-queue-client.tsx"
  - "src/modules/audit/presentation/blind-count-terminal-client.tsx"
  - "src/app/[locale]/w/[warehouseId]/audit/recounts/page.tsx"
  - "src/app/[locale]/w/[warehouseId]/audit/recounts/[taskId]/page.tsx"
  - "src/modules/audit/presentation/recounts-ui.test.ts"
owner: "Nazarii Lesniak"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T16 — Build SCR-03 Recount Queue and SCR-04 Blind Count Execution Terminal

## Place in the sequence

- **Blocked by:** T12 — campaign + recount ports, T14 — copy + polling + drafts, T18 — SCR-07 reclaim dialog (triggered from `SCR-03` `in_progress` row for supervisors) · **Blocks:** T19 — PG18 integration tests, T20 — Playwright E2E tests · **Wave:** 8 (parallel with T15).
- **Lane:** own lane (`recount-queue-client.tsx`, `blind-count-terminal-client.tsx`, `/audit/recounts/*`).

## Why (user story)

> **As an** Inventory Auditor
> **I want** to claim an open `Blind Recount Task` atomically from the shared queue (`Short-Pick`, `Cycle Count Campaign`, or rejected `attempt + 1`), see only the target `Bin` canonical address (no expected `SKU` list or quantities), scan every physical `SKU` / `SKU Packaging` (with live `Base UoM` conversion preview), `Batch`, and `Quality Status` via 3-way input (`USB` keyboard-wedge, mobile camera, or 1-tap `Simulate Scan`), confirm an empty shelf unconditionally when zero items are found, and record any `Unmatched Finding` (`defect` / `quarantine` stock in `Storage`, unknown `Batch`, or inactive/unlisted `SKU`)
> **So that** physical counts reflect shelf reality without confirmation bias, missed lots, or blocked submissions.
>
> — `spec.md §4, US-02, verbatim` · full text: [spec.md](../spec.md)

Builds `SCR-03` (Blind Recount Task Queue with Claim/Resume and Supervisor Reclaim trigger) and `SCR-04` (strictly blind full-`Bin` Execution Terminal with 3-way scanning, Q3 structured QR vs plain `SKU` manual `Batch`, `Unmatched Finding` capture, unconditional empty-`Bin` confirmation, and `claimToken` local drafts).

## Inlined context

> **SCR-03:** Browse/search/filter open and `in_progress` `Blind Recount Task` records with idle/visibility-gated refresh; claim atomically, resume, or open `SCR-07`.
> **SCR-04:** Target `Bin` address only; client-side draft keyed by `claimToken`; 3-way scan (`USB` wedge, camera, `Simulate Scan` over assigned `Bin` + general active catalog); live `SKU Packaging -> Base UoM` preview; `Unmatched Finding` capture; unconditional empty-`Bin` confirmation.
>
> — `ux-flows.md §Screen inventory, SCR-03 & SCR-04, abridged` · full text: [ux-flows.md](../ux-flows.md)

> **Open question carried forward (`spec.md` §8 Q3):** On `SCR-04`, structured QR labels auto-populate `(SKU, Batch, expiry)` while plain `SKU` scans require manual `Batch` entry with zero expected-lot hints.
>
> — `ux-flows.md §Platform decisions, verbatim` · full text: [ux-flows.md](../ux-flows.md)

> **Reuse (`docs/design-system.md`):** `DataTable`, `FilterBar`, `BarcodeScanInput` (`src/shared/ui/barcode-scan-input.tsx:26`), `CheckboxField`, `TextField`, `TextAreaField`, `SelectField`, `StatusBadge`, `ErrorAlert`, `EmptyState`, `PageSkeleton`, `Toast`, `Button` (`>= 44px`).
>
> — `docs/design-system.md §Component inventory, abridged` · full text: [design-system.md](../../../design-system.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([ux-flows.md](../ux-flows.md) · [spec.md](../spec.md) · [openapi.yaml](../contracts/openapi.yaml)) and follow it. Do not guess.

## Data delta

No DB changes (uses `blind-count-draft-store.ts` from T14 — zero server writes per scan).

## API contract

Consumes `listBlindRecountTasks` (`GET /recounts`), `claimBlindRecountTask` (`POST /recounts/{taskId}/claim`), `listBlindCountSimulateScanCatalog` (`GET /recounts/{taskId}/simulate-scan-catalog`), and `submitBlindCount` (`POST /recounts/{taskId}/submit`). Never displays expected quantities, variance amounts, or expected `Batch` lists.

— `contracts/openapi.yaml, recounts paths, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

### AC-03 — happy

> **Given** an authorized Inventory Auditor opens the shared task queue in an active warehouse containing an open `Blind Recount Task` (originating from a `Short-Pick`, a `Cycle Count Campaign`, or a rejected `attempt + 1` recount)
> **When** the Inventory Auditor claims the task atomically, views only the target `Bin` canonical address (with expected `SKU` lists and quantities hidden), scans every physically present `SKU` or `SKU Packaging` (with live `Base UoM` conversion preview), `Batch`, and `Quality Status` via USB keyboard-wedge, mobile camera, or 1-tap `Simulate Scan` (where `Simulate Scan` exposes only the assigned `Bin` barcode and the general active warehouse catalog—never filtered by or revealing the `Bin`'s expected `Stock Quant` rows or `Batch` codes; unexpected catalog items found on the shelf are allowed), confirms the shelf is physically empty unconditionally if zero items are scanned, and submits a count whose quantities match every expected `(SKU, Batch, Quality Status)` tuple with zero `Unmatched Finding` items
> **Then** the system closes the `Blind Recount Task` automatically with zero variance, advances and closes any linked `Cycle Count Campaign` whose `Bin` counts are all settled, and automatically releases only `cycle_count` and `short_pick` `Freeze Hold` records on that `Bin` (keeping any coexisting manual supervisor `Freeze Hold` active).
>
> — `spec.md §5, AC-03, verbatim` · full text: [spec.md](../spec.md)

### AC-04 — happy

> **Given** an authorized Inventory Auditor is executing an `in_progress` `Blind Recount Task` on a `Storage` `Bin`
> **When** the Inventory Auditor submits a count that omits one or more expected `(SKU, Batch, Quality Status)` tuples, records a positive or negative quantity difference (even ±1 `Base UoM`), records a swapped `Batch` pair, or logs any `Unmatched Finding` (`defect` or `quarantine` stock in `Storage`, an unrecognized `Batch` code, or an inactive or unlisted `SKU` code)
> **Then** the system treats every omitted expected tuple explicitly as counted `0` (recording a negative variance equal to the missing balance), blocks zero-variance auto-close, creates exactly one whole-`Bin` `Discrepancy Adjustment` in `Pending Review` containing all matched, shorted, missing-in-full, surplus, and `Unmatched Finding` rows together, links any waiting `Cycle Count Campaign`, and keeps the `Bin`'s audit `Freeze Hold` active.
>
> — `spec.md §5, AC-04, verbatim` · full text: [spec.md](../spec.md)

### AC-05 — error

> **Given** an authorized Inventory Auditor is claiming or executing a `Blind Recount Task` in the active warehouse
> **When** the Inventory Auditor scans a malformed barcode or a different `Bin` than assigned, enters a zero, non-integer, or negative quantity (every scanned count line requires an integer quantity of at least `1`; a physically empty shelf must use the unconditional empty-`Bin` confirmation), leaves `Batch` blank on a known batch-tracked `SKU` (an unrecognized code is allowed as an `Unmatched Finding`, whereas blank is blocked), attempts to submit zero scanned lines without checking the unconditional empty-`Bin` confirmation (identical UI regardless of whether expected stock exists), attempts to re-submit an already-closed count or a stale draft whose claim token was invalidated by supervisor reclaim, or attempts to claim a `Blind Recount Task` while already holding another `in_progress` floor task
> **Then** the system blocks the action atomically with a plain-language explanation without leaking whether the `Bin` holds expected stock (and without surfacing expected `Bin` items or `Batch` lists through `Simulate Scan`) and without altering task state or balances.
>
> — `spec.md §5, AC-05, verbatim` · full text: [spec.md](../spec.md)

### AC-11 — happy

> **Given** an authenticated warehouse member holding any of the 9 operational roles accesses `Cycle Count Campaign`, `Blind Recount Task`, `Discrepancy Adjustment`, or inventory stock and ledger screens on mobile or desktop
> **When** the member browses, searches, or filters records by status, `Zone`, `Bin`, `SKU`, or assignee
> **Then** the system shows only active-warehouse records in `uk` (default) or `en` with full desktop and mobile parity, pauses periodic queue refresh when the browser tab is hidden or the user is idle for more than 90 seconds, and whenever the active role is `Inventory Auditor`, hides and redacts campaign titles/labels when `SKU`-scoped, campaign target-`SKU` filters/criteria, expected `SKU` lists, `Stock Quant` balances, `Stock Ledger` quantities, `Discrepancy Adjustment` detail rows and outcome tags (`matched`, `shorted`, `missing-in-full`, `surplus`), and all variance amounts (both pending and settled)—showing only campaign status/progress counts, `Bin` addresses, adjustment status (`Pending Review` / `Approved` / `Rejected`), timestamps, and the auditor's own submitted raw count lines, while ensuring search and filter queries never match redacted fields.
>
> — `spec.md §5, AC-11, verbatim` · full text: [spec.md](../spec.md)

### AC-12 — authorization

> **Given** an authenticated Account Holder lacks active membership in a target warehouse, or a warehouse member switches via `Role Switcher` to an operational role without mutation authority for the requested audit action
> **When** the caller reads campaigns, recounts, or adjustments for a non-member warehouse, attempts to launch or cancel a `Cycle Count Campaign` as a role other than `Warehouse Manager / Supervisor` or `WMS Operator / Dispatcher`, attempts to claim or submit a `Blind Recount Task` as a role other than `Inventory Auditor`, or attempts to re-link an `Unmatched Finding` row, approve or reject a `Discrepancy Adjustment`, reclaim a stalled `Blind Recount Task`, or manage manual `Freeze Hold` records as a role other than `Warehouse Manager / Supervisor`
> **Then** the system hides non-member warehouse existence completely and denies unauthorized or stale-tab role mutations with a clear authorization explanation without altering any campaign, task, `Freeze Hold`, or stock balance.
>
> — `spec.md §5, AC-12, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Build `recount-queue-client.tsx` (`SCR-03`: URL-synced `FilterBar`, `DataTable`, `useAuditPolling`, Claim/Resume for `inventory_auditor`, `attempt_number` badge, Supervisor Reclaim button launching `ReclaimRecountDialog` from T18, inline `403`/`409` `TASK_ALREADY_CLAIMED` / `prior_auditor_excluded` alerts).
- [ ] Build `blind-count-terminal-client.tsx` (`SCR-04`: assigned `Bin` barcode verification, `BarcodeScanInput` 3-way scan with general-catalog `Simulate Scan` picker, Q3 QR auto-populate `(SKU, Batch, expiry)` vs plain `SKU` manual `Batch` entry with zero lot hints, live `SKU Packaging -> Base UoM` conversion preview, integer `>= 1` enforcement, `Unmatched Finding` entry form for `defect`/`quarantine`/unknown `Batch`/inactive or unlisted `SKU` with `120`/`500` counters, **unconditional identical empty-`Bin` `CheckboxField`** whenever 0 lines exist, `localStorage` draft persistence + stale `claimToken` purge on `409`).
- [ ] Add thin App Router pages `audit/recounts/page.tsx` and `audit/recounts/[taskId]/page.tsx` (`force-dynamic`, zero `use cache`).
- [ ] Add `src/modules/audit/presentation/recounts-ui.test.ts` testing QR vs plain `SKU` parsing, empty-`Bin` confirmation gate, integer `>= 1` guard, and draft-key restore/clear.

## Edge cases

| Case | Behaviour |
|---|---|
| Wrong `Bin` scanned or malformed barcode | Inline error without mutating draft or leaking stock info |
| Plain `SKU` scanned on batch-tracked item with blank `Batch` | Blocked inline (unrecognized lot string routes cleanly to `Unmatched Finding`) |
| `submit` returns `409 CONFLICT` (`stale_claim_token`) | Clears local draft, alerts auditor that supervisor reclaimed the task, links back to `SCR-03` |

## Definition of Done

- [ ] `src/modules/audit/presentation/recounts-ui.test.ts` passes under `pnpm test:unit`.
- [ ] Zero expected `SKU` lists, `Batch` dropdowns, or quantities rendered anywhere in `SCR-04`.
- [ ] `pnpm typecheck` and `pnpm lint` clean.
