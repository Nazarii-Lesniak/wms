---
id: T16
title: "Build SCR-01 Onboarding, SCR-02 Switcher cache clear, and SCR-03 Sandbox Reset dialog UI"
layer: "ui"
deps: ["T11", "T13", "T14", "T15"]
blocks: ["T17", "T20"]
acs: ["AC-01", "AC-02", "AC-03", "AC-04", "AC-05", "AC-07", "AC-20"]
files_hint: ["src/modules/sandbox/presentation", "src/modules/sandbox/index.ts", "src/modules/warehouses/presentation/onboarding-form.tsx", "src/modules/warehouses/presentation/workspace-shell-client.tsx", "src/app/[locale]/onboarding/page.tsx"]
owner: "Nazarii Lesniak"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T16 — Build `SCR-01` Onboarding, `SCR-02` Switcher cache clear, and `SCR-03` Sandbox Reset dialog UI

## Place in the sequence

- **Blocked by:** T11 — Implement sandbox use-cases, T13 — Add Route Handlers, T14 — Wire hooks, lifted provider, nav access, and i18n, T15 — Build shared KPI and SVG chart primitives · **Blocks:** T17 — Build `SCR-05`/`SCR-06` UI (consumes exported `SandboxResetDialog`), T20 — Verify integration, benchmark, and E2E · **Wave:** 7 (parallel with T18 & T19).
- **Lane:** Shares `src/modules/sandbox/index.ts` with T11 (already finished before T16 starts); zero overlap with T18/T19.

## Why (user story)

> **As a** Warehouse Owner
> **I want** to trigger a 1-click `Sandbox Reset` with a simple confirmation (without typing the warehouse name, while warning if active floor work or cart stock exists), keep my `Sandbox Warehouse` strictly solo (no additional members or `Pending Invitations`), and still be able to delete it permanently through `Danger Zone` if desired
> **So that** I can repeat the demonstration cleanly from a valid workspace address without risking data loss on any `Custom Warehouse` or interrupting another person's shift.
>
> — `spec.md §4, US-02, verbatim` · full text: [spec.md](../spec.md)

This task implements `SCR-01` (Launch/Open Sandbox CTA), `SCR-02` (Sandbox entry in warehouse switcher + immediate `queryClient.clear()` on role/warehouse switch), and `SCR-03` (`SandboxResetDialog` using `ConfirmDialog` `mobileSheet` without `requiredText`).

## Inlined context

> `SCR-01` — Onboarding Warehouse Entry (`/[locale]/onboarding`): states `default`, `default-existing-sandbox`, `loading`, `validation`, `error` (`401`, `500 sandbox.provision_failed`), `success`. Pure reuse (`AuthCard`, `Button`, `TextField`, `StatusBadge`, `ErrorAlert`, `PageSkeleton`, `Toast`).
> `SCR-02` — Warehouse & Role Switcher (`WorkspaceShell`): states `default`, `loading`, `error`, `success` (immediately calls `queryClient.clear()` before render so manager metrics never flash in `inventory_auditor`).
> `SCR-03` — Sandbox Reset Confirmation Dialog (`ConfirmDialog` `mobileSheet`, `requiredText` omitted): states `default`, `default-with-active-work`, `loading`, `error` (`401`, `403`, `404`, `409 sandbox.reset_in_progress`, `429 sandbox.reset_cooldown_active` + `Retry-After`, `500 sandbox.reset_failed`), `success` (clears banner + `queryClient.clear()`, redirects `?notice=sandbox_reset`).
>
> — `screens.md §SCR-01, §SCR-02, §SCR-03, abridged` · full text: [screens.md](../screens.md)

