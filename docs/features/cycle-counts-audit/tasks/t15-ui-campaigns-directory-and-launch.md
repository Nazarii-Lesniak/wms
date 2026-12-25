---
id: T15
title: "Build SCR-01 Campaigns Directory and SCR-02 Launch Campaign Dialog"
layer: "ui"
deps: ["T12", "T14", "T18"]
blocks: ["T19", "T20"]
acs: ["AC-01", "AC-02", "AC-11", "AC-12"]
files_hint:
  - "src/modules/audit/presentation/campaigns-directory-client.tsx"
  - "src/modules/audit/presentation/campaign-detail-client.tsx"
  - "src/modules/audit/presentation/launch-campaign-dialog.tsx"
  - "src/modules/audit/index.ts"
  - "src/app/[locale]/w/[warehouseId]/audit/page.tsx"
  - "src/app/[locale]/w/[warehouseId]/audit/campaigns/[campaignId]/page.tsx"
  - "src/app/[locale]/w/[warehouseId]/audit/loading.tsx"
  - "src/modules/audit/presentation/campaigns-ui.test.ts"
owner: "Nazarii Lesniak"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T15 — Build SCR-01 Campaigns Directory and SCR-02 Launch Campaign Dialog

## Place in the sequence

- **Blocked by:** T12 — campaign + recount ports, T14 — copy + polling + drafts, T18 — SCR-07 freeze-hold dialog (triggered from `SCR-01` campaign `Bin` row) · **Blocks:** T19 — PG18 integration tests, T20 — Playwright E2E tests · **Wave:** 8 (parallel with T16).
- **Lane:** own lane (`campaigns-directory-client.tsx`, `campaign-detail-client.tsx`, `launch-campaign-dialog.tsx`, `/audit/page.tsx`). Note: shares `src/modules/audit/index.ts` re-export — coordinate if running in parallel with T16.

## Why (user story)

> **As a** Warehouse Manager / Supervisor or WMS Operator / Dispatcher
> **I want** to launch a manual `Cycle Count Campaign` targeting selected `Storage` `Bin` locations, a `Storage` `Zone` / aisle range, or the `Storage` `Bin` locations holding selected `SKU` items at launch time (viewing warnings for active `allocated` or `expected` stock and linking to any existing active `Blind Recount Task` without duplication), inspect campaign progress, and cancel unstarted (`open`) campaign counts
> **So that** manual-rack teams can audit shelves systematically with zero background scheduling or duplicate count tasks.
>
> — `spec.md §4, US-01, verbatim` · full text: [spec.md](../spec.md)

Builds `SCR-01` (Cycle Count Campaigns Directory + Campaign Detail with per-`Bin` cancel and `SCR-07` Freeze Hold trigger) and `SCR-02` (Launch Cycle Count Campaign Dialog — desktop modal / mobile bottom sheet) with strict `Inventory Auditor` redaction and `responsive-both` parity.

## Inlined context

> **SCR-01:** Browse, search, and filter tenant-scoped `Cycle Count Campaign` records (`uk`/`en`, idle/visibility-gated refresh), inspect per-`Bin` progress, cancel `open` campaign-origin counts, and launch `SCR-02`; redacts `SKU`-scoped titles and target filters for `Inventory Auditor`.
> **SCR-02:** Configure and launch targeting selected `Storage` `Bin`s, `Storage` `Zone`/aisle range, or `SKU` union (`on_hand > 0`, full-`Bin` label), showing `allocated`/`expected` warnings and overlap links.
>
> — `ux-flows.md §Screen inventory, SCR-01 & SCR-02, abridged` · full text: [ux-flows.md](../ux-flows.md)

