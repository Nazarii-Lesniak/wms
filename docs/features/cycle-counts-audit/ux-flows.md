---
status: approved
feature_size: "M"
updated_at: "2026-12-23"
---

# UX flows — cycle-counts-audit

> User flows for every UI-touching §4 user story, produced by `ux-flows` (after `clarify`, before
> `design`) and read by `design` (evidence for the target-surface + UI-architecture decisions),
> `sequences` (UI-driven flows align on SCR ids), `screens` (details every inventory row) and
> `plan-tests` (the e2e-through-UI paths). **Always markdown + mermaid `flowchart`**, whatever the
> design tool — this artifact is flow-altitude, not visual design.

## Platform decisions

- **Posture:** `responsive-both` — per `docs/design-system.md` (100% functional parity across warehouse-floor mobile phones `< 768px` and supervisor/dispatcher desktop screens `>= 1024px`, without desktop-only or hover-only traps).
- **Navigation shape:** Entered via the existing Workspace Shell (`Audit` / `Cycle Counts` destination for campaigns, recount queue, and discrepancy review) and from the `Active Task/Cart Banner` resume action when an `Inventory Auditor` holds an `in_progress` `Blind Recount Task` while viewing another role. Action dialogs (`SCR-02`, `SCR-07`) return cleanly to their launching directory or queue without losing active filters.
- **Modality:** Full-page routes for Cycle Count Campaigns Directory (`SCR-01`), Blind Recount Task Queue (`SCR-03`), Blind Count Execution Terminal (`SCR-04`), Discrepancy Adjustments Queue & History (`SCR-05`), and Discrepancy Adjustment Review & Settlement (`SCR-06`); non-blocking modal dialog on desktop / bottom-sheet drawer on mobile (`< 768px`) for Launch Cycle Count Campaign (`SCR-02`) and Supervisor Recount Reclaim & Freeze Hold Dialog (`SCR-07`).
- **Role-visibility boundary:** All 9 active warehouse roles can browse and filter `SCR-01`, `SCR-03`, and `SCR-05`, with strict field redaction whenever the active role is `Inventory Auditor` (hiding `SKU`-scoped campaign titles/labels and target-`SKU` filters, expected `SKU` lists, `Discrepancy Adjustment` detail rows and outcome tags, and all variance amounts—and excluding redacted fields from search). `Warehouse Manager / Supervisor` and `WMS Operator / Dispatcher` operate `SCR-02` and cancel `open` campaign-origin counts in `SCR-01`; `Inventory Auditor` exclusively claims and executes `SCR-04`; `Warehouse Manager / Supervisor` exclusively operates `SCR-06` (including `Unmatched Finding` re-linking and Approve/Reject) and `SCR-07` (stalled recount reclaim, layering/releasing manual `Freeze Hold`s). Every mutation re-verifies active role server-side; `Discrepancy Adjustment` self-approval checks `Account Holder` identity.
- **Open question carried forward (`spec.md` §8 Q3):** On `SCR-04`, structured QR labels auto-populate `(SKU, Batch, expiry)` while plain `SKU` scans require manual `Batch` entry with zero expected-lot hints — confirmed default carried into `screens` / `ux-flows`.
- **Backend-only user stories:** None — all 6 user stories (`US-01` through `US-06`) in `spec.md` §4 touch a human-facing UI.

## Screen inventory

