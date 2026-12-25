---
status: approved
feature_size: "M"
updated_at: "2026-12-25"
---

# UX flows — sandbox-dashboards

> User flows for every UI-touching §4 user story, produced by `ux-flows` (after `clarify`, before
> `design`) and read by `design` (evidence for the target-surface + UI-architecture decisions),
> `sequences` (UI-driven flows align on SCR ids), `screens` (details every inventory row) and
> `plan-tests` (the e2e-through-UI paths). **Always markdown + mermaid `flowchart`**, whatever the
> design tool — this artifact is flow-altitude, not visual design.

## Platform decisions

- **Posture:** `responsive-both` — per `docs/design-system.md` (100% functional parity across warehouse-floor mobile phones `< 768px` and dispatcher/manager desktop screens `>= 1024px`, without desktop-only or hover-only traps).
- **Navigation shape:** Reuses existing Onboarding (`SCR-01`), Workspace Shell Warehouse/Role Switcher (`SCR-02`), Operational Overview home route (`SCR-04`), and Warehouse Settings / Staff (`SCR-05`), and adds the management-only Analytical Dashboard route (`SCR-07`). No `Sandbox Warehouse` is auto-created on signup; launch happens explicitly on demand from `SCR-01` or `SCR-02`.
- **Modality:** Full-page routes for `SCR-01`, `SCR-04`, `SCR-05`, and `SCR-07`; non-blocking modal dialog on desktop / bottom-sheet drawer on mobile (`< 768px`) for `SCR-03` (`Sandbox Reset` simple confirmation, no verbatim warehouse-name input) and existing `SCR-06` (`Danger Zone` verbatim warehouse-name permanent deletion).
- **Refresh cadence:** `SCR-04` refreshes automatically every 9 seconds while the tab is visible and active, pausing when hidden or idle past 90 seconds and resuming cleanly on visibility/interaction; `SCR-07` uses manual refresh and filter-change loading only (zero automatic background polling).
- **Role-visibility boundary:** `SCR-04` serves all 9 roles with server-side metric omission for the 6 floor/operator roles and strict blind-count redaction for `Inventory Auditor` (balance-view logging applies exclusively to `Warehouse Manager / Supervisor` and `System Administrator`, deduplicated during automatic refresh polling); `SCR-07` is strictly restricted to `Warehouse Manager / Supervisor` and `System Administrator`; `SCR-03` is strictly restricted to the `Warehouse Owner` of a `Sandbox Warehouse` (never a `Custom Warehouse`, and never a non-owner `System Administrator`).
- **Open questions carried forward (`spec.md` §8):** Exact seeded catalog/partner names and `uk`/`en` copy (before `sdd:implement` UI tasks); exact reset and manual-refresh cooldown ceilings (default `60 s / 10 per 24 h` and `5 s`, before `sdd:api`); age-nudge threshold (default `14 days`, before `sdd:screens`); legacy pre-Step-9 extra-member handling in `Sandbox Warehouse` (default no silent eviction, before `sdd:design`); paired SQL migrations scope (before `sdd:design`).
- **Backend-only user stories:** None — all 6 user stories (`US-01` through `US-06`) in `spec.md` §4 touch a human-facing UI.

## Screen inventory

