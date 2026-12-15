---
status: approved
feature_size: "M"
updated_at: "2026-12-15"
---

# UX flows — inbound-receiving

> User flows for every UI-touching §4 user story, produced by `ux-flows` (after `clarify`, before
> `design`) and read by `design` (evidence for the target-surface + UI-architecture decisions),
> `sequences` (UI-driven flows align on SCR ids), `screens` (details every inventory row) and
> `plan-tests` (the e2e-through-UI paths). **Always markdown + mermaid `flowchart`**, whatever the
> design tool — this artifact is flow-altitude, not visual design.

## Platform decisions

- **Posture:** `responsive-both` — per `docs/design-system.md` (100% functional parity across warehouse-floor mobile phones `< 768px` and desktop screens `>= 1024px`, without desktop-only or hover-only traps).
- **Navigation shape:** Entered via the existing Workspace Shell (`Inbound` destination for `ASN` directory and `Putaway Queue`, plus `Quarantine` disposition access for `Warehouse Manager / Supervisor`). Mutation flows (`SCR-02`, `SCR-04`, `SCR-09`) return cleanly to their launching list or receiving screen without losing active filter context or unsaved receiving inputs.
- **Modality:** Full-page routes for Inbound ASNs Directory (`SCR-01`), Dock Receiving Terminal (`SCR-03`), Discrepancy Review & Closure View (`SCR-05`), Quarantine Stock & Disposition View (`SCR-06`), Putaway Task Queue (`SCR-07`), and Putaway Task Execution View (`SCR-08`); non-blocking modal dialog on desktop / bottom-sheet drawer on mobile (`< 768px`) for ASN Create / Edit Form (`SCR-02`), On-Demand Barcode Label Preview & PDF Print (`SCR-04`), and Stalled Putaway Task Reclaim Dialog (`SCR-09`).
- **Role-visibility boundary:** All 9 active warehouse roles can browse and filter `SCR-01` and `SCR-07`; `WMS Operator / Dispatcher` exclusively mutates `SCR-02`; `Receiver` exclusively operates `SCR-03`; `Receiver`, `WMS Operator / Dispatcher`, and `Picker / Storekeeper` can open `SCR-04`; `Warehouse Manager / Supervisor` exclusively executes `SCR-05`, `SCR-06`, and `SCR-09`; `Picker / Storekeeper` exclusively claims and executes `SCR-07 -> SCR-08` (with server-side role re-verification on every mutation).
- **Backend-only user stories:** None — all 7 user stories (`US-01` through `US-07`) in `spec.md` §4 touch a human-facing UI.

## Screen inventory

| ID | Screen | Purpose | Entry | Exit |
|---|---|---|---|---|
| SCR-01 | Inbound ASNs Directory | Browse, search, and filter tenant-scoped `ASN` documents and discrepancy summaries with idle/visibility-gated auto-refresh, and launch ASN, receiving, discrepancy, or label actions | Workspace Shell (`Inbound`), return from `SCR-02`, `SCR-03`, `SCR-04`, `SCR-05`, `SCR-06` | `SCR-02`, `SCR-03`, `SCR-04`, `SCR-05`, `SCR-06`, Workspace Shell |
| SCR-02 | ASN Create / Edit Form | Create or edit a `Draft` `ASN` for an active `supplier`/`both` `Partner` with integer `Base UoM` or `SKU Packaging` lines, delete `Draft`, release `Draft -> Expected`, or cancel `Expected -> Cancelled` | `WMS Operator / Dispatcher` action in `SCR-01` | `SCR-01` |
| SCR-03 | Dock Receiving Terminal | Start receiving (`Expected -> In Receiving`), scan `SKU`/`SKU Packaging`/`Bin` via 3-way input, validate `Batch`/expiry, post `good` to `Receiving` and `defect`/`quarantine` to `Quarantine`, and finish receiving | `Receiver` Start/Continue Receiving in `SCR-01`, or reopened from `SCR-05` | `SCR-01`, `SCR-04` |
| SCR-04 | On-Demand Barcode Label Preview & Print | Preview and generate client-side vector Code128/QR PDF labels (thermal `58x40 mm`, `100x50 mm`, custom mm bounds, or A4 up to 50 labels) without losing caller form state | `SCR-01`, `SCR-03`, `SCR-07` | Returns to caller (`SCR-01`, `SCR-03`, `SCR-07`) |
| SCR-05 | Discrepancy Review & Closure View | Inspect `Discrepancy` `ASN` variances, reopen `Discrepancy -> In Receiving` (append-only), or approve and close `Discrepancy -> Closed` with a mandatory `Reason Code` | `Warehouse Manager / Supervisor` Review Discrepancy in `SCR-01` | `SCR-01`, `SCR-03` |
| SCR-06 | Quarantine Stock & Disposition View | Browse `defect`/`quarantine` `Stock Quant` balances in `Quarantine` Zone `Bin` locations and execute `Quarantine Disposition` (`Release to Good`, `Write-off / Scrap`, `Return to Supplier`) with `Reason Code` | Workspace Shell (`Quarantine`) or `SCR-01` link | `SCR-01`, `SCR-07`, Workspace Shell |
| SCR-07 | Putaway Task Queue | Browse, search, and filter open and `In Progress` `Putaway Task` items with idle/visibility-gated auto-refresh, claim atomically, launch supervisor reclaim, or resume active task | Workspace Shell (`Putaway Queue`), return from `SCR-08`, `SCR-09`, or `Active Task/Cart Banner` | `SCR-08`, `SCR-09`, `SCR-04`, Workspace Shell |
| SCR-08 | Putaway Task Execution View | Scan source `Bin` into `cart_user_<id>`, scan suggested `Storage` `Bin` (handling `Soft Freeze` redirection and `Needs Target Bin`), override target `Bin` with `Reason Code`, or abort back to source zone | `Picker / Storekeeper` Claim / Resume in `SCR-07` or `Active Task/Cart Banner` | `SCR-07` |
| SCR-09 | Stalled Putaway Task Reclaim Dialog | Confirm supervisor reclaim of an `In Progress` `Putaway Task` with a mandatory `Reason Code`, returning `cart_user_<id>` stock to source zone and re-queuing the task | `Warehouse Manager / Supervisor` Reclaim action in `SCR-07` | `SCR-07` |