| ID | Screen | Purpose | Entry | Exit |
|---|---|---|---|---|
| SCR-01 | Cycle Count Campaigns Directory | Browse, search, and filter tenant-scoped `Cycle Count Campaign` records (`uk`/`en`, idle/visibility-gated refresh), inspect per-`Bin` progress, cancel `open` campaign-origin counts, and launch `SCR-02`; redacts `SKU`-scoped titles and target filters for `Inventory Auditor` | Workspace Shell (`Audit`), return from `SCR-02` or `SCR-07` | `SCR-02`, `SCR-03`, `SCR-05`, `SCR-07`, Workspace Shell |
| SCR-02 | Launch Cycle Count Campaign Dialog | Configure and launch a manual `Cycle Count Campaign` targeting selected `Storage` `Bin` locations, a `Storage` `Zone`/aisle range, or `Storage` `Bin` locations holding selected `SKU` items (`on_hand > 0`), showing `allocated`/`expected` warnings and overlap links before placing `cycle_count` `Freeze Hold`s | `Warehouse Manager / Supervisor` or `WMS Operator / Dispatcher` action in `SCR-01` | `SCR-01` |
| SCR-03 | Blind Recount Task Queue | Browse, search, and filter open and `in_progress` `Blind Recount Task` records (`Short-Pick`, `Cycle Count Campaign`, rejected `attempt + 1`) with idle/visibility-gated refresh; claim atomically, resume active recount, or launch supervisor reclaim in `SCR-07` | Workspace Shell (`Audit`), `SCR-01`, return from `SCR-04` or `SCR-07`, `Active Task/Cart Banner` | `SCR-04`, `SCR-07`, Workspace Shell |
| SCR-04 | Blind Count Execution Terminal | Execute a strictly blind full-`Bin` physical count (target `Bin` address only; client-side draft keyed by claim token) via 3-way barcode scan (`USB` wedge, camera, `Simulate Scan` over assigned `Bin` + general active catalog), live `SKU Packaging -> Base UoM` preview, `Unmatched Finding` capture, unconditional empty-`Bin` confirmation, and atomic submission | `Inventory Auditor` Claim / Resume in `SCR-03` or `Active Task/Cart Banner` | `SCR-03` |
| SCR-05 | Discrepancy Adjustments Queue & History | Browse, search, and filter tenant-scoped `Discrepancy Adjustment` records (`Pending Review`, `Approved`, `Rejected`) with idle/visibility-gated refresh; strictly redacts detail rows, outcome tags, expected `SKU` lists, and variance numbers for `Inventory Auditor` (search ignores redacted fields) | Workspace Shell (`Audit`), `SCR-01`, return from `SCR-06` | `SCR-06`, Workspace Shell |
| SCR-06 | Discrepancy Adjustment Review & Settlement | Whole-`Bin` `Warehouse Manager / Supervisor` review showing all tuples (`matched`, `shorted`, omitted-as-`0`, `surplus`, swapped-`Batch`, `Batch Hold`/expiry badges, `Unmatched Finding`s, advisory warnings, prior-view badge), inline `Unmatched Finding` re-link, default/per-row `Quarantine` `Bin` selection, and atomic **Approve** or **Reject** | `Warehouse Manager / Supervisor` Review action in `SCR-05` | `SCR-05`, `SCR-03` |
| SCR-07 | Supervisor Recount Reclaim & Freeze Hold Dialog | Reclaim a stalled `in_progress` `Blind Recount Task` (`Reason Code`, claim-token invalidation, hold preserved), layer a manual supervisor `Freeze Hold` onto an audit-frozen `Bin`, or release specifically a coexisting `manual` `Freeze Hold` while keeping audit/`short_pick` hold active | `Warehouse Manager / Supervisor` action in `SCR-01`, `SCR-03`, or existing Bin detail view | `SCR-01`, `SCR-03`, Bin detail |

## Flows

### Flow: US-01 — Launch and manage Cycle Count Campaigns