| ID | Screen | Purpose | Entry | Exit |
|---|---|---|---|---|
| SCR-01 | Onboarding Warehouse Entry | Lets an authenticated `Account Holder` with zero warehouses launch an on-demand solo `Sandbox Warehouse` or create a `Custom Warehouse` (never auto-creating a Sandbox on signup) | Post-auth redirect with zero warehouses, or redirect after permanently deleting last warehouse from `SCR-06` | `SCR-04` |
| SCR-02 | Warehouse & Role Switcher | Workspace shell switcher to open an existing warehouse, launch an on-demand solo `Sandbox Warehouse` (or jump straight to the existing one), and switch active role while clearing prior role dashboard state immediately | Workspace shell on `SCR-04`, `SCR-05`, or `SCR-07` | `SCR-04`, `SCR-07` |
| SCR-03 | Sandbox Reset Confirmation Dialog | Simple 1-click confirmation (no verbatim name) warning if the `Warehouse Owner` holds an active `in_progress` task or non-empty cart, enforcing owner/sandbox guards and cooldown/in-progress rejection before atomic wipe and re-seed | Age-notice reset shortcut in `SCR-04` (owner in Manager/Admin view) or reset trigger in `SCR-05` | `SCR-04` (on success, Manager/Admin view), or return to `SCR-04` / `SCR-05` |
| SCR-04 | Operational Overview | Role-adapted warehouse home screen with 9-second visibility-/idle-gated refresh: management pulse and stock health for Manager/Admin (plus owner age notice), role-specific queues and active work shortcuts for 6 floor/operator roles, and strictly redacted blind-recount view for `Inventory Auditor` | `SCR-01`, `SCR-02`, post-reset redirect from `SCR-03`, Workspace Shell | `SCR-02`, `SCR-03`, `SCR-05`, `SCR-07`, existing role-permitted operational module views |
| SCR-05 | Sandbox Settings & Solo Membership | Warehouse settings and membership screen displaying a solo sandbox indicator instead of `Seat` quota, blocking new `Pending Invitations` and direct additions, hosting the owner-only `Sandbox Reset` trigger, and preserving `Danger Zone` permanent deletion | Workspace Shell (`Settings` / `Staff`) or `SCR-04` quick action | `SCR-03`, `SCR-06`, `SCR-04` |
| SCR-06 | Danger Zone Deletion Dialog | Existing verbatim warehouse-name confirmation dialog to permanently delete a `Sandbox Warehouse` or `Custom Warehouse` exclusively as its `Warehouse Owner` | `Danger Zone` action in `SCR-05` | `SCR-01` (if zero warehouses remain), another warehouse's `SCR-04`, or return to `SCR-05` |
| SCR-07 | Analytical Dashboard | Management-only manual-refresh analytics view (`7/30/90`-day period, `Base UoM` selector, `30/60/90`-day `Dead Stock` threshold) presenting `Fill Rate`, `ABC Classification`, `Dead Stock` (with separated `Batch Hold`/expired section), daily external flow trends plus separate `Return to Supplier`, exceptions, cycle-count accuracy, shrinkage/surplus, and self-approval badges | Workspace Shell (`Analytics`), `SCR-04` shortcut, or direct navigation | `SCR-04`, `SCR-02`, existing audit/discrepancy review views |

## Flows

### Flow: US-01 — Provision a balanced personal Sandbox Warehouse

```mermaid
flowchart TD
    Entry{"Where does Account Holder launch Sandbox?"}
    Entry -->|Zero warehouses| Onboard["SCR-01 Onboarding Warehouse Entry"]
    Entry -->|Inside existing workspace| Switcher["SCR-02 Warehouse & Role Switcher"]

    Onboard -->|Choose Launch Sandbox| CheckExist{"Account Holder already owns a Sandbox Warehouse?"}
    Switcher -->|Choose Launch or Open Sandbox| CheckExist

    CheckExist -->|Yes or concurrent double-trigger| ReuseExisting["Do not duplicate — keep Free Custom Warehouse quota unchanged"]
    ReuseExisting --> HomeExisting["SCR-04 Operational Overview (open existing Sandbox Warehouse)"]

    CheckExist -->|No| CreateSeed["Atomically create solo Sandbox (excluded from Custom cap) and seed deterministic ~95-day baseline"]
    CreateSeed --> VerifySeed{"Seeding succeeded with zero ledger discrepancy and valid constraints?"}
    VerifySeed -->|No| CreateErr["Rollback atomically — remain on SCR-01 or SCR-02 with plain-language retry guidance"]
    VerifySeed -->|Yes| HomeNew["SCR-04 Operational Overview (active role: Warehouse Manager / Supervisor, all 9 roles enabled)"]
```