> **Reuse (`docs/design-system.md`):** `DataTable`, `FilterBar`, `FormDialog` (desktop modal / mobile bottom-sheet), `ConfirmDialog`, `TextField`, `SelectField`, `CheckboxField`, `StatusBadge`, `ErrorAlert`, `EmptyState`, `PageSkeleton`, `Toast`, `Button` (`min-h-11`, `>= 44px`). No new shared primitives required.
>
> — `docs/design-system.md §Component inventory, abridged` · full text: [design-system.md](../../../design-system.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([ux-flows.md](../ux-flows.md) · [spec.md](../spec.md) · [openapi.yaml](../contracts/openapi.yaml)) and follow it. Do not guess.

## Data delta

No DB changes.

## API contract

Consumes `listCycleCountCampaigns` (`GET /campaigns`), `launchCycleCountCampaign` (`POST /campaigns`), `getCycleCountCampaign` (`GET /campaigns/{campaignId}`), and `cancelCampaignBinCount` (`POST /campaigns/{campaignId}/bins/{campaignBinId}/cancel`) with redacted `CycleCountCampaignRedacted` handling when `activeRole === "inventory_auditor"`.

— `contracts/openapi.yaml, campaigns paths, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

### AC-01 — happy

> **Given** an authorized Warehouse Manager / Supervisor or WMS Operator / Dispatcher is working in an active warehouse with active `Storage` `Bin` locations (some optionally carrying `allocated`, `expected`, or pre-existing `Freeze Hold` states)
> **When** the actor launches a manual `Cycle Count Campaign` targeting selected `Storage` `Bin` locations, a `Storage` `Zone` / aisle range, or the `Storage` `Bin` locations holding selected `SKU` items at launch time (explicitly labeled as full-`Bin` counts), inspects campaign progress, or cancels an `open` (unstarted) campaign count
> **Then** the system places a `cycle_count` `Freeze Hold` on each newly locked `Storage` `Bin` (blocking new allocations, new putaways, and picking transfers from that `Bin` until resolved, matching `Soft Freeze` semantics), redirects in-flight `expected` commitments via `Soft Freeze`, warns on active `allocated` or `expected` balances without blocking launch, links overlapping `Bin` locations to any existing active `Blind Recount Task` or `Pending Review` `Discrepancy Adjustment` instead of creating duplicates, and on cancelling an `open` campaign-origin count releases only its `cycle_count` `Freeze Hold` while preserving any coexisting manual or `short_pick` `Freeze Hold` (when a cancelled campaign count was linked to a shared `Short-Pick`-origin or another campaign's active task or `Pending Review` adjustment, cancelling only detaches this campaign's link and does not cancel the shared task or release its hold; per-`Bin` cancellation sets campaign status to `Cancelled` when all counts are cancelled, or `Completed` with a cancelled-count indicator when all remaining counts settle).
>
> — `spec.md §5, AC-01, verbatim` · full text: [spec.md](../spec.md)

### AC-02 — error

> **Given** an authorized Warehouse Manager / Supervisor or WMS Operator / Dispatcher is launching or cancelling a `Cycle Count Campaign` in the active warehouse
> **When** the actor submits zero target `Bin` locations, explicitly selects a non-`Storage` or inactive `Bin` (whereas `Zone` / aisle-range expansion automatically skips inactive `Bin` locations and rejects only if zero active `Storage` `Bin` locations remain), selects `SKU` items whose union of active `Storage` `Bin` locations with positive `on_hand` balance is zero (`expected`-only bins do not qualify), exceeds the per-campaign `Bin` cap, or attempts to cancel a count that is already `in_progress`, awaiting `Discrepancy Adjustment` review, or a mandatory rejected `attempt + 1` recount
> **Then** the system blocks the action atomically with zero `Freeze Hold` or task mutations and explains in plain language which campaign target, cap, or lifecycle rule failed.
>
> — `spec.md §5, AC-02, verbatim` · full text: [spec.md](../spec.md)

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

- [ ] Build `campaigns-directory-client.tsx` (`SCR-01`: URL-synced `FilterBar` hiding `skuId` filter for `inventory_auditor`, `DataTable` desktop table / mobile cards, `tabular-nums` progress, `useAuditPolling`, redacted label placeholder when `displayLabel === null`, `Completed` + cancelled-count indicator, sub-nav tabs to `Recounts` and `Adjustments`, `EmptyState`, `ErrorAlert`).
- [ ] Build `campaign-detail-client.tsx` (per-`Bin` links, shared-link indicator, Cancel button strictly on `open` campaign-origin counts with `ConfirmDialog`, Supervisor trigger to `FreezeHoldDialog` from T18).
- [ ] Build `launch-campaign-dialog.tsx` (`SCR-02`: `FormDialog` using `react-hook-form` + Zod 4, 3 selection modes `bins`/`zone_range`/`sku_union` with explicit full-`Bin` label, non-blocking `allocated`/`expected`/overlap warnings toast/alert, inline `400`/`403`/`429` error feedback).
- [ ] Add thin App Router pages `audit/page.tsx`, `audit/campaigns/[campaignId]/page.tsx`, and `audit/loading.tsx` (`PageSkeleton`, `export const dynamic = "force-dynamic"`, zero `use cache`).
- [ ] Add `src/modules/audit/presentation/campaigns-ui.test.ts` testing search-param parsing, redacted filter omission, and cancel-eligibility gating.

## Edge cases

| Case | Behaviour |
|---|---|
| `activeRole === "inventory_auditor"` opens `SCR-01` | Hides Launch/Cancel actions, hides `SKU` filter, renders neutral localized label when `displayLabel === null` |
| Campaign settles with `completedBinsCount > 0` and `cancelledBinsCount > 0` | Displays `Completed` badge with explicit cancelled-count indicator |
| Mobile `< 768px` | `DataTable` collapses to stacked cards; `SCR-02` opens as bottom-sheet; touch targets `>= 44px` |

## Definition of Done

- [ ] `src/modules/audit/presentation/campaigns-ui.test.ts` passes under `pnpm test:unit`.
- [ ] `SCR-01` and `SCR-02` render cleanly with `CLS <= 0.1` across desktop and mobile using existing `src/shared/ui/` primitives (zero new shared primitives needed).
- [ ] `pnpm typecheck` and `pnpm lint` clean.