```mermaid
flowchart TD
    Dir["SCR-01 Cycle Count Campaigns Directory"] --> Choice{"User selects campaign action"}

    Choice -->|Launch Campaign| OpenLaunch["SCR-02 Launch Cycle Count Campaign Dialog"]
    OpenLaunch --> SelectTargets["Select Storage Bins, Zone/aisle range, or SKUs (full-Bin count label)"]
    SelectTargets --> RoleL{"Role Supervisor or Dispatcher?"}
    RoleL -->|No| AuthErrL["SCR-02 Plain-language authorization denial"]
    RoleL -->|Yes| ValidL{"Valid targets, active Storage only, SKU union on_hand > 0, and <= Bin cap?"}
    ValidL -->|No| TargetErr["SCR-02 Block atomically: explain target, zone, union, or cap rule"] --> SelectTargets
    ValidL -->|Yes| PreviewWarn["Show warnings for allocated/expected stock and existing active recount / Pending Review overlaps"]
    PreviewWarn --> ConfirmL["Confirm launch"]
    ConfirmL --> CommitL["Place cycle_count Freeze Hold (redirect expected), link existing active task or Pending Review adjustment, spawn open Blind Recount Tasks"] --> Dir

    Choice -->|Cancel open campaign-origin count| RoleC{"Role Supervisor or Dispatcher?"}
    RoleC -->|No| AuthErrC["SCR-01 Plain-language authorization denial"]
    RoleC -->|Yes| CancelCheck{"Count is open AND campaign-origin (not in_progress, Pending Review, or rejected attempt+1)?"}
    CancelCheck -->|No| CancelErr["SCR-01 Block: explain active/review/mandatory-recount rule"] --> Dir
    CancelCheck -->|Yes| SharedCheck{"Linked to shared Short-Pick or other campaign?"}
    SharedCheck -->|Yes| DetachOnly["Detach this campaign link only (shared task and hold stay active)"] --> UpdateStatus
    SharedCheck -->|No| CancelTask["Cancel task and release cycle_count Freeze Hold only (keep manual/short_pick holds)"] --> UpdateStatus
    UpdateStatus["Set campaign Cancelled (all cancelled) or Completed with cancelled indicator (rest settled)"] --> Dir
```

A `Warehouse Manager / Supervisor` or `WMS Operator / Dispatcher` opens `SCR-02 Launch Cycle Count Campaign Dialog` from `SCR-01` and selects targets as specific active `Storage` `Bin` locations, a `Storage` `Zone`/aisle range (automatically skipping inactive bins and rejecting only if zero active `Storage` bins remain), or selected `SKU` items (labeled explicitly as full-`Bin` counts; union must have at least one active `Storage` `Bin` with `on_hand > 0`, ignoring `expected`-only bins). Submitting re-verifies role authority, rejects zero targets, explicitly selected inactive/non-`Storage` bins, or cap overflows, warns on active `allocated`/`expected` stock without blocking launch, links any `Bin` already covered by an active `Blind Recount Task` or `Pending Review` `Discrepancy Adjustment` instead of duplicating it, places `cycle_count` `Freeze Hold`s (blocking new allocations, putaways, and picks while redirecting `expected` commitments), and returns to `SCR-01`. Cancelling an `open` campaign-origin count from `SCR-01` blocks `in_progress`, `Pending Review`, or mandatory rejected `attempt + 1` counts; detaches only this campaign's link when shared with a `Short-Pick` or another campaign; or cancels the standalone task releasing only its `cycle_count` `Freeze Hold`, updating the campaign terminal status accordingly.

### Flow: US-02 — Claim and execute strictly blind full-Bin counts

```mermaid
flowchart TD
    Queue["SCR-03 Blind Recount Task Queue"] --> ClaimCheck{"Active role Inventory Auditor, task open, 0 other In Progress tasks, and attempt+1 allowed?"}
    ClaimCheck -->|No| ClaimErr["SCR-03 Block: role denied, already claimed, max-1 active task, or prior-auditor attempt+1 block"]
    ClaimCheck -->|Yes| Term["SCR-04 Blind Count Execution Terminal (assigned Bin address only; client draft keyed by claim token)"]

    Term --> ScanAct{"Auditor action"}
    ScanAct -->|Scan Bin + SKU/Packaging/QR or Simulate Scan (general catalog only)| ScanCheck{"Valid barcode, matches assigned Bin, qty integer >= 1, and Batch non-blank if tracked?"}
    ScanCheck -->|No| ScanErr["SCR-04 Reject malformed, wrong Bin, zero/negative/non-integer qty, or blank Batch (no stock hint leaked)"] --> Term
    ScanCheck -->|Yes: known active catalog match| AddLine["Add/increment physical count line with live Packaging -> Base UoM preview (defect/quarantine flagged Unmatched)"] --> Term
    ScanCheck -->|Yes: unknown Batch or inactive/unlisted SKU| AddUnmatched["Add Unmatched Finding line (code <= 120 chars, note <= 500 chars)"] --> Term

    ScanAct -->|Submit count| EmptyCheck{"0 scanned lines?"}
    EmptyCheck -->|Yes| EmptyConfirm{"Unconditional empty-Bin confirmation checked? (identical prompt always)"}
    EmptyConfirm -->|No| EmptyErr["SCR-04 Require explicit empty-Bin confirmation (no expected-stock hint)"] --> Term
    EmptyConfirm -->|Yes| SubmitServer
    EmptyCheck -->|No| SubmitServer

    SubmitServer["Server re-checks claim token (rejects stale/reclaimed or already-closed) & compares all expected (SKU, Batch, Quality Status) tuples (omitted = 0)"] --> VarCheck{"Exact match on all tuples AND 0 Unmatched Findings?"}
    VarCheck -->|Yes: zero variance| AutoClose["Auto-close Blind Recount Task, advance linked campaigns, release cycle_count/short_pick holds only (manual holds stay)"] --> Queue
    VarCheck -->|No: any variance or Unmatched Finding| PendingAdj["Create 1 whole-Bin Pending Review Discrepancy Adjustment (keep Bin audit hold active; link waiting campaigns)"] --> Queue
```