## Flows

### Flow: US-01 — Create, edit, release, and cancel inbound ASN documents

```mermaid
flowchart TD
    Dir["SCR-01 Inbound ASNs Directory"] --> Choose{"WMS Operator / Dispatcher chooses ASN action"}

    Choose -->|Create Draft ASN| FormNew["SCR-02 ASN Create / Edit Form (empty)"]
    Choose -->|Edit Draft ASN| FormEdit["SCR-02 ASN Create / Edit Form (pre-filled)"]
    Choose -->|Delete Draft, Release to Expected, or Cancel Expected| LifeCheck{"Active role still WMS Operator / Dispatcher?"}

    FormNew --> SubmitSave["Submit Draft ASN (Partner + SKU lines)"]
    FormEdit --> SubmitSave

    SubmitSave --> RoleSave{"Active role still WMS Operator / Dispatcher?"}
    RoleSave -->|No| AuthErr["SCR-02 Plain-language authorization denial"]
    RoleSave -->|Yes| StatusDraft{"ASN still in Draft?"}
    StatusDraft -->|No| LockErr["SCR-02 Lifecycle block: only Draft ASNs can be edited"]
    StatusDraft -->|Yes| ValidDraft{"Active supplier/both Partner, >=1 unique active SKU line, positive integer Base UoM / valid Packaging?"}
    ValidDraft -->|No| FormErr["SCR-02 Inline validation error (Partner, lines, or quantity)"]
    ValidDraft -->|Yes| PersistDraft["Save Draft ASN (zero Stock Quant mutation)"] --> BackDir["SCR-01 Updated ASN list"]

    LifeCheck -->|No| AuthErrDir["SCR-01 Plain-language authorization denial"]
    LifeCheck -->|Yes| ActionType{"Requested lifecycle transition"}
    ActionType -->|Delete Draft| DeleteDraftCheck{"ASN still Draft?"}
    DeleteDraftCheck -->|No| LockErrDir["SCR-01 Lifecycle block: cannot delete non-Draft ASN"]
    DeleteDraftCheck -->|Yes| DeleteDraft["Delete Draft ASN"] --> BackDir

    ActionType -->|Release Draft to Expected| ReleaseCheck{"ASN Draft with valid lines?"}
    ReleaseCheck -->|No| ReleaseErr["SCR-01 Block release and explain missing/invalid state"]
    ReleaseCheck -->|Yes| ReleaseOk["Transition Draft -> Expected (visible for receiving)"] --> BackDir

    ActionType -->|Cancel Expected ASN| CancelCheck{"ASN still Expected (receiving not started)?"}
    CancelCheck -->|No| CancelErr["SCR-01 Lifecycle block: receiving already started or terminal"]
    CancelCheck -->|Yes| CancelOk["Transition Expected -> Cancelled (no Reason Code, visible in history)"] --> BackDir
```

