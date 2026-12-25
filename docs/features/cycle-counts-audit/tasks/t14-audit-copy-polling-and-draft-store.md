---
id: T14
title: "Add bilingual audit copy, idle-gated polling hook, and draft store"
layer: "ui"
deps: ["T10"]
blocks: ["T15", "T16", "T17", "T18"]
acs: ["AC-03", "AC-05", "AC-11"]
files_hint:
  - "messages/uk.json"
  - "messages/en.json"
  - "src/modules/audit/presentation/use-audit-polling.ts"
  - "src/modules/audit/presentation/blind-count-draft-store.ts"
  - "src/modules/audit/presentation/audit-badges.ts"
  - "src/modules/audit/presentation/audit-client-helpers.test.ts"
owner: "Nazarii Lesniak"
estimate: "S"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T14 — Add bilingual audit copy, idle-gated polling hook, and draft store

## Place in the sequence

- **Blocked by:** T10 — Implement adjustment settlement, freeze-hold facades, and audit service · **Blocks:** T15 — SCR-01 + SCR-02 UI, T16 — SCR-03 + SCR-04 UI, T17 — SCR-05 + SCR-06 UI, T18 — SCR-07 + bin detail UI · **Wave:** 6 (parallel with T11, T12).
- **Lane:** own lane (`messages/{uk,en}.json` + shared `audit/presentation/` client helpers).

## Why (user story)

> **As a** System Administrator, Warehouse Manager / Supervisor, WMS Operator / Dispatcher, Receiver, Picker / Storekeeper, Checker, Packer, Loader / Shipper, or Inventory Auditor
> **I want** to browse, search, and filter tenant-scoped `Cycle Count Campaign`, `Blind Recount Task`, and `Discrepancy Adjustment` records in `uk` (default) or `en` across mobile and desktop with idle/visibility-gated auto-refresh (redacting campaign target-`SKU` filters/labels, expected quantities, and all variance numbers whenever the active role is `Inventory Auditor`)
> **So that** every operational role has accurate audit visibility without exposing blind-count answers or exhausting free-tier compute limits.
>
> — `spec.md §4, US-06, verbatim` · full text: [spec.md](../spec.md)

Delivers bilingual `audit.*` message catalogs (`uk` default, `en` — **requires owner approval**), the 8–10 s visibility/idle-gated polling wrapper over `@/shared/polling`, the `claimToken`-keyed `localStorage` blind-count draft store (0 server writes per scan), and semantic status-badge mappers reusing `StatusBadge`.

## Inlined context

> **Chosen:** Option 1. TanStack Query 8–10 s idle-gated polling and browser-local `localStorage` drafts keyed by `(warehouseId, taskId, claimToken)` so rapid barcode scans incur zero server writes; supervisor reclaim bumps `claimToken` to invalidate stale drafts.
>
> — `adr/0001-dual-surface-nextjs-app-router-and-client-draft-terminal.md §Decision outcome, abridged` · full text: [adr/0001](../adr/0001-dual-surface-nextjs-app-router-and-client-draft-terminal.md)

> **Reuse:** `StatusBadge` (`src/shared/ui/status-badge.tsx:28`), `PollingQueryProvider` (`src/shared/polling`), and `messages/{uk,en}.json` bilingual catalogs. Meaningful UI copy requires owner approval per feature.
>
> — `docs/design-system.md §Component inventory & AGENTS.md, abridged` · full text: [design-system.md](../../../design-system.md)

> **Hard rule:** `0` background queue polling requests while browser tab is hidden or user is idle `> 90 seconds`; active polling interval `8–10 seconds`; `0` background cron jobs.
>
> — `spec.md §6, Polling & $0 compute hygiene, verbatim` · full text: [spec.md](../spec.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [design-system.md](../../../design-system.md) · [ux-flows.md](../ux-flows.md)) and follow it. Do not guess.

## Data delta

No DB changes (browser-local `localStorage` only, keyed by `wms.audit.draft.${warehouseId}.${taskId}.${claimToken}`).