An `Inventory Auditor` claims an open `Blind Recount Task` from `SCR-03`; claiming checks role authority, task availability, the single-active-task-per-worker limit, and (for rejected `attempt + 1` recounts in a `Custom Warehouse`) blocks the prior `Account Holder` at claim time whenever another active accepted `Inventory Auditor` or `Warehouse Owner` exists (allowing same-auditor recount with an audit/warning badge otherwise or in `Sandbox Warehouse`). `SCR-04` shows only the assigned `Bin` canonical address, persists drafts strictly on the client under the claim token (zero server writes per scan), and offers 3-way barcode input where `Simulate Scan` exposes only the assigned `Bin` barcode and the general active warehouse catalog. Malformed barcodes, wrong `Bin` scans, zero/negative/non-integer quantities, and blank `Batch` values on batch-tracked `SKU` items are rejected without hinting expected stock. Physical `defect`/`quarantine` items, unknown `Batch` codes, and inactive/unlisted `SKU` items capture cleanly as `Unmatched Finding` lines. Submitting zero lines requires the identical unconditional empty-`Bin` confirmation regardless of expected stock. Server-side submission rejects stale/reclaimed claim tokens or already-closed tasks, counts omitted expected tuples as `0`, and either auto-closes zero-variance counts (releasing only `cycle_count`/`short_pick` `Freeze Hold`s) or opens exactly one whole-`Bin` `Pending Review` `Discrepancy Adjustment` while keeping the `Bin` frozen.

### Flow: US-03 — Review and resolve Discrepancy Adjustments atomically