An authenticated `Account Holder` initiates an on-demand `Sandbox Warehouse` explicitly from either `SCR-01 Onboarding Warehouse Entry` (zero warehouses) or `SCR-02 Warehouse & Role Switcher` (inside an existing workspace) — no `Sandbox Warehouse` is ever created automatically on signup. If the `Account Holder` already owns a `Sandbox Warehouse` (or triggers two simultaneous launch requests), the flow enforces the single-Sandbox invariant without creating a duplicate, leaves the Free-tier `Custom Warehouse` quota untouched, and opens the existing `Sandbox Warehouse` on `SCR-04`. Otherwise, it atomically creates the solo `Sandbox Warehouse` (outside the Free-tier `Custom Warehouse` cap) and seeds the deterministic ~95-day relative-dated baseline with zero external image assets (`≥ 2 Base UoM` families, ~35 active `Bin`s across 5 `Zone`s, ~24 `SKU`s, 6 `Partner`s, ~15–20 `Putaway Rule`s, documents across every operational stage, 2 frozen `Bin`s, `Checker`/recount/`opening_balance`/write-off/expired fixtures, and ~180–250 ledger entries balancing to zero discrepancy with valid holds and at most one `in_progress` owner task). Any failure rolls back cleanly and keeps the user on `SCR-01` or `SCR-02` with retry guidance; on success, `SCR-04 Operational Overview` opens directly in the `Warehouse Manager / Supervisor` active role with all 9 roles unlocked in `SCR-02`.

### Flow: US-02 — Reset and manage a solo Sandbox Warehouse safely

```mermaid
flowchart TD
    Start{"Entry point"}
    Start -->|Owner age-notice shortcut in Manager/Admin view| ResetDlg["SCR-03 Sandbox Reset Confirmation Dialog"]
    Start -->|Settings or Membership| Settings["SCR-05 Sandbox Settings & Solo Membership"]

    Settings -->|View solo indicator| SoloInfo["Show solo sandbox badge instead of Seat quota (no silent eviction of legacy members)"]
    Settings -->|Attempt new invite or direct add| InviteBlocked["SCR-05 Block action: explain Sandbox Warehouse accepts no new members"]

    Settings -->|Permanent delete in Danger Zone| DeleteCheck{"Actor is Warehouse Owner?"}
    DeleteCheck -->|No| DeleteErr["SCR-05 Deny deletion: Warehouse Owner only"]
    DeleteCheck -->|Yes| DangerDlg["SCR-06 Danger Zone Deletion Dialog (verbatim name required)"]
    DangerDlg -->|Confirm verbatim match| Deleted["Atomically delete Sandbox Warehouse"]
    Deleted --> NextAfterDel{"Any remaining warehouse memberships?"}
    NextAfterDel -->|No| BackOnboard["SCR-01 Onboarding Warehouse Entry"]
    NextAfterDel -->|Yes| OtherHome["SCR-04 Operational Overview (another warehouse)"]

    Settings -->|Click Reset Sandbox| AuthCheck{"Actor is Warehouse Owner AND target is Sandbox Warehouse?"}
    AuthCheck -->|No: non-member| HideNotFound["Hide warehouse existence without leaking metadata"]
    AuthCheck -->|No: non-owner or Custom Warehouse| ResetDenied["SCR-05 Deny: strictly owner-only on Sandbox Warehouse, never Custom Warehouse"]
    AuthCheck -->|Yes| ResetDlg

    ResetDlg -->|Evaluate owner active work| WarnCheck{"Owner has in_progress task or non-empty cart?"}
    WarnCheck -->|Yes| ShowWarn["Show simple warning notice (no verbatim warehouse name required)"]
    WarnCheck -->|No| ShowPlain["Show simple reset confirmation (no verbatim warehouse name required)"]
    ShowWarn --> ConfirmReset{"User clicks Confirm Reset?"}
    ShowPlain --> ConfirmReset
    ConfirmReset -->|Cancel| CancelBack["Return to SCR-04 or SCR-05 without changes"]
    ConfirmReset -->|Confirm| CooldownCheck{"Reset in progress OR cooldown active?"}
    CooldownCheck -->|Yes| WaitErr["SCR-03 Reject immediately: wait for active reset or cooldown to finish"]
    CooldownCheck -->|No| WipeReseed["Atomically wipe operational rows (preserve id, name, timezone, owner, balance-view logs) and re-seed fresh ~95-day baseline"]
    WipeReseed --> ConcurrentNote{"Concurrent floor mutation hits warehouse during reset?"}
    ConcurrentNote -->|Yes| ConflictErr["Reject concurrent mutation immediately with conflict notice (zero partial state)"]
    ConcurrentNote -->|No| DoneReset["SCR-04 Operational Overview (redirect home, active role Warehouse Manager / Supervisor, stale banner cleared, success notice)"]
```