A `WMS Operator / Dispatcher` starts in `SCR-01 Inbound ASNs Directory` and either opens `SCR-02 ASN Create / Edit Form` to create or edit a `Draft` `ASN`, or triggers a lifecycle action (`Delete Draft`, `Release to Expected`, or `Cancel Expected`) from `SCR-01`. When saving in `SCR-02`, the system re-verifies that the caller's active role is still `WMS Operator / Dispatcher`, confirms the `ASN` is still in `Draft`, and validates that the selected `Partner` is active and tagged `supplier` or `both`, at least one unique active `SKU` line is present, and every quantity is a positive integer `Base UoM` (or valid active `SKU Packaging` multiple)—returning inline plain-language errors on failure or persisting the `Draft` without mutating any `Stock Quant` balances. For lifecycle actions, unauthorized or stale roles are denied cleanly; deleting is allowed only while `Draft`, releasing transitions `Draft -> Expected` so dock receiving can begin, and cancelling an `Expected` `ASN` before receiving starts transitions it to terminal `Cancelled` (visible in `ASN` history, with no `Reason Code` required), blocking cancellation once receiving has started.

### Flow: US-02 — Receive ASN items using 3-way barcode scanning with Batch and quality capture

```mermaid
flowchart TD
    Dir["SCR-01 Inbound ASNs Directory"] --> OpenCheck{"Active role Receiver and ASN Expected or In Receiving?"}
    OpenCheck -->|No| AuthOrStateErr["SCR-01 Block: authorization or ASN lifecycle error"]
    OpenCheck -->|Yes| Terminal["SCR-03 Dock Receiving Terminal (Expected -> In Receiving)"]

    Terminal --> PrintShortcut["Open SCR-04 Label Print (optional, preserves form state)"] --> Terminal
    Terminal --> InputAction{"Receiver action in SCR-03"}

    InputAction -->|Barcode scan: USB wedge, camera, or Simulate Scan| FocusCheck{"USB wedge while non-scan input focused?"}
    FocusCheck -->|Yes| IgnoreStray["SCR-03 Ignore stray scan without corrupting focused field"] --> Terminal
    FocusCheck -->|No| EntityCheck{"Valid SKU, SKU Packaging, or Bin on this ASN?"}
    EntityCheck -->|No| ScanErr["SCR-03 Reject malformed, wrong-entity, or unlisted SKU scan"] --> Terminal
    EntityCheck -->|Yes| PreFill["SCR-03 Populate SKU / Packaging Base UoM / Bin"] --> Terminal

    InputAction -->|Confirm single-tuple receipt batch| RoleCheck{"Active role still Receiver and ASN still In Receiving?"}
    RoleCheck -->|No| LateOrAuthErr["SCR-03 Block late submission or unauthorized role"]
    RoleCheck -->|Yes| IdempCheck{"Duplicate confirmation attempt?"}
    IdempCheck -->|Yes| DedupOk["SCR-03 Return idempotent acknowledgment (no duplicate posting)"] --> Terminal
    IdempCheck -->|No| BatchCheck{"Batch/expiry flags valid and no expiry conflict with existing Batch?"}
    BatchCheck -->|No| BatchErr["SCR-03 Block untracked fields, missing required Batch/expiry, or date conflict"]
    BatchCheck -->|Yes| ExpiryHoldCheck{"Batch expired (warehouse TZ) or under Batch Hold?"}

    ExpiryHoldCheck -->|Yes| AutoQuarantine["SCR-03 Auto-route Quality Status to quarantine + warning"] --> TargetQuarantine
    ExpiryHoldCheck -->|No| QualityBranch{"Selected Quality Status"}

    QualityBranch -->|good| BinRecvCheck{"Eligible active unfrozen Receiving Bin selected (static/capacity valid)?"}
    BinRecvCheck -->|No| BinRecvErr["SCR-03 Block: select/unfreeze eligible Receiving Bin"]
    BinRecvCheck -->|Yes| PostGood["Post good Stock Quant to Receiving Bin + spawn 1 Putaway Task (or Needs Target Bin)"] --> Terminal

    QualityBranch -->|defect or quarantine| ReasonCheck{"Valid Reason Code provided (and note if other)?"}
    ReasonCheck -->|No| ReasonErr["SCR-03 Block: Reason Code required for defect/quarantine"]
    ReasonCheck -->|Yes| TargetQuarantine{"Explicit active unfrozen Quarantine Bin confirmed (static/capacity valid)?"}
    TargetQuarantine -->|No| BinQuarErr["SCR-03 Block: confirm/unfreeze eligible Quarantine Bin (never reuse Receiving Bin)"]
    TargetQuarantine -->|Yes| PostQuar["Post defect/quarantine Stock Quant directly to Quarantine Bin"] --> Terminal

    InputAction -->|Finish Receiving| FinishCheck{"Exact 1:1 good match across all lines with zero defect/quarantine?"}
    FinishCheck -->|Yes| CloseClean["Transition In Receiving -> Received -> Closed (no Reason Code)"] --> BackDir["SCR-01 Updated ASN list"]
    FinishCheck -->|No| VarianceReason{"Valid discrepancy Reason Code provided for shortage/surplus/defect/quarantine?"}
    VarianceReason -->|No| VarReasonErr["SCR-03 Block Finish: mandatory discrepancy Reason Code missing"]
    VarianceReason -->|Yes| MarkDiscrepancy["Transition In Receiving -> Discrepancy and lock dock scans"] --> BackDir
```