```mermaid
flowchart TD
    List["SCR-05 Discrepancy Adjustments Queue & History"] --> OpenRev{"Active role Supervisor AND adjustment Pending Review?"}
    OpenRev -->|No| OpenErr["SCR-05 Block: authorization denial or already settled"]
    OpenRev -->|Yes| Review["SCR-06 Discrepancy Adjustment Review & Settlement (whole-Bin view, badges, prior-view notice)"]

    Review --> Act{"Supervisor action"}
    Act -->|Re-link newly created/activated SKU or Batch| Relink["Update Unmatched Finding row with active catalog SKU/Batch"] --> Review

    Act -->|Approve whole-Bin (auto-stamps cycle_count_variance)| SoD{"Same Account Holder as counter?"}
    SoD -->|Yes: Custom Warehouse with >=1 other active supervisor/Owner| SoDErr["SCR-06 Block: segregation of duties violation"] --> Review
    SoD -->|Yes: Sole active supervisor/Owner in Custom| SelfReason{"Valid override Reason Code + non-empty note <= 500 chars?"}
    SelfReason -->|No| SelfErr["SCR-06 Require mandatory Reason Code and explanation"] --> Review
    SelfReason -->|Yes| SettleChecks
    SoD -->|No, OR Sandbox Warehouse (badges self-approved)| SettleChecks

    SettleChecks{"All Unmatched SKU/Batch linked, live on_hand matches baseline, on_hand >= allocated (incl. reclassification), Quarantine Bin active if needed, & still Pending Review?"}
    SettleChecks -->|No| SettleErr["SCR-06 Block atomically: explain stale drift, allocated blocker (cancel/re-allocate order or Reject), unregistered finding, missing Quarantine Bin, or duplicate race"] --> Review
    SettleChecks -->|Yes| PostLedger["Atomic whole-Bin settle: Bin to/from lost_and_found, Quarantine routing (expired/held surplus -> quarantine; min(expected,found) direct reclass), advance campaigns, release audit/short_pick holds only"] --> List

    Act -->|Reject whole-Bin (typoed findings / miscount)| RejReason{"Valid Reason Code (note if other) AND still Pending Review?"}
    RejReason -->|No| RejErr["SCR-06 Block: mandatory Reason Code or duplicate settlement race"] --> Review
    RejReason -->|Yes| SpawnRecount["Close attempt N Rejected, keep Bin frozen, spawn open attempt+1 Blind Recount Task"] --> Queue["SCR-03 Blind Recount Task Queue"]
```

A `Warehouse Manager / Supervisor` opens a `Pending Review` `Discrepancy Adjustment` from `SCR-05` into `SCR-06`, seeing all matched, shorted, omitted-as-`0`, surplus, and swapped-`Batch` rows together with `Batch Hold`/expiry badges, `Unmatched Finding` items, `static`/weight-limit advisory warnings (never blocking physical surplus), and any *"expected stock may have been viewed"* badge. After `WMS Operator / Dispatcher` registers/activates any missing `SKU` or `Batch`, the supervisor re-links the `Unmatched Finding` row inline in `SCR-06`. Choosing **Approve** (whole-`Bin` only; no partial-line approval; stamps `cycle_count_variance`) enforces `Account Holder`-level segregation of duties (blocking in `Custom Warehouse` when another active supervisor/`Warehouse Owner` exists, requiring an override `Reason Code` + note for a sole active supervisor, and badging `Sandbox Warehouse` self-approvals), verifies all findings are linked, confirms live `on_hand` matches the submission baseline, checks `on_hand >= allocated` (including direct `Storage -> Quarantine` reclassifications), validates active unfrozen `Quarantine` `Bin` selection (default header bin with per-row override), evaluates `Batch` expiry at Approval time, posts balanced zero-sum `Stock Ledger` entries atomically, advances campaigns, and releases only `cycle_count`/`short_pick` `Freeze Hold`s. Choosing **Reject** requires a `Reason Code` (also the clean path for typoed/false findings), closes `attempt N` as `Rejected`, keeps the `Bin` frozen, and spawns a mandatory `open` `attempt + 1` recount in `SCR-03`.

### Flow: US-04 — Reclaim stalled recounts and protect Freeze Hold ownership

```mermaid
flowchart TD
    Entry{"Supervisor action entry"} -->|Reclaim stalled Blind Recount Task in SCR-03| Dialog["SCR-07 Supervisor Recount Reclaim & Freeze Hold Dialog"]
    Entry -->|Layer/release manual Freeze Hold in SCR-01 or Bin detail| Dialog

    Dialog --> Op{"Selected operation"}
    Op -->|Reclaim in_progress Blind Recount Task| RecCheck{"Role Supervisor, task in_progress, valid Reason Code (note if other)?"}
    RecCheck -->|No| RecErr["SCR-07 Block: unauthorized, task not in_progress, or missing Reason Code"] --> Dialog
    RecCheck -->|Yes| RecOk["Return task to open, invalidate claim token (discards client draft), keep Freeze Hold active"] --> Queue["SCR-03 Blind Recount Task Queue"]

    Op -->|Layer manual Freeze Hold| LayerCheck{"Bin does NOT already have active manual Freeze Hold AND valid Reason Code?"}
    LayerCheck -->|No| LayerErr["SCR-07 Block: duplicate manual hold rejected or missing Reason Code"] --> Dialog
    LayerCheck -->|Yes| LayerOk["Add independent manual Freeze Hold alongside any short_pick/cycle_count hold (no unfreeze window)"] --> BackDir["Return to SCR-01 / Bin detail"]

    Op -->|Full manual Bin unblock| UnblockCheck{"Active Blind Recount Task OR Pending Review Discrepancy Adjustment exists?"}
    UnblockCheck -->|Yes| UnblockErr["SCR-07 Block premature unblock: resolve active recount or pending adjustment first"] --> Dialog
    UnblockCheck -->|No| UnblockOk["Release active manual Freeze Hold; clear Soft Freeze only if 0 holds remain"] --> BackDir

    Op -->|Release coexisting manual hold record only| RelManOk["Release manual Freeze Hold record; keep audit/short_pick hold and Soft Freeze active"] --> BackDir
```