A `Warehouse Owner` manages their `Sandbox Warehouse` from `SCR-05 Sandbox Settings & Solo Membership` or clicks the reset shortcut on the age-notice banner inside `SCR-04` (shown only while viewing as `Warehouse Manager / Supervisor` or `System Administrator`). On `SCR-05`, the workspace displays a solo sandbox indicator instead of the shared `Seat` quota counter and blocks creating any new `Pending Invitation` or direct member addition (without silently evicting any pre-existing extra members from before Step 9 until resolved per `§8`). Permanent deletion remains available strictly to the `Warehouse Owner` through `SCR-06 Danger Zone Deletion Dialog` with verbatim warehouse-name confirmation, routing afterward to `SCR-01` (if zero warehouses remain) or another warehouse's `SCR-04`. Triggering `Sandbox Reset` first checks ownership and warehouse type: non-members get no existence leak, and non-owners (including non-owner `System Administrator`s) or any `Custom Warehouse` target are denied. Authorized owners open `SCR-03`, which skips verbatim-name entry and warns only if the `Warehouse Owner` holds an active `in_progress` task or non-empty virtual cart. Confirming checks active-reset and cooldown state immediately (create and `Danger Zone` deletion do not consume the cooldown budget); during an active reset, duplicate resets and concurrent floor mutations are rejected immediately without partial writes. On success, the warehouse identity, name, configured time zone, owner membership, and prior non-redacted balance-view logs are preserved, operational records are replaced atomically by a fresh ~95-day zero-discrepancy baseline, and the owner lands on `SCR-04` in `Warehouse Manager / Supervisor` with stale active-work banners cleared and a confirmation notice.

### Flow: US-03 — Monitor role-adapted Operational Overview

```mermaid
flowchart TD
    Open["Open SCR-04 Operational Overview"] --> Role{"Active role in current warehouse"}

    Role -->|Warehouse Manager / Supervisor or System Administrator| MgmtLoad["Load management pulse, stocked SKU/Bin counts, frozen Bins (Short-Pick counts and reasons), shortage alerts, pending adjustments, and role-permitted quick actions"]
    MgmtLoad --> AgeCheck{"Sandbox Warehouse older than fixed age threshold AND actor is Warehouse Owner?"}
    AgeCheck -->|Yes| ShowAge["Show age-nudge notice with SCR-03 Sandbox Reset shortcut"]
    AgeCheck -->|No| HideAge["Omit age-nudge reset shortcut"]
    ShowAge --> LogBal["Record non-redacted balance view (deduplicated max 1 per actor/warehouse per 10 min on auto-refresh)"]
    HideAge --> LogBal
    LogBal --> PollLoop

    Role -->|WMS Operator, Receiver, Picker, Checker, Packer, or Loader| FloorLoad["Server omits management stock metrics — load role-specific actionable queues, active task/cart status, and resume shortcuts"]
    FloorLoad --> PollLoop

    Role -->|Inventory Auditor| AuditorLoad["Server redacts expected stock, SKU lists, pending adjustments, Short-Pick freezes/reasons, and shortage alerts — show generic Blind Recount queue counts only (no balance-view log)"]
    AuditorLoad --> PollLoop

    PollLoop{"Browser tab visible AND active within 90 s?"}
    PollLoop -->|Yes| Tick["Refresh SCR-04 every 9 seconds"]
    Tick --> PollLoop
    PollLoop -->|No: tab hidden or idle past 90 s| Pause["Pause automatic background requests"]
    Pause -->|User returns to tab or interacts| Resume["Resume 9-second refresh cleanly"]
    Resume --> PollLoop
```

