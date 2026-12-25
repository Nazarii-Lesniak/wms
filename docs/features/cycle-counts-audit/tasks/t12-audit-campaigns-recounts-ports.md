---
id: T12
title: "Expose campaign and recount API routes, Server Actions, and error map"
layer: "ports"
deps: ["T10"]
blocks: ["T13", "T15", "T16"]
acs: ["AC-01", "AC-02", "AC-03", "AC-04", "AC-05", "AC-09", "AC-11", "AC-12"]
files_hint:
  - "src/modules/audit/presentation/http.ts"
  - "src/modules/audit/presentation/error-mapping.ts"
  - "src/modules/audit/presentation/campaign-recount-actions.ts"
  - "src/modules/audit/presentation/campaign-recount-ports.test.ts"
  - "src/app/api/w/[warehouseId]/audit/campaigns/route.ts"
  - "src/app/api/w/[warehouseId]/audit/campaigns/[campaignId]/route.ts"
  - "src/app/api/w/[warehouseId]/audit/campaigns/[campaignId]/bins/[campaignBinId]/cancel/route.ts"
  - "src/app/api/w/[warehouseId]/audit/recounts/route.ts"
  - "src/app/api/w/[warehouseId]/audit/recounts/[taskId]/claim/route.ts"
  - "src/app/api/w/[warehouseId]/audit/recounts/[taskId]/simulate-scan-catalog/route.ts"
  - "src/app/api/w/[warehouseId]/audit/recounts/[taskId]/submit/route.ts"
  - "src/app/api/w/[warehouseId]/audit/recounts/[taskId]/reclaim/route.ts"
owner: "Nazarii Lesniak"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T12 — Expose campaign and recount API routes, Server Actions, and error map

## Place in the sequence

- **Blocked by:** T10 — Implement adjustment settlement, freeze-hold facades, and audit service · **Blocks:** T13 — adjustment + hold ports, T15 — SCR-01 + SCR-02 UI, T16 — SCR-03 + SCR-04 UI · **Wave:** 6 (parallel with T11, T14).
- **Lane:** own lane (campaign/recount route handlers + shared `http.ts` / `error-mapping.ts`).

## Why (user story)

> **As a** Warehouse Manager / Supervisor or WMS Operator / Dispatcher
> **I want** to launch a manual `Cycle Count Campaign` targeting selected `Storage` `Bin` locations, a `Storage` `Zone` / aisle range, or the `Storage` `Bin` locations holding selected `SKU` items at launch time (viewing warnings for active `allocated` or `expected` stock and linking to any existing active `Blind Recount Task` without duplication), inspect campaign progress, and cancel unstarted (`open`) campaign counts
> **So that** manual-rack teams can audit shelves systematically with zero background scheduling or duplicate count tasks.
>
> — `spec.md §4, US-01, verbatim` · full text: [spec.md](../spec.md)

Wires the 6 Route Handlers (8 operations) and matching Server Actions for `Cycle Count Campaign` management and `Blind Recount Task` execution, plus shared `AppError` → HTTP status/i18n error mapping.

## Inlined context

> Query & CRUD Route Handlers mount at `/api/w/{warehouseId}/audit/*`. Workflow transition mutations may also be invoked via Next.js Server Actions enforcing identical Zod, domain, RBAC, redaction, and persistent `60` writes/min rate-limit invariants. Error envelope `{code, message, details?}` uses `APP_ERROR_CODES` verbatim.
>
> — `contracts/openapi.yaml §info & contracts/api-sync-report.md §Section B, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

> **Hard rule:** Inspect numeric `response.status` (never `response.statusText`); never apply `use cache` on tenant/auth reads; return hide-existence `404` for non-members.
>
> — `AGENTS.md & sad.md §2, abridged` · full text: [sad.md](../sad.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([openapi.yaml](../contracts/openapi.yaml) · [sad.md](../sad.md)) and follow it. Do not guess.

## Data delta

No DB changes.

## API contract

- `GET /api/w/{warehouseId}/audit/campaigns` (`listCycleCountCampaigns`) → `200 CycleCountCampaignPage` · `400/401/404`
- `POST /api/w/{warehouseId}/audit/campaigns` (`launchCycleCountCampaign`) → `201 CycleCountCampaignLaunchResult` · `400/401/403/404/409/429`
- `GET /api/w/{warehouseId}/audit/campaigns/{campaignId}` (`getCycleCountCampaign`) → `200 oneOf[Detail, RedactedDetail]` · `401/404`
- `POST /api/w/{warehouseId}/audit/campaigns/{campaignId}/bins/{campaignBinId}/cancel` (`cancelCampaignBinCount`) → `200 CampaignBinCancelResult` · `401/403/404/409/429`
- `GET /api/w/{warehouseId}/audit/recounts` (`listBlindRecountTasks`) → `200 BlindRecountTaskPage` · `400/401/404`
- `POST /api/w/{warehouseId}/audit/recounts/{taskId}/claim` (`claimBlindRecountTask`) → `200 BlindRecountClaimResult` · `401/403/404/409/429`
- `GET /api/w/{warehouseId}/audit/recounts/{taskId}/simulate-scan-catalog` (`listBlindCountSimulateScanCatalog`) → `200 SimulateScanCatalogResponse` · `401/403/404`
- `POST /api/w/{warehouseId}/audit/recounts/{taskId}/submit` (`submitBlindCount`) → `200 BlindCountSubmitResult` · `400/401/403/404/409/429`
- `POST /api/w/{warehouseId}/audit/recounts/{taskId}/reclaim` (`reclaimBlindRecountTask`) → `200 BlindRecountTask` · `400/401/403/404/409/429`

— `contracts/openapi.yaml §paths, campaigns & recounts (9 operations), abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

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