A `Receiver` opens an `Expected` or `In Receiving` `ASN` from `SCR-01` into `SCR-03 Dock Receiving Terminal` (transitioning `Expected -> In Receiving` on start) and can jump non-destructively to `SCR-04` for label printing without losing unsaved form inputs. Scans from USB keyboard-wedge, mobile camera, or 1-tap `Simulate Scan` are routed to the scan handler only when the dedicated scan input is active or no form field is focused (preventing stray scans from corrupting numeric inputs), rejecting malformed, wrong-entity, or unlisted-`SKU` scans and pre-filling `SKU`, `SKU Packaging` `Base UoM` multiples, or `Bin` fields. On confirming a single-tuple receipt batch (concurrently across Receivers), the server re-verifies `Receiver` role and `In Receiving` status, deduplicates repeated confirmation retries without collapsing distinct physical pallets, enforces strict `SKU` batch/expiry tracking and existing-`Batch` expiry consistency, and auto-routes expired lots (evaluated in the warehouse's configured IANA timezone) or `Batch Hold` lots to `quarantine` with a warning. `good` batches require an active unfrozen `Receiving` Zone `Bin` and atomically spawn one `Putaway Task` (with a `Putaway Rule`-suggested `Storage` `Bin`, or `Needs Target Bin` if full/frozen); `defect` and `quarantine` batches require a valid `Reason Code` and explicit confirmation/scan of an active unfrozen `Quarantine` Zone `Bin` (never silently reusing a `Receiving` `Bin`). Clicking `Finish Receiving` either transitions an exact 1:1 `good` delivery cleanly through `Received -> Closed` without a `Reason Code`, or—if any shortage, surplus, `defect`, or `quarantine` exists—requires a `Reason Code` and transitions the `ASN` to `Discrepancy`, locking further dock scans.

### Flow: US-03 — Print SKU and Bin barcode labels on demand

```mermaid
flowchart TD
    Caller["SCR-01 / SCR-03 / SCR-07 Caller Screen (preserves unsaved form state)"] --> RoleCheck{"Active role is Receiver, WMS Operator / Dispatcher, or Picker / Storekeeper?"}
    RoleCheck -->|No| AuthErr["Caller Screen: Plain-language role permission denial"]
    RoleCheck -->|Yes| PrintModal["SCR-04 On-Demand Barcode Label Preview & Print"]

    PrintModal --> TargetSelect["Select active SKU (optional Batch/expiry) or active Bin (single or batch <= 50)"]
    TargetSelect --> FormatSelect{"Choose label format"}

    FormatSelect -->|Thermal preset: 58x40 mm or 100x50 mm| Symbology["Encode Code128 (Bin or non-batch SKU) or structured QR (batch-bearing SKU)"]
    FormatSelect -->|A4 sheet: N copies or multi-item <= 50| Symbology
    FormatSelect -->|Custom dimensions (mm)| BoundsCheck{"Numeric width & height within scannable quiet-zone & sheet bounds?"}

    BoundsCheck -->|No| BoundsErr["SCR-04 Inline dimension error with allowed mm bounds (caller inputs preserved)"] --> PrintModal
    BoundsCheck -->|Yes| Symbology

    Symbology --> PreviewOrPdf["SCR-04 Local browser vector preview with deterministic truncation & quiet zones (uk/en)"]
    PreviewOrPdf --> Download["Download vector PDF (non-blocking, zero printer-bridge requirement)"]
    Download --> ReturnCaller["Close SCR-04 and return to caller with unsaved inputs intact"]
```

An authorized `Receiver`, `WMS Operator / Dispatcher`, or `Picker / Storekeeper` launches `SCR-04 On-Demand Barcode Label Preview & Print` as a non-blocking modal or bottom-sheet directly from `SCR-01`, `SCR-03`, or `SCR-07` without losing any unsaved receiving or task form inputs. Inside `SCR-04`, the actor selects any active `SKU` (pre-receipt or received, with optional `Batch` and expiry date) or active `Bin`—for a single label, N copies, or a multi-item batch up to 50 labels—and picks a thermal preset (`58x40 mm`, `100x50 mm`), an A4 sheet layout, or custom millimeter dimensions. Non-numeric, zero, negative, or out-of-bounds custom millimeter sizes are blocked inline with allowed bounds explained in plain language; valid selections render crisp vector labels locally in the browser using Code128 for `Bin` addresses and non-batch `SKU` items (falling back to the `SKU` code when optional barcode is unset) and structured QR payloads (`SKU + Batch + expiry`) for batch-bearing labels, with deterministic text truncation and quiet zones in `uk` and `en`, then download a vector PDF and return cleanly to the caller.

### Flow: US-04 — Review and close ASN discrepancies and execute Quarantine Disposition

```mermaid
flowchart TD
    Entry{"Warehouse Manager / Supervisor entry"} -->|Inspect Discrepancy ASN from SCR-01| DiscView["SCR-05 Discrepancy Review & Closure View"]
    Entry -->|Inspect Quarantine stock from Shell or SCR-01| QuarView["SCR-06 Quarantine Stock & Disposition View"]

    DiscView --> DiscAction{"Supervisor chooses ASN resolution"}
    DiscAction -->|Reopen to In Receiving| RoleCheckA{"Active role still Warehouse Manager / Supervisor?"}
    RoleCheckA -->|No| AuthErrA["SCR-05 Plain-language authorization denial"]
    RoleCheckA -->|Yes| ReopenOk["Unlock dock scans in append-only mode (prior batches/ledger immutable)"] --> Dock["SCR-03 Dock Receiving Terminal"]

    DiscAction -->|Approve & Close| RoleCheckB{"Active role still Warehouse Manager / Supervisor?"}
    RoleCheckB -->|No| AuthErrA
    RoleCheckB -->|Yes| ReasonClose{"Valid Reason Code provided (and note if other)?"}
    ReasonClose -->|No| ReasonErrClose["SCR-05 Block: Reason Code required to close Discrepancy"]
    ReasonClose -->|Yes| CloseOk["Transition Discrepancy -> Closed (already-spawned Putaway Tasks intact)"] --> BackDir["SCR-01 Updated ASN list"]

    QuarView --> SelectLot["Select defect/quarantine Stock Quant in active unfrozen Quarantine Bin + Reason Code"]
    SelectLot --> RoleCheckQ{"Active role still Warehouse Manager / Supervisor and valid Reason Code?"}
    RoleCheckQ -->|No| QuarErr["SCR-06 Block: authorization denial or missing Reason Code"]
    RoleCheckQ -->|Yes| DispType{"Choose Quarantine Disposition"}

    DispType -->|Release to Good| HoldExpCheck{"Batch NOT under Batch Hold and NOT expired (warehouse TZ)?"}
    HoldExpCheck -->|No| ReleaseBlock["SCR-06 Block: lift Batch Hold first, or expired lots allow only Scrap/Return"]
    HoldExpCheck -->|Yes| ReleaseOk["Convert Quality Status to good + spawn Putaway Task from Quarantine Bin"] --> TaskQueue["SCR-07 Putaway Task Queue"]

    DispType -->|Write-off / Scrap| ScrapOk["Post compensating outflow to lost_and_found"] --> QuarView
    DispType -->|Return to Supplier| ReturnOk["Post compensating outflow to external_supplier"] --> QuarView
```

A `Warehouse Manager / Supervisor` enters either `SCR-05 Discrepancy Review & Closure View` from `SCR-01` or `SCR-06 Quarantine Stock & Disposition View` from the Workspace Shell or `SCR-01`. In `SCR-05`, reopening a `Discrepancy` `ASN` returns it to `In Receiving` in append-only mode (leaving prior receipt batches and `Stock Ledger` entries immutable) so a `Receiver` can complete missed scans in `SCR-03`, whereas closing requires a mandatory `Reason Code` and transitions `Discrepancy -> Closed` without disturbing already-spawned `Putaway Task` records. In `SCR-06`, any `Quarantine Disposition` requires `Warehouse Manager / Supervisor` authority and a mandatory `Reason Code`: `Release to Good` is blocked if the `Batch` is under `Batch Hold` or expired against the warehouse's configured IANA timezone (expired lots allow only `Write-off / Scrap` to `lost_and_found` or `Return to Supplier` to `external_supplier`), and when valid atomically converts the `Quality Status` to `good` and spawns a `Putaway Task` into `SCR-07`.

### Flow: US-05 — Claim and execute Putaway Tasks with Soft-Freeze redirection and manual override

```mermaid
flowchart TD
    Queue["SCR-07 Putaway Task Queue (or Active Task/Cart Banner Resume)"] --> ClaimCheck{"Active role Picker / Storekeeper, task open, and 0 other In Progress tasks for worker?"}
    ClaimCheck -->|No| ClaimErr["SCR-07 Block: already claimed, active task limit (1), or role denied"]
    ClaimCheck -->|Yes| ClaimOk["Assign task In Progress (lazy Putaway Rule eval if Needs Target Bin)"] --> Exec["SCR-08 Putaway Task Execution View"]

    Exec --> PickupOrAbort{"Before pickup: action"}
    PickupOrAbort -->|Abort before pickup| ReleasePre["Release assignment (no cart stock move) & re-queue open"] --> Queue
    PickupOrAbort -->|Scan designated source Bin| SrcValid{"Source stock available at designated Receiving/Quarantine Bin?"}
    SrcValid -->|No| SrcErr["SCR-08 Block: source stock unavailable"]
    SrcValid -->|Yes| MoveToCart["Move staged stock from source Bin into cart_user_<id>"] --> PlaceStep

    PlaceStep{"Placement action with stock in cart_user_<id>"}
    PlaceStep -->|Scan suggested Storage Bin| FreezeCheck{"Suggested Bin still active, unfrozen, static/capacity-valid?"}
    FreezeCheck -->|Soft Freeze hit| AutoRedirect["SCR-08 Auto-redirect to next Storage Bin (or flag Needs Target Bin)"] --> PlaceStep
    FreezeCheck -->|Invalid/other violation| PlaceErr["SCR-08 Block: inactive, non-Storage, static-SKU, or capacity error"]
    FreezeCheck -->|Yes| CompletePutaway["Transfer cart_user_<id> -> Storage Bin, release expected commitment, log Stock Ledger"] --> Queue

    PlaceStep -->|Manual override target Bin| OverrideCheck{"Valid Reason Code + active unfrozen Storage Bin (static/capacity valid)?"}
    OverrideCheck -->|No| OverrideErr["SCR-08 Block: missing Reason Code or invalid override Bin"]
    OverrideCheck -->|Yes| CompleteOverride["Release old expected commitment, transfer cart_user_<id> -> override Bin"] --> Queue

    PlaceStep -->|Abort with stock in cart| SourceZoneCheck{"Original source Bin or >=1 active unfrozen Bin in same source zone?"}
    SourceZoneCheck -->|No| AbortErr["SCR-08 Block abort: zero active unfrozen Bins in source zone"]
    SourceZoneCheck -->|Yes| ReturnCart["Return cart_user_<id> stock to source zone, release commitment, re-queue open"] --> Queue
```

A `Picker / Storekeeper` opens `SCR-07 Putaway Task Queue` (or resumes via the persistent `Active Task/Cart Banner`) and claims an open `Putaway Task`. Claiming atomically verifies `Picker / Storekeeper` authority, ensures the task is unclaimed, and enforces the limit of at most one `In Progress` `Putaway Task` per worker in the warehouse—immediately moving the task to `In Progress` (and lazily re-evaluating `Putaway Rule` if the task was `Needs Target Bin`) before opening `SCR-08 Putaway Task Execution View`. Before pickup, the worker can abort cleanly to re-queue the task; scanning the designated source `Bin` (`Receiving` or `Quarantine`) moves the staged quantity into `cart_user_<id>` (blocking if source stock is unavailable). At placement, if the suggested `Storage` `Bin` receives a `Soft Freeze`, `SCR-08` automatically redirects to the next eligible `Storage` `Bin` (or flags `Needs Target Bin`); scanning a valid `Storage` `Bin`—or manually overriding to another valid `Storage` `Bin` with a mandatory `Reason Code`—atomically moves stock out of `cart_user_<id>`, releases the expected commitment, and returns to `SCR-07`, while aborting with stock in `cart_user_<id>` returns stock to the source `Bin` (or an eligible active unfrozen `Bin` in the same source zone, blocking only if zero eligible source-zone bins exist).

### Flow: US-06 — Reclaim stalled In-Progress Putaway Tasks and stranded virtual carts

```mermaid
flowchart TD
    Queue["SCR-07 Putaway Task Queue"] --> OpenDialog["Warehouse Manager / Supervisor triggers Reclaim on In Progress task -> SCR-09 Reclaim Dialog"]
    OpenDialog --> SubmitReclaim["Submit Reclaim with Reason Code"]

    SubmitReclaim --> RoleAndReason{"Active role Warehouse Manager / Supervisor, task In Progress, and valid Reason Code?"}
    RoleAndReason -->|No| ReclaimErr["SCR-09 Block: authorization denial, task no longer In Progress, or missing Reason Code"]
    RoleAndReason -->|Yes| CartCheck{"Task stock currently held in worker cart_user_<id>?"}

    CartCheck -->|No: claimed before pickup| ReleaseEmpty["Release worker assignment & target expected commitment (no cart movement)"] --> Requeue["Re-queue Putaway Task as open -> SCR-07"]
    CartCheck -->|Yes: stock in cart_user_<id>| SourceZoneCheck{"Original source Bin or >=1 active unfrozen Bin in same source zone?"}
    SourceZoneCheck -->|No| ZoneEmptyErr["SCR-09 Block: unfreeze or activate a source-zone Bin before reclaiming cart stock"]
    SourceZoneCheck -->|Yes| ReturnStock["Return cart_user_<id> stock to source-zone Bin, release expected commitment, log Stock Ledger"] --> Requeue
```

A `Warehouse Manager / Supervisor` selects a stalled `In Progress` `Putaway Task` in `SCR-07 Putaway Task Queue` and opens `SCR-09 Stalled Putaway Task Reclaim Dialog` to enter a mandatory `Reason Code`. Upon submission, the server re-verifies `Warehouse Manager / Supervisor` authority, confirms the task is still `In Progress`, and validates the `Reason Code`. If the worker had claimed the task without picking stock into `cart_user_<id>`, the system simply releases the assignment and any target `Storage` `Bin` expected-stock commitment and re-queues the task as open; if stock is held in `cart_user_<id>`, it checks for the original source `Bin` or another active unfrozen `Bin` in the same source zone (`Receiving` or `Quarantine`), blocking with a plain-language instruction if zero eligible source-zone bins exist, or atomically returning the cart stock, logging the compensating `Stock Ledger` entry with the supervisor's `Reason Code`, releasing expected capacity, and re-queuing the task in `SCR-07`.

### Flow: US-07 — Track live ASN progress and Putaway Task queue visibility across roles

```mermaid
flowchart TD
    Shell["Workspace Shell (uk/en, mobile & desktop)"] --> MemberCheck{"Active membership in target warehouse?"}
    MemberCheck -->|No| HideWarehouse["Hide warehouse existence completely (Not Found)"]
    MemberCheck -->|Yes| Dest{"Member opens inbound view"}

    Dest -->|Inbound ASNs & Discrepancies| AsnView["SCR-01 Inbound ASNs Directory (warehouse-scoped)"]
    Dest -->|Putaway Task Queue| TaskView["SCR-07 Putaway Task Queue (warehouse-scoped)"]

    AsnView --> FilterAction["Search & filter by status, Partner, SKU, or assignee"]
    TaskView --> FilterAction

    FilterAction --> PollGate{"Browser tab visible AND user idle <= 90s?"}
    PollGate -->|Yes| ActivePoll["Auto-refresh queue/list every 8-10s"] --> FilterAction
    PollGate -->|No| PausePoll["Pause background polling (0 requests while hidden/idle)"]

    Shell --> CartBannerCheck{"Member holds In Progress Putaway Task or non-empty cart_user_<id> under another role?"}
    CartBannerCheck -->|Yes| Banner["Show persistent Active Task/Cart Banner with Resume CTA (blocks role revocation/leave)"]
    Banner -->|Click Resume| ResumeExec["SCR-08 Putaway Task Execution View"]
    CartBannerCheck -->|No| RoleGate["Show only role-permitted actions (read-only for non-mutating roles)"]
```

Any authenticated warehouse member holding one of the 9 operational roles navigates from the Workspace Shell into `SCR-01 Inbound ASNs Directory` or `SCR-07 Putaway Task Queue` in `uk` (default) or `en` with full desktop and mobile parity; non-members probing another warehouse receive a complete hide-existence `Not Found` denial. Both views support tenant-scoped search and filtering by status, `Partner`, `SKU`, or assignee, and gate periodic auto-refresh (every 8–10 seconds) so polling pauses automatically with zero requests whenever the browser tab is hidden or the user is idle for more than 90 seconds. If a worker holds an `In Progress` `Putaway Task` or non-empty `cart_user_<id>` and switches via `Role Switcher` to another role, the Workspace Shell displays the persistent `Active Task/Cart Banner` with a `Resume` path directly back to `SCR-08`, while role revocation, member removal, and voluntary warehouse departure remain blocked until the task or cart is cleared.

## AC coverage

| AC | Shown by | Notes |
|---|---|---|
| AC-01 | Flow US-01 → `SCR-01` / `SCR-02` (`PersistDraft`, `DeleteDraft`, `ReleaseOk`, `CancelOk`) | Covers `Draft` create/edit/delete, `Draft -> Expected` release, and `Expected -> Cancelled` without `Reason Code`. |
| AC-02 | Flow US-01 → `SCR-02` / `SCR-01` (`AuthErr`, `LockErr`, `FormErr`, `LockErrDir`, `ReleaseErr`, `CancelErr`) | Covers inactive/customer `Partner`, zero/duplicate lines, invalid UoM/packaging, and non-`Draft` / post-receiving blocks. |
| AC-03 | Flow US-02 → `SCR-03` (`Terminal` → `PreFill` → `PostGood` → `CloseClean`) | Covers `Expected -> In Receiving`, 3-way scan, concurrent single-tuple `good` batch posting, 1 `Putaway Task` per batch (`Needs Target Bin` fallback), and 1:1 `Received -> Closed`. |
| AC-04 | Flow US-02 → `SCR-03` (`AutoQuarantine`, `TargetQuarantine`, `PostQuar`, `MarkDiscrepancy`) | Covers `defect`/`quarantine` + `Reason Code`, auto-expired (warehouse TZ) / `Batch Hold` routing, explicit `Quarantine` `Bin` scan, surplus `good` putaway, and `Discrepancy` lock. |
| AC-05 | Flow US-02 → `SCR-03` (`IgnoreStray`, `ScanErr`, `LateOrAuthErr`, `DedupOk`, `BatchErr`, `BinRecvErr`, `ReasonErr`, `BinQuarErr`, `VarReasonErr`) | Covers USB-wedge focus isolation, wrong-entity/unlisted `SKU` rejection, strict batch/expiry rules, missing reasons/bins, late-submit block, and idempotent retry deduplication. |
| AC-06 | Flow US-03 → `SCR-04` (`PrintModal` → `Symbology` → `PreviewOrPdf` → `Download` → `ReturnCaller`) | Covers thermal presets, custom mm, A4 up to 50 labels, Code128 (`Bin`/non-batch `SKU`) & structured QR (`SKU + Batch + expiry`), `uk`/`en` truncation, and caller form preservation. |
| AC-07 | Flow US-03 → `SCR-04` (`BoundsCheck` → `BoundsErr`) | Covers blocking non-numeric, zero, negative, or out-of-bounds custom mm dimensions without discarding caller receiving state. |
| AC-08 | Flow US-04 → `SCR-05` & `SCR-06` (`ReopenOk`, `CloseOk`, `HoldExpCheck`, `ReleaseOk`, `ScrapOk`, `ReturnOk`) | Covers append-only `Discrepancy -> In Receiving`, `Discrepancy -> Closed` with `Reason Code`, `Batch Hold`/expiry gates on `Release to Good`, `lost_and_found`, and `external_supplier`. |
| AC-09 | Flow US-05 → `SCR-07` & `SCR-08` (`ClaimOk`, `ReleasePre`, `MoveToCart`, `AutoRedirect`, `CompletePutaway`, `CompleteOverride`, `ReturnCart`) | Covers atomic claim (max 1 `In Progress` per worker), lazy `Needs Target Bin` re-evaluation, `Soft Freeze` redirection, manual override + `Reason Code`, and abort to source zone. |
| AC-10 | Flow US-05 → `SCR-07` & `SCR-08` (`ClaimErr`, `SrcErr`, `PlaceErr`, `OverrideErr`, `AbortErr`) | Covers already-claimed/max-1 claim blocks, source-stock unavailability, inactive/`Soft Freeze`/`static`/capacity placement blocks, missing override reason, and empty source-zone abort block. |
| AC-11 | Flow US-06 → `SCR-07` & `SCR-09` (`ReleaseEmpty`, `ZoneEmptyErr`, `ReturnStock`, `Requeue`) | Covers supervisor reclaim with mandatory `Reason Code` for both pre-pickup release and `cart_user_<id>` return (blocking if zero active unfrozen source-zone bins remain). |
| AC-12 | Flow US-07 → `SCR-01` & `SCR-07` (`AsnView`, `TaskView`, `FilterAction`, `PollGate`, `ActivePoll`, `PausePoll`) | Covers all 9 roles browsing/searching/filtering warehouse-scoped lists in `uk`/`en` on mobile & desktop, with 8–10s polling paused when tab hidden or idle > 90s. |
| AC-13 | Flows US-01..US-07 → Role gates (`RoleSave`, `LifeCheck`, `OpenCheck`, `RoleCheck`, `RoleCheckA/B/Q`, `ClaimCheck`, `RoleAndReason`, `MemberCheck`, `RoleGate`) | Covers cross-tenant hide-existence (`Not Found`) and strict per-role server-side mutation enforcement across all screens. |
| AC-14 | Flows US-04, US-05, US-07 (`AutoRedirect`, `HoldExpCheck`, `CloseOk`, `Banner`, `ResumeExec`); `inventory` `SCR-03` for (a) | Covers (b) `Soft Freeze` redirect, (c) `Release to Good` hold/expiry guard, (d)+(f) `Active Task/Cart Banner` & role-revocation/leave block, and (e) `Discrepancy` close preserving `Putaway Task`s. Cross-context (a) blocks manual `Receiving`/`Quarantine` bin-to-bin poaching in `inventory-ledger` `SCR-03` (backend + existing inventory UI invariant). |