When a member opens `SCR-04 Operational Overview`, the server tailors the response strictly to their active role. `Warehouse Manager / Supervisor` and `System Administrator` see active task counts by type/status, `ASN` and `Outbound Order` progress, stocked active `SKU`/`Bin` summary counts, frozen `Bin`s (with `Short-Pick` freeze counts/reasons), outbound shortage alerts, pending `Discrepancy Adjustment` counts, and quick actions strictly limited to their permitted commands (no supervisor-only approvals/freezes/campaigns for `System Administrator`, and no admin-only staff/settings actions for `Warehouse Manager / Supervisor`). If it is a `Sandbox Warehouse` older than the fixed age threshold (default 14 days) and the viewer is the `Warehouse Owner`, the age-nudge banner displays a shortcut to `SCR-03`; balance-view logging records at most one entry per actor and warehouse per 10 minutes during automatic refreshes. The 6 operator/floor roles receive only their role-specific actionable queue counts, active task/cart status matching the `Active Task/Cart Banner`, and direct shortcuts (`WMS Operator / Dispatcher`, `Receiver`, `Picker / Storekeeper`, `Checker`, `Packer`, `Loader / Shipper`), with management stock metrics omitted server-side. `Inventory Auditor` receives a strictly redacted view containing only generic `Blind Recount Task` queue counts and active recount status, with zero balance-view log writes. While the tab stays visible and active within 90 seconds, `SCR-04` refreshes every 9 seconds; hiding the tab or going idle past 90 seconds pauses automatic requests until the user returns or interacts.

### Flow: US-04 — Analyze Fill Rate, ABC Classification, and Dead Stock

```mermaid
flowchart TD
    OpenAn["Open SCR-07 Analytical Dashboard (default: 30d period, 30d Dead Stock, top active Base UoM with alpha tie-break)"] --> Filters["Change period (7, 30, or 90d), Base UoM, or Dead Stock threshold (30, 60, or 90d)"]
    Filters --> LoadSpace["Compute Fill Rate per Storage Zone (any Quality Status positive, empty Zone shows dash, plus Soft Freeze count)"]
    LoadSpace --> HistCheck{"Recorded ledger history shorter than selected period or Dead Stock threshold?"}
    HistCheck -->|Yes| ShortHist["Show recorded history days banner (calendar days in warehouse timezone from earliest ledger entry or creation date)"]
    HistCheck -->|No| LoadAbc
    ShortHist --> LoadAbc["Evaluate ABC Classification in selected single Base UoM (active SKUs with positive dispatched volume)"]

    LoadAbc --> ZeroVol{"Zero dispatched volume for selected period and Base UoM?"}
    ZeroVol -->|Yes| EmptyAbc["Show empty-state explanation (no invalid percentages or broken chart)"]
    ZeroVol -->|No| AbcCalc["Rank A (up to 80% crossing), B (up to 95% crossing), C (remainder) with SKU code tie-break and separate zero-volume active SKU count"]

    EmptyAbc --> DeadEval
    AbcCalc --> DeadEval["Evaluate Dead Stock per (SKU, Batch, Storage Bin) good stock from earliest receipt-to-warehouse date"]
    DeadEval --> HoldSplit{"Lot under Batch Hold or past expiry?"}
    HoldSplit -->|Yes| BadgedSep["Present in separate badged Batch Hold / expired section (excluded from headline Dead Stock count)"]
    HoldSplit -->|No: zero dispatch in window and age meets threshold| HeadlineDead["Include in headline actionable Dead Stock list"]
    BadgedSep --> RenderAn["Render SCR-07 space, ABC, and Dead Stock sections (no 9-second polling)"]
    HeadlineDead --> RenderAn
```