A `Warehouse Manager / Supervisor` opens `SCR-07` from `SCR-03`, `SCR-01`, or the existing Bin detail screen. Reclaiming a stalled `in_progress` `Blind Recount Task` requires a mandatory `Reason Code`, returns the task to `open`, invalidates the active claim token (so client-side draft scans are rejected and discarded on sync/submit), and preserves the `Bin`'s `Freeze Hold`. Layering a manual supervisor `Freeze Hold` onto an audit-frozen `Bin` adds the independent hold without forcing a temporary unfreeze window (while rejecting a second `manual` hold on an already manually frozen `Bin`). Attempting full manual unblock of a `Bin` while an active recount or `Pending Review` adjustment exists is blocked clearly, whereas releasing *specifically* a coexisting `manual` hold record clears only that record while keeping the audit/`short_pick` hold and `Soft Freeze` active until count settlement.

### Flow: US-05 — Preserve blind-count secrecy and cross-module audit integrity

```mermaid
flowchart TD
    Shell["Workspace Shell (Role Switcher + navigation)"] --> RoleAct{"Active role or navigation event"}

    RoleAct -->|Active role is Inventory Auditor| Redact["Redact target-SKU titles/filters, expected SKU lists, Stock Quant, Stock Ledger, adjustment detail rows/outcome tags, and all variances; exclude redacted fields from search (do NOT log prior-view)"]
    RoleAct -->|Non-redacted balance view: inventory, inbound, outbound, campaign targets, or adjustment history| TrackView["Log non-redacted access per (Account Holder, warehouse)"] --> FlagLater["If Account Holder later submits a Blind Recount Task within lookback window, stamp 'expected stock may have been viewed' badge"]

    RoleAct -->|Switch role while holding in_progress Blind Recount Task| Banner["Display persistent Active Task/Cart Banner with Resume CTA"] --> Resume["Open SCR-04 Blind Count Execution Terminal"]

    RoleAct -->|Admin revokes Inventory Auditor role / removes member / voluntary departure| Guard{"Holds in_progress Blind Recount Task?"}
    Guard -->|Yes| BlockLeave["Block revoke/removal/departure until submitted or supervisor-reclaimed in SCR-07"]
    Guard -->|No| AllowLeave["Permit membership or role change"]

    RoleAct -->|Dual-role worker claims Putaway/Pick/Putback/Blind Recount| MaxOne{"Already holds any in_progress floor task?"}
    MaxOne -->|Yes| BlockClaim["Block claim (single active task per worker across all task types)"]
    MaxOne -->|No| AllowClaim["Allow atomic claim"]
```

This cross-cutting flow protects blind-count independence and task integrity across the workspace. Whenever a member's active role is `Inventory Auditor`, audit and inventory views redact all sensitive fields (and search never matches redacted fields), without logging a prior-view warning. Whenever an `Account Holder` visits any non-redacted balance-bearing screen (`inventory` stock/ledger, `inbound`, `outbound`, `Cycle Count Campaign` target details, or `Discrepancy Adjustment` reviews/history), the workspace records `(Account Holder, warehouse)` access so subsequent blind-count submissions within the lookback window carry the *"expected stock may have been viewed"* badge. Holding an `in_progress` `Blind Recount Task` across role switches surfaces the persistent `Active Task/Cart Banner` pointing back to `SCR-04`, blocks role revocation/member removal/departure until submitted or reclaimed in `SCR-07`, and enforces the single-active-task-per-worker lock uniformly across all floor task types.