### AC-09 — happy

> **Given** an authorized Warehouse Manager / Supervisor manages an active warehouse with an `in_progress` `Blind Recount Task` or an audit-frozen `Bin` carrying a `short_pick` or `cycle_count` `Freeze Hold`
> **When** the Warehouse Manager / Supervisor reclaims the stalled `in_progress` `Blind Recount Task` with a mandatory `Reason Code`, or layers a manual supervisor `Freeze Hold` (such as damaged rack or contamination hold) with a mandatory `Reason Code` onto that audit-frozen `Bin`
> **Then** reclaiming atomically returns the `Blind Recount Task` to `open`, invalidates the active claim token so any client-held unsubmitted draft scans (stored strictly on the client per claim token with zero server writes per scan) are discarded and rejected on sync/submit, and preserves the `Bin`'s active `Freeze Hold`; layering adds the independent manual `Freeze Hold` alongside the active audit hold without forcing a temporary unfreeze window (while attempting to place a second manual `Freeze Hold` on a `Bin` that already carries an active manual `Freeze Hold` remains rejected).
>
> — `spec.md §5, AC-09, verbatim` · full text: [spec.md](../spec.md)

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

- [ ] Add `src/modules/audit/presentation/error-mapping.ts` mapping `AppErrorCode` + `details.rule` to HTTP status (`400`/`401`/`403`/`404`/`409`/`429`) and localized message keys.
- [ ] Add `src/modules/audit/presentation/http.ts` for session/UUID parsing, JSON body guard, and `{ code, message, details? }` responses (matching `src/app/api/w/[warehouseId]/outbound/orders/route.ts`).
- [ ] Add `src/modules/audit/presentation/campaign-recount-actions.ts` (Next.js Server Actions delegating to `service.ts`).
- [ ] Add the 8 Next.js App Router Route Handler files listed in `files_hint` (thin wiring only — zero `drizzle-orm` or `@/shared/db/*` imports).
- [ ] Write contract/handler tests in `src/modules/audit/presentation/campaign-recount-ports.test.ts` covering status codes, non-member `404`, stale role `403`, rate limit `429`, and redacted auditor payloads.

## Edge cases

| Case | Behaviour |
|---|---|
| Malformed JSON or invalid UUID path param | Returns `400 VALIDATION_ERROR` or hide-existence `404 NOT_FOUND` |
| Non-member probes campaign/recount ID | Returns `404 NOT_FOUND` with identical body to missing ID |
| `submitBlindCount` with stale `claimToken` | Returns `409 CONFLICT` (`details.rule = "stale_claim_token"`) without stock hint |

## Definition of Done

- [ ] `src/modules/audit/presentation/campaign-recount-ports.test.ts` passes under `pnpm test:unit`.
- [ ] All 8 route handlers match `contracts/openapi.yaml` paths, methods, statuses, and DTO shapes (9 operations across 8 route files — `campaigns` has `GET`+`POST`).
- [ ] Zero `drizzle-orm`, `@/shared/db/*`, or module-internal imports in `src/app/api/`.
- [ ] `pnpm typecheck` and `pnpm lint` clean.