An authorized `Warehouse Manager / Supervisor` or `System Administrator` opens `SCR-07 Analytical Dashboard` with default `30`-day period, `30`-day `Dead Stock` threshold, and the `Base UoM` family holding the highest active `SKU` count (ties broken alphabetically by `Base UoM` code). Space utilization displays `Fill Rate` for every `Storage` `Zone` counting active `Storage` `Bin`s with summed positive on-hand stock across any `Quality Status` (`good`, `defect`, or `quarantine`), showing empty `Storage` `Zone`s explicitly with a no-capacity dash alongside the active `Soft Freeze` count. Whenever the selected period (`7`, `30`, or `90` days) or `Dead Stock` threshold (`30`, `60`, or `90` days) exceeds recorded history — measured in calendar days in the warehouse's configured time zone from the earliest `Stock Ledger` entry (or creation date if empty) — `SCR-07` states the exact recorded span. `ABC Classification` evaluates strictly active `SKU`s with positive dispatched volume within that single `Base UoM` (reporting zero-volume active `SKU`s separately, excluding deactivated `SKU`s, and never mixing units), rendering an explicit explanation instead of broken percentages when volume is zero. `Dead Stock` checks `good` `Storage` stock per `(SKU, Batch, Storage Bin)` from its earliest receipt-to-warehouse timestamp against zero dispatch movement for that exact `(SKU, Batch)` (or unbatched `SKU`), placing `Batch Hold` and expired lots into a separate badged section excluded from the headline actionable `Dead Stock` count.

### Flow: US-05 — Track flow trends, exceptions, and cycle-count accuracy

```mermaid
flowchart TD
    Action{"User triggers load, filter change, or manual refresh on SCR-07"}
    Action -->|Filter change or URL query| FilterValid{"Period in 7, 30, 90 AND Dead Stock threshold in 30, 60, 90?"}
    FilterValid -->|No| FilterErr["SCR-07 Reject invalid input explicitly with allowed-values message (no silent fallback to default)"]

    Action -->|Press manual refresh| CooldownCheck{"Server durable refresh cooldown active?"}
    CooldownCheck -->|Yes| RefreshWait["SCR-07 Keep refresh button disabled and show brief wait message"]

    FilterValid -->|Yes| FetchTrends
    CooldownCheck -->|No| FetchTrends["Fetch analytical snapshot once (zero automatic 9-second polling)"]

    FetchTrends --> FlowTrends["Render daily inbound vs outbound trend in selected Base UoM and warehouse timezone (zero-activity days filled, Return to Supplier separate, opening_balance and internal moves excluded)"]
    FlowTrends --> ExceptionsAcc["Render Checker discrepancy lines vs distinct Short-Pick Freeze Hold events (non-double-count caveat), cycle-count accuracy (completed exact-match Blind Recount Tasks, Unmatched = inaccurate, pending separate), and Reason Code shrinkage (opening_balance excluded, Quarantine Write-off/Scrap included separately, surplus un-netted)"]
    ExceptionsAcc --> Badges["Show self-approval audit badges on each self-approved record and summary count (Sandbox vs sole-supervisor Custom Warehouse)"]
    Badges --> InspectOpt{"Manager inspects a badged adjustment or recount?"}
    InspectOpt -->|Yes| GoAudit["Navigate to existing audit / discrepancy review view"]
    InspectOpt -->|No| StayAn["Remain on SCR-07 (updates only on next filter change or manual refresh)"]
```

Every load, filter update, or manual refresh on `SCR-07 Analytical Dashboard` runs strictly on demand with zero automatic 9-second background polling. Filter parameters are validated strictly against `7 / 30 / 90` days (period) and `30 / 60 / 90` days (`Dead Stock` threshold); unsupported inputs are rejected explicitly with an allowed-values message rather than silently falling back to defaults. Pressing manual refresh checks a durable server-side cooldown (paired with temporarily disabling the refresh button in the interface) so rapid clicks across tabs or serverless instances receive a wait message. When allowed, `SCR-07` renders daily calendar-bucketed inbound-versus-outbound movement trends in the selected `Base UoM` and warehouse time zone (filling zero-activity days and the current partial day, excluding `opening_balance` seeds and internal moves, and breaking out `Return to Supplier` separately), separated `Checker` discrepancy lines versus distinct `Short-Pick` `Freeze Hold` events created in the period (noting no double-counting on already-frozen `Bin`s), cycle-count accuracy as the share of completed `Blind Recount Task`s with zero variance and zero `Unmatched Finding`s (pending reviews separate, cancelled/superseded excluded), and `Reason Code`-separated shrinkage and surplus (excluding `opening_balance`, including `Quarantine` `Write-off / Scrap` on its own line, never netting surplus against write-offs). Self-approval audit badges display beside each self-approved record and summary count for both `Sandbox Warehouse` and sole-supervisor `Custom Warehouse` approvals, linking out to the existing audit review views when inspected.