> **Hard rule:** Touch targets `>= 44 px`; `CLS <= 0.1`; check numeric `response.status` (never `statusText`); `Sandbox Reset` confirmation MUST NOT require typing the warehouse name (`AC-04`).
>
> — `AGENTS.md & spec.md §5 AC-04 & §6, abridged` · full text: [spec.md](../spec.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([screens.md](../screens.md) · [spec.md](../spec.md) · [openapi.yaml](../contracts/openapi.yaml)) and follow it. Do not guess.

## Data delta

No DB changes.

## API contract

Consumes:
- `GET /api/sandbox` (`getCurrentSandboxStatus`) & `POST /api/sandbox` (`provisionSandboxWarehouse`).
- `GET /api/w/{warehouseId}/sandbox/reset-preflight` (`getSandboxResetPreflight`) & `POST /api/w/{warehouseId}/sandbox/reset` (`resetSandboxWarehouse`).

— `contracts/openapi.yaml, paths /api/sandbox & /api/w/{warehouseId}/sandbox/*, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

### AC-01 — happy path

> **Given** an authenticated `Account Holder` owns zero `Sandbox Warehouse` records (whether or not they already own one Free-tier `Custom Warehouse`)
> **When** the `Account Holder` chooses to launch a `Sandbox Warehouse` from onboarding or the warehouse switcher
> **Then** the system creates a solo `Sandbox Warehouse` excluded from the Free-tier `Custom Warehouse` limit, opens it on the warehouse home screen with `Warehouse Manager / Supervisor` as the initial active role and the unrestricted `Role Switcher` enabled across all 9 roles, and populates a deterministic baseline (using no external uploaded image assets so zero file-storage quota is consumed) containing roughly 35 active `Bin`s across all 5 `Zone`s (`Receiving`, `Storage`, `Quarantine`, `Packing`, `Expedition`), roughly 24 `SKU`s spanning at least 2 `Base UoM` families (with `SKU Packaging`, `Batch` expiry dates, and 1 active `Batch Hold` on a `Storage` lot), 6 `Partner`s, roughly 15 to 20 static and dynamic `Putaway Rule`s, live documents spanning every operational stage (3 `ASN`s in `Expected`, `In Receiving`, and `Discrepancy`; 1 physical `quarantine`-status lot inside the `Quarantine` `Zone`; 4 `Outbound Order`s in `New`, highest-priority VIP `Allocated`, `Checked`, and `Packed`; 1 active `Cycle Count Campaign` with a `Blind Recount Task` holding an audit `Freeze Hold` on its `Bin`; 1 separate `Short-Pick`-frozen `Bin`—2 frozen `Bin`s in total; historical `Checker` packing discrepancy entries; completed accurate, variance, rejected-superseded, and pending-review recount/adjustment records; `opening_balance` entries distinct from write-off shrinkage, `Quarantine` `Write-off / Scrap`, and `Return to Supplier` entries; and slow-moving plus expired `good` `Storage` lots aged beyond 90 days), and roughly 180 to 250 relative-dated `Stock Ledger` entries spanning roughly 95 days so every flow and `ABC Classification` window (`7 / 30 / 90` days) and every `Dead Stock` threshold (`30 / 60 / 90` days) displays non-empty results immediately.
>
> — `spec.md §5, AC-01, verbatim` · full text: [spec.md](../spec.md)

### AC-02 — domain invariant

> **Given** an `Account Holder` already owns a `Sandbox Warehouse` or double-triggers the launch action simultaneously
> **When** the launch action is processed
> **Then** the system enforces the invariant of at most one `Sandbox Warehouse` per `Account Holder`, opens the existing `Sandbox Warehouse` rather than creating a duplicate, and leaves the `Account Holder`'s Free-tier `Custom Warehouse` quota unchanged.
>
> — `spec.md §5, AC-02, verbatim` · full text: [spec.md](../spec.md)

### AC-03 — cross-context

> **Given** a `Sandbox Warehouse` has just been created or reset
> **When** inventory reconciliation, task queues, `Freeze Hold` status, and `Putaway Task` commitments are inspected across modules
> **Then** every `Stock Quant` balance matches posted `Stock Ledger` history with zero discrepancy across physical `Bin`s and `Virtual Location`s, at most one in-progress task is assigned to the `Warehouse Owner`, every frozen `Bin` carries a matching active `Freeze Hold`, and every open `Putaway Task` carries its corresponding expected-stock commitment.
>
> — `spec.md §5, AC-03, verbatim` · full text: [spec.md](../spec.md)

### AC-04 — happy path

> **Given** a `Warehouse Owner` is inside their `Sandbox Warehouse` after modifying stock, documents, or floor tasks
> **When** the `Warehouse Owner` confirms `Sandbox Reset` through the simple confirmation dialog (which warns only when the `Warehouse Owner` holds an active in-progress task or non-empty virtual cart and does not require typing the warehouse name)
> **Then** the system atomically wipes all operational records belonging exclusively to that `Sandbox Warehouse` while preserving the warehouse identity, name, configured time zone, owner membership, and prior non-redacted balance-view logs (so blind-count prior-view safeguards remain intact), re-seeds the fresh relative-dated ~95-day baseline (consuming zero external image-storage quota), redirects to the warehouse home screen under the `Warehouse Manager / Supervisor` active role, clears any stale active work banner, and confirms that the reset succeeded.
>
> — `spec.md §5, AC-04, verbatim` · full text: [spec.md](../spec.md)

### AC-05 — authorization

> **Given** an actor is either not the `Warehouse Owner` of the target `Sandbox Warehouse` (including another `Account Holder` or a non-owner `System Administrator`) or targets any `Custom Warehouse`
> **When** the actor attempts to trigger `Sandbox Reset`
> **Then** the system blocks the action (hiding existence from non-members and denying non-owners) and explains that `Sandbox Reset` is strictly restricted to the `Warehouse Owner` of a `Sandbox Warehouse` and can never run on a `Custom Warehouse`.
>
> — `spec.md §5, AC-05, verbatim` · full text: [spec.md](../spec.md)

### AC-07 — error

> **Given** a `Sandbox Reset` is already in progress for that `Sandbox Warehouse` or the owner triggered a reset within the cooldown window (initial `Sandbox Warehouse` creation and `Danger Zone` deletion do not consume the reset cooldown budget)
> **When** the `Warehouse Owner` triggers `Sandbox Reset` again (or another tab submits a concurrent mutation during an active reset)
> **Then** the system immediately rejects the duplicate reset with a wait message until the active reset or cooldown finishes, and immediately rejects any concurrent floor mutation on the resetting warehouse with a conflict notice rather than queuing it onto newly re-seeded records, leaving zero partial or inconsistent data.
>
> — `spec.md §5, AC-07, verbatim` · full text: [spec.md](../spec.md)

### AC-20 — cross-context

> **Given** a `Warehouse Manager / Supervisor` or `System Administrator` views balance-bearing Operational Overview or Analytical Dashboard data and subsequently switches active role to `Inventory Auditor` via `Role Switcher`
> **When** the role transition completes and the actor later views Operational Overview or submits a `Blind Recount Task` within the existing 24-hour audit lookback window
> **Then** the system immediately clears cached dashboard data from the previous role so manager metrics never flash inside the `Inventory Auditor` view, logs non-redacted balance views exclusively for `Warehouse Manager / Supervisor` and `System Administrator` (deduplicated to at most one recorded view per actor and warehouse every 10 minutes during automatic Overview refreshes, and never logged for `Inventory Auditor` or other floor roles), and preserves the earlier non-redacted balance-view timestamp so the submitted blind count carries the *"expected stock may have been viewed"* notice for supervisor review.
>
> — `spec.md §5, AC-20, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Build `src/modules/sandbox/presentation/sandbox-launch-card.tsx` (`SCR-01`) and integrate into `src/app/[locale]/onboarding/page.tsx` + `src/modules/warehouses/presentation/onboarding-form.tsx`.
- [ ] Build `src/modules/sandbox/presentation/sandbox-reset-dialog.tsx` (`SCR-03`, `ConfirmDialog` `mobileSheet`, no `requiredText`, live `Retry-After` countdown on `429`) and export from `src/modules/sandbox/index.ts`.
- [ ] Update `src/modules/warehouses/presentation/workspace-shell-client.tsx` (`SCR-02`): add Sandbox badge + `Launch Sandbox` / `Open Sandbox` menu item, and call `useQueryClient().clear()` synchronously inside role-switch and warehouse-switch handlers before refreshing.

## Edge cases

| Case | Behaviour |
|---|---|
| `429 sandbox.reset_cooldown_active` with `Retry-After: 42` | Displays live countdown, keeps Confirm button disabled until `0`. |
| `409 sandbox.reset_in_progress` | Disables Confirm button and shows wait alert. |
| Manager switches to `inventory_auditor` while on `SCR-04` or `SCR-07` | `queryClient.clear()` runs before route refresh so zero previous-role metrics flash. |

## Definition of Done

- [ ] `SCR-01`, `SCR-02`, and `SCR-03` implement every state listed in `screens.md` with pure inventory reuse (+ `ConfirmDialog` `mobileSheet`).
- [ ] Role-switch and warehouse-switch unit tests verify `queryClient.clear()` invocation.
- [ ] Every Hard Rule inlined above still holds.
- [ ] `pnpm lint` + TypeScript typecheck clean.