## API contract

Internal UI helpers consumed by `SCR-01`..`SCR-07` (`T15`–`T18`). Note: `priorBalanceViewed` copy uses unified wording `"expected stock may have been viewed"` (and Ukrainian equivalent), self-approval badges use `sole-supervisor self-approved` / `sandbox self-approved`, and empty-`Bin` confirmation prompt is identical regardless of expected stock.

— `spec.md §1, AC-05, AC-06, AC-08, abridged` · full text: [spec.md](../spec.md)

## Acceptance criteria

### AC-03 — happy

> **Given** an authorized Inventory Auditor opens the shared task queue in an active warehouse containing an open `Blind Recount Task` (originating from a `Short-Pick`, a `Cycle Count Campaign`, or a rejected `attempt + 1` recount)
> **When** the Inventory Auditor claims the task atomically, views only the target `Bin` canonical address (with expected `SKU` lists and quantities hidden), scans every physically present `SKU` or `SKU Packaging` (with live `Base UoM` conversion preview), `Batch`, and `Quality Status` via USB keyboard-wedge, mobile camera, or 1-tap `Simulate Scan` (where `Simulate Scan` exposes only the assigned `Bin` barcode and the general active warehouse catalog—never filtered by or revealing the `Bin`'s expected `Stock Quant` rows or `Batch` codes; unexpected catalog items found on the shelf are allowed), confirms the shelf is physically empty unconditionally if zero items are scanned, and submits a count whose quantities match every expected `(SKU, Batch, Quality Status)` tuple with zero `Unmatched Finding` items
> **Then** the system closes the `Blind Recount Task` automatically with zero variance, advances and closes any linked `Cycle Count Campaign` whose `Bin` counts are all settled, and automatically releases only `cycle_count` and `short_pick` `Freeze Hold` records on that `Bin` (keeping any coexisting manual supervisor `Freeze Hold` active).
>
> — `spec.md §5, AC-03, verbatim` · full text: [spec.md](../spec.md)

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

## Checklist

- [ ] Add `audit.*` keys in `messages/uk.json` and `messages/en.json` covering `SCR-01`..`SCR-07`, all `Reason Code` labels, badges, errors, advisories, and identical empty-`Bin` declaration (present copy for owner approval before committing UI tasks).
- [ ] Add `src/modules/audit/presentation/use-audit-polling.ts` reusing `@/shared/polling` with `refetchInterval: 9_000` gated on `document.visibilityState === "visible"` and last user interaction `<= 90_000 ms`.
- [ ] Add `src/modules/audit/presentation/blind-count-draft-store.ts` storing/clearing `countedLines`, `unmatchedFindings`, and `confirmedEmptyBin` in `localStorage` keyed by `(warehouseId, taskId, claimToken)` with safe corruption fallback.
- [ ] Add `src/modules/audit/presentation/audit-badges.ts` mapping campaign/task/adjustment/hold/outcome statuses to `StatusBadge` variants (neutral/info/success/warning/danger — never color-only).
- [ ] Add unit tests in `src/modules/audit/presentation/audit-client-helpers.test.ts` covering idle > 90 s pause, hidden-tab pause, `claimToken` isolation/clear, and `uk`/`en` key parity.

## Edge cases

| Case | Behaviour |
|---|---|
| `localStorage` quota error or corrupted JSON payload | Falls back safely to empty in-memory draft without crashing `SCR-04` |
| Supervisor reclaims task rotating `claimToken` | Old draft key is unused and purged cleanly on `CONFLICT` (`stale_claim_token`) |
| Missing translation key between `uk.json` and `en.json` | Caught by unit parity test |

## Definition of Done

- [ ] `src/modules/audit/presentation/audit-client-helpers.test.ts` passes under `pnpm test:unit` (including `uk`/`en` key parity).
- [ ] Owner approval recorded for meaningful `messages/{uk,en}.json` audit copy.
- [ ] `pnpm typecheck` and `pnpm lint` clean.