### Flow: US-06 — Enforce dashboard authorization, blind-count privacy, and role-switch safety

```mermaid
flowchart TD
    Nav["Actor navigates directly to SCR-07 or requests dashboard metrics"] --> AccessCheck{"Membership and active role check"}
    AccessCheck -->|Non-member Account Holder| NonMemberHide["Hide warehouse existence with zero count, SKU, or metadata leaked"]
    AccessCheck -->|Active role is Auditor, Dispatcher, or floor role| RoleDeny["SCR-07 Deny access with clear role-restriction explanation"]
    AccessCheck -->|Active role is Manager / Supervisor or System Administrator| AllowMgmt["Serve SCR-07 or SCR-04 balance-bearing data and record non-redacted balance view (deduplicated 10 min on SCR-04 polling)"]

    AllowMgmt --> SwitchRole{"Actor switches active role to Inventory Auditor via SCR-02 Role Switcher?"}
    SwitchRole -->|No| StayMgmt["Continue in management view"]
    SwitchRole -->|Yes| ClearCache["SCR-02 Immediately clear cached dashboard state from previous role (zero flash of manager metrics)"]
    ClearCache --> RouteAfterSwitch{"Was actor on SCR-07?"}
    RouteAfterSwitch -->|Yes| RoleDeny
    RouteAfterSwitch -->|No: opens SCR-04| AuditorSafe["SCR-04 Show strictly redacted Blind Recount queues only (no new balance-view log written)"]
    AuditorSafe --> PreserveLog["Earlier non-redacted balance-view timestamp stays preserved across 24-hour lookback window"]
    PreserveLog --> SubmitRecount["Submitting a Blind Recount Task within 24 hours attaches expected-stock-viewed notice for supervisor review"]
```

Direct navigation to `SCR-07 Analytical Dashboard` or requests for its underlying metrics first verify membership and active role server-side: non-members receive no hint that the warehouse exists, and non-management roles (`Inventory Auditor`, `WMS Operator / Dispatcher`, `Receiver`, `Picker / Storekeeper`, `Checker`, `Packer`, `Loader / Shipper`) see a clear role-restriction denial with zero leaked metrics or `SKU`s. Only `Warehouse Manager / Supervisor` and `System Administrator` load balance-bearing `SCR-04` / `SCR-07` views and trigger non-redacted balance-view logging (deduplicated to at most one entry per actor and warehouse per 10 minutes during automatic `SCR-04` polling). When a manager or administrator switches their active role to `Inventory Auditor` via `SCR-02`, all cached dashboard state from the previous role clears immediately so manager metrics never flash inside the auditor view; staying on `SCR-07` flips immediately to the role-restriction denial, while opening `SCR-04` shows strictly redacted `Blind Recount Task` queues with zero new balance-view logs written. The prior non-redacted balance-view timestamp remains intact across the 24-hour lookback window so any `Blind Recount Task` submitted afterward surfaces the *"expected stock may have been viewed"* notice for supervisor review.

## AC coverage