### Flow: US-06 — Monitor Cycle Count Campaigns, recount queues, and audit history across roles

```mermaid
flowchart TD
    Shell["Workspace Shell (uk/en, mobile & desktop)"] --> Mem{"Active membership in target warehouse?"}
    Mem -->|No| Hide["Hide warehouse existence completely (Not Found)"]
    Mem -->|Yes| Dest{"Member opens audit view"}

    Dest -->|Campaigns| CView["SCR-01 Cycle Count Campaigns Directory"]
    Dest -->|Recount Queue| QView["SCR-03 Blind Recount Task Queue"]
    Dest -->|Discrepancies & History| AView["SCR-05 Discrepancy Adjustments Queue & History"]

    CView --> Filter["Search & filter by status, Zone, Bin, SKU (non-redacted only), or assignee"]
    QView --> Filter
    AView --> Filter

    Filter --> RoleMask{"Active role Inventory Auditor?"}
    RoleMask -->|Yes| Masked["Render redacted view (no SKU-scoped titles, target filters, outcome tags, expected/variance numbers; search excludes redacted fields)"] --> Poll
    RoleMask -->|No| Full["Render full role-scoped view"] --> Poll

    Poll{"Tab visible AND idle <= 90s?"}
    Poll -->|Yes| Refresh["Auto-refresh every 8-10s (zero cron jobs)"] --> Filter
    Poll -->|No| Pause["Pause background polling (0 requests)"]
```

Any authenticated warehouse member holding one of the 9 operational roles enters `SCR-01`, `SCR-03`, or `SCR-05` in `uk` (default) or `en` with full desktop and mobile parity; non-members receive a hide-existence `Not Found` denial. Each view provides warehouse-scoped search and filtering, switches cleanly between redacted (`Inventory Auditor`) and full role-scoped rendering without allowing search to probe redacted fields, and gates 8–10 second queue refresh strictly on visible tab + ≤ 90 seconds idle activity (zero requests when hidden/idle, zero background schedulers).

## AC coverage