| AC | Shown by | Notes |
|---|---|---|
| AC-01 | Flow `US-01` → `Entry` → `CreateSeed` → `HomeNew` | On-demand launch from `SCR-01` or `SCR-02`; deterministic ~95-day baseline, zero external images, initial role `Warehouse Manager / Supervisor` |
| AC-02 | Flow `US-01` → `CheckExist` → `ReuseExisting` → `HomeExisting` | Single-`Sandbox Warehouse` invariant across repeated or concurrent launches; Free `Custom Warehouse` quota untouched |
| AC-03 | Flow `US-01` → `VerifySeed`; Flow `US-02` → `WipeReseed` | Cross-context reconciliation (zero discrepancy, `<= 1` owner `in_progress` task, matching holds and putaway commitments) verified after create and reset |
| AC-04 | Flow `US-02` → `ResetDlg` → `WarnCheck` → `WipeReseed` → `DoneReset` | Simple confirmation without verbatim name; owner-only active-work warning; preserves identity/name/timezone/owner/balance logs; redirects home in Manager/Admin role |
| AC-05 | Flow `US-02` → `AuthCheck` → `HideNotFound` / `ResetDenied` | Hides existence from non-members; denies non-owners (including non-owner `System Administrator`) and any `Custom Warehouse` |
| AC-06 | Flow `US-02` → `SoloInfo`, `InviteBlocked`, `DangerDlg` → `Deleted` | Solo indicator replaces `Seat` quota; blocks new invites/adds (no silent eviction of legacy members); preserves verbatim `Danger Zone` deletion |
| AC-07 | Flow `US-02` → `CooldownCheck` → `WaitErr`, `ConcurrentNote` → `ConflictErr` | Immediate wait rejection on active reset/cooldown (create/delete exempt); immediate conflict rejection on concurrent floor mutation |
| AC-08 | Flow `US-03` → `MgmtLoad`, `AgeCheck` → `ShowAge` / `HideAge` | Management pulse, stock-health counts, `Short-Pick` freeze reasons, shortage alerts, role-limited quick actions, owner-only age notice in Manager/Admin view |
| AC-09 | Flow `US-03` → `FloorLoad` | Server-side omission of management metrics; role-specific queues and active task/cart shortcuts for all 6 floor/operator roles |
| AC-10 | Flow `US-03` → `AuditorLoad` | Server-side blind-count redaction for `Inventory Auditor`; generic `Blind Recount Task` queue counts only |
| AC-11 | Flow `US-03` → `PollLoop` → `Tick` / `Pause` → `Resume` | 9-second polling while visible and active within 90 s; pauses when hidden or idle past 90 s and resumes cleanly |
| AC-12 | Flow `US-04` → `LoadSpace` | `Fill Rate` per `Storage` `Zone` (any `Quality Status > 0`, empty zones shown with dash) alongside `Soft Freeze` count |
| AC-13 | Flow `US-04` → `LoadAbc` → `AbcCalc` | Single `Base UoM` isolation (highest active `SKU` default, alpha tie-break), active `SKU`s `> 0` volume, separate zero-volume count, `A/B/C` deterministic tie-break |
| AC-14 | Flow `US-04` → `HistCheck` → `ShortHist`; `ZeroVol` → `EmptyAbc` | Short-history banner in warehouse-timezone calendar days (earliest ledger entry or creation date); explicit zero-volume message |
| AC-15 | Flow `US-04` → `DeadEval` → `HoldSplit` → `BadgedSep` / `HeadlineDead` | Per `(SKU, Batch, Storage Bin)` `good` stock age from earliest receipt; zero dispatch by `(SKU, Batch)`; `Batch Hold`/expired separated from headline count |
| AC-16 | Flow `US-05` → `FlowTrends` | Daily calendar buckets in single `Base UoM` and warehouse timezone; zero-day fill; `Return to Supplier` separate; `opening_balance`/internal excluded; manual refresh only |
| AC-17 | Flow `US-05` → `ExceptionsAcc` → `Badges` | `Checker` lines vs distinct `Short-Pick` holds; exact-match bin-task accuracy (`Unmatched` inaccurate, pending separate); `Reason Code` shrinkage & un-netted surplus; self-approval badges |
| AC-18 | Flow `US-05` → `FilterValid` → `FilterErr`; `CooldownCheck` → `RefreshWait` | Explicit rejection of unsupported filters (no silent fallback); durable server-side refresh cooldown plus disabled button state |
| AC-19 | Flow `US-06` → `AccessCheck` → `NonMemberHide` / `RoleDeny` | Hides existence from non-members; denies all 7 non-management roles on direct `SCR-07` navigation or metric requests |
| AC-20 | Flow `US-06` → `SwitchRole` → `ClearCache` → `AuditorSafe` → `PreserveLog` → `SubmitRecount` | Clears cached previous-role state immediately; logs balance views only for Manager/Admin (10-min dedup on `SCR-04` polling); preserves 24-hour prior-view timestamp |