| AC | Shown by | Notes |
|---|---|---|
| AC-01 | Flow US-01 → `SCR-01` / `SCR-02` (`PreviewWarn`, `CommitL`, `DetachOnly`, `CancelTask`, `UpdateStatus`) | Covers manual launch (`Bin`, `Zone`/range, `SKU` union), `cycle_count` `Freeze Hold` + pick/alloc/putaway block, `expected` redirect, overlap link to active task or `Pending Review`, detach-only shared cancel, and `Cancelled`/`Completed` campaign status. |
| AC-02 | Flow US-01 → `SCR-02` / `SCR-01` (`TargetErr`, `CancelErr`) | Covers zero targets, explicit inactive/non-`Storage` `Bin`, empty `SKU` union (`on_hand > 0`), `Bin` cap overflow, and blocking cancel of `in_progress`, `Pending Review`, or rejected `attempt + 1` counts. |
| AC-03 | Flow US-02 → `SCR-03` / `SCR-04` (`ClaimCheck`, `Term`, `AddLine`, `EmptyConfirm`, `AutoClose`) | Covers atomic claim, blind address-only view, 3-way scan (`Simulate Scan` = assigned `Bin` + general catalog), live `Base UoM` conversion preview, unconditional empty-`Bin` confirmation, zero-variance auto-close, and releasing audit/`short_pick` holds only. |
| AC-04 | Flow US-02 → `SCR-04` (`AddUnmatched`, `SubmitServer`, `PendingAdj`) | Covers omitted expected tuples counted as `0`, ±1 variances, swapped `Batch`, `Unmatched Finding` capture, single whole-`Bin` `Pending Review` `Discrepancy Adjustment`, and keeping audit hold active. |
| AC-05 | Flow US-02 → `SCR-03` / `SCR-04` (`ClaimErr`, `ScanErr`, `EmptyErr`, `SubmitServer`) | Covers malformed/wrong-`Bin` scans, zero/negative/non-integer qty, blank `Batch` on tracked `SKU`, missing unconditional empty-`Bin` confirm, stale/reclaimed claim token or closed resubmit, and max-1 active task block. |
| AC-06 | Flow US-03 → `SCR-05` / `SCR-06` (`Relink`, `PostLedger`, `SpawnRecount`) | Covers whole-`Bin` review, inline `Unmatched Finding` re-link, `cycle_count_variance` stamping, live `on_hand` baseline check, approval-time expiry check, `Quarantine` routing (`quarantine` status for expired/held surplus, `min(expected,found)` direct reclass), campaign advance, audit-only hold release, and Reject spawning `attempt + 1` with Claim-time `Custom Warehouse` exclusion incl. `Warehouse Owner`. |
| AC-07 | Flow US-03 → `SCR-06` (`SettleChecks`, `SettleErr`) | Covers whole-`Bin` no-partial-approval, `on_hand >= allocated` (incl. reclassification), stale-`on_hand` drift, single-winner Approve/Reject race, unregistered/inactive/unlisted `Unmatched Finding` block, missing active `Quarantine` `Bin` block, and non-blocking `static`/weight advisory warnings. |
| AC-08 | Flow US-03 → `SCR-06` (`SoD`, `SoDErr`, `SelfReason`, `SelfErr`) | Covers `Account Holder`-level SoD in `Custom Warehouse` (sole active supervisor/`Warehouse Owner` exception requiring `Reason Code` + note + permanent badge) and `Sandbox Warehouse` self-approval with visible badge. |
| AC-09 | Flow US-04 → `SCR-07` (`RecOk`, `LayerOk`, `LayerErr`) | Covers stalled `in_progress` `Blind Recount Task` reclaim (claim-token invalidation, hold preserved) and layering `manual` `Freeze Hold` onto audit-frozen `Bin` (rejecting duplicate `manual` on `manual`). |
| AC-10 | Flow US-04 → `SCR-07` (`UnblockCheck`, `UnblockErr`, `RelManOk`, `UnblockOk`) | Covers blocking full manual unblock during active recount/`Pending Review` adjustment, allowing release of coexisting `manual` hold record only while audit hold keeps `Soft Freeze`, and preserving `Soft Freeze` whenever any hold remains. |
| AC-11 | Flow US-06 + US-05 → `SCR-01` / `SCR-03` / `SCR-05` (`Filter`, `RoleMask`, `Masked`, `Poll`, `Refresh`, `Pause`, `Redact`) | Covers 9 roles browsing/filtering in `uk`/`en` across mobile & desktop, 8–10s refresh paused when hidden or idle > 90s, and full `Inventory Auditor` redaction incl. `SKU`-scoped campaign titles, outcome tags, all variances, and redacted-field search exclusion. |
| AC-12 | Flows US-01..US-06 (`RoleL`, `RoleC`, `ClaimCheck`, `OpenRev`, `RecCheck`, `Mem`, `Hide`) | Covers cross-tenant hide-existence (`Not Found`) and strict server-side role checks across campaign launch/cancel, recount claim/submit, `Unmatched Finding` re-link, Approve/Reject, reclaim, and manual `Freeze Hold`. |
| AC-13 | Flows US-01, US-02, US-03, US-04, US-05 (`CommitL`, `DetachOnly`, `PostLedger`, `TrackView`, `FlagLater`, `Banner`, `Resume`, `Guard`, `BlockLeave`, `MaxOne`) | Covers (a) `Short-Pick` shared task linking, (b) manual vs approved `lost_and_found` boundary on frozen bins, (c) `expected` redirect & Bin edit/deactivate/remove guard (enforced in `topology`/`inventory`), (d) role-revoke/remove/departure block, (e) `Active Task/Cart Banner` + non-redacted `(Account Holder, warehouse)` prior-view tracking, and (f) max-1 active floor task across all task types. |
