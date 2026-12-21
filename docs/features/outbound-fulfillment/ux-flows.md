---
status: approved
feature_size: "L"
updated_at: "2026-12-21"
---

# UX flows — outbound-fulfillment

> User flows for every UI-touching §4 user story, produced by `ux-flows` (after `clarify`, before
> `design`) and read by `design` (evidence for the target-surface + UI-architecture decisions),
> `sequences` (UI-driven flows align on SCR ids), `screens` (details every inventory row) and
> `plan-tests` (the e2e-through-UI paths). **Always markdown + mermaid `flowchart`**, whatever the
> design tool — this artifact is flow-altitude, not visual design.

## Platform decisions

- **Posture:** `responsive-both` — per `docs/design-system.md` (100% functional parity across warehouse-floor mobile phones `< 768px` and dispatcher/manager desktop screens `>= 1024px`, without desktop-only or hover-only traps).
- **Navigation shape:** Entered via the existing Workspace Shell (`Outbound` destination for `Outbound Order` directory and `Picking / Putback Queue`). Action dialogs (`SCR-02`, `SCR-07`, `SCR-09`) return cleanly to their launching directory, queue, or terminal screen without losing active filter context or unsaved verification/packing inputs.
- **Modality:** Full-page routes for Outbound Orders Directory (`SCR-01`), Picking & Putback Task Queue (`SCR-03`), Snake-Route Picking Terminal (`SCR-04`), Checker Verification Terminal (`SCR-05`), Packer Parceling & Expedition Staging Terminal (`SCR-06`), Loader / Shipper Dispatch Terminal (`SCR-08`), and Putback Task Execution Terminal (`SCR-10`); non-blocking modal dialog on desktop / bottom-sheet drawer on mobile (`< 768px`) for Outbound Order Create / Edit Form (`SCR-02`), Shipping Parcel Label Preview & Print (`SCR-07`), and Supervisor Exception, Hold & Cancel Dialog (`SCR-09`).
- **Role-visibility boundary:** All 9 active warehouse roles can browse and filter `SCR-01` and `SCR-03`; `WMS Operator / Dispatcher` exclusively creates, edits, deletes, and allocates via `SCR-02` (pre-pick cancellation allowed for both `WMS Operator / Dispatcher` and `Warehouse Manager / Supervisor`); `Warehouse Manager / Supervisor` exclusively toggles VIP priority and operates `SCR-09` (discrepancy resolution, hold resolution, post-pick cancel, stalled pick reclaim, cart-origin putback reassignment); `Picker / Storekeeper` exclusively claims and executes `SCR-04` and `SCR-10`; `Checker` exclusively operates `SCR-05`; `Packer` exclusively operates `SCR-06` and prints labels in `SCR-07` (with `Packed` label re-printing also allowed for `Loader / Shipper`); `Loader / Shipper` exclusively operates `SCR-08`. Every mutation re-verifies the caller's active role server-side.
- **Quarantine target selection (resolves `spec.md` §8 OQ #1):** When `Warehouse Manager / Supervisor` approves `Short-Shipped` (or cancels with damaged units) in `SCR-09`, the target `Quarantine` Zone `Bin` is auto-preselected via `Putaway Rule` Tier 1 (or the sole active unfrozen `Quarantine` `Bin` when only one exists) with explicit supervisor confirmation or override when multiple eligible `Quarantine` `Bin` locations exist.
- **Backend-only user stories:** None — all 8 user stories (`US-01` through `US-08`) in `spec.md` §4 touch a human-facing UI.

## Screen inventory

| ID | Screen | Purpose | Entry | Exit |
|---|---|---|---|---|
| SCR-01 | Outbound Orders Directory | Browse, search, and filter tenant-scoped `Outbound Order` records (status, `Partner`, `SKU`, VIP priority, `Short-Shipped`/discrepancy flags, `Shipping Parcel` count) with idle/visibility-gated auto-refresh, and launch role-scoped outbound actions | Workspace Shell (`Outbound`), return from `SCR-02`, `SCR-05`, `SCR-06`, `SCR-07`, `SCR-08`, `SCR-09` | `SCR-02`, `SCR-05`, `SCR-06`, `SCR-07`, `SCR-08`, `SCR-09`, Workspace Shell |
| SCR-02 | Outbound Order Create / Edit Form | Create or edit a `New` `Outbound Order` for an active `customer`/`both` `Partner` with integer `Base UoM` or valid `SKU Packaging` lines; delete `New`, run all-or-nothing 100% `FEFO / FIFO Allocation` (`New -> Allocated`), or pre-pick cancel | `WMS Operator / Dispatcher` (or `Warehouse Manager / Supervisor` for pre-pick cancel) action in `SCR-01` | `SCR-01` |
| SCR-03 | Picking & Putback Task Queue | Browse, search, and filter open and `In Progress` single-order picking tasks (VIP-first, then oldest) and `Putback Task` records with idle/visibility-gated auto-refresh; claim atomically, resume active task, or launch supervisor reclaim/reassign | Workspace Shell (`Picking / Putback Queue`), return from `SCR-04`, `SCR-09`, `SCR-10`, or `Active Task/Cart Banner` | `SCR-04`, `SCR-09`, `SCR-10`, Workspace Shell |
| SCR-04 | Snake-Route Picking Terminal | Execute an `In Progress` picking task in advisory `Pick Sequence` snake-route order with 3-way barcode scan into `cart_user_<id>`, handle `Short-Pick` (`Soft Freeze`, blind recount trigger, alternate-`Bin` reallocation, or `Short-Shipped`/0-qty cancel), and drop off into an active `Packing` Zone `Bin` | `Picker / Storekeeper` Claim / Resume in `SCR-03` or `Active Task/Cart Banner` | `SCR-03` |
| SCR-05 | Checker Verification Terminal | Verify a `Picked` `Outbound Order` at its `Packing` Zone `Bin` via 3-way scanning (client-local progress until one atomic `Picked -> Checked` confirmation with `Batch Hold`/expiry re-check) or log discrepancy with `Reason Code` | `Checker` Verify action in `SCR-01` | `SCR-01` |
| SCR-06 | Packer Parceling & Expedition Staging Terminal | Assign verified units of a `Checked` order across `1..N` `Shipping Parcel` packages (`1/N..N/N`), open `SCR-07` for label printing, and stage parcels into an active unfrozen `Expedition` Zone `Bin` (`Checked -> Packed`) | `Packer` Pack action in `SCR-01` | `SCR-01`, `SCR-07` |
| SCR-07 | Shipping Parcel Label Preview & Print | Preview and generate client-side vector Code128/QR PDF labels for `Shipping Parcel` packages (`58x40 mm`, `100x50 mm`, custom `30..210 mm` x `20..297 mm`, or A4 sheets) without blocking packing or altering caller state; supports `Packed` re-printing | `SCR-06` (`Checked` / `Packed`) or `SCR-01` / `SCR-08` (`Packed` re-print) | Returns to caller (`SCR-01`, `SCR-06`, `SCR-08`) |
| SCR-08 | Loader / Shipper Dispatch Terminal | Scan every distinct `Shipping Parcel` label (`1/N..N/N`) staged at the `Expedition` Zone `Bin` (client-local progress) and execute atomic single-winner `Packed -> Shipped` write-off to `shipped`, re-validating `Batch Hold` and expiry | `Loader / Shipper` Load & Ship action in `SCR-01` | `SCR-01`, `SCR-07` |
| SCR-09 | Supervisor Exception, Hold & Cancel Dialog | Resolve `Checker` discrepancy holds, resolve `Soft Freeze`/`Batch Hold`/expired-lot holds, execute post-pick cancellation (`In Picking..Packed -> Cancelled`), reclaim stalled `In Picking` tasks, or reassign cart-origin `Putback Task` after physical handoff | `Warehouse Manager / Supervisor` action in `SCR-01` or `SCR-03` | `SCR-01`, `SCR-03` |
| SCR-10 | Putback Task Execution Terminal | Execute bound `cart_user_<id>`-origin or claimed staging-origin `Putback Task` records to return cancelled transit stock to `Putaway Rule`-suggested `Storage` `Bin` locations (handling `Soft Freeze` redirection, `Needs Target Bin`, manual override + `Reason Code`, or staging abort) | `Picker / Storekeeper` Claim / Resume in `SCR-03` or `Active Task/Cart Banner` | `SCR-03` |

## Flows

### Flow: US-01 — Create, edit, allocate, and pre-pick cancel Outbound Orders

```mermaid
flowchart TD
    Dir["SCR-01 Outbound Orders Directory"] --> Choose{"User chooses order action"}

    Choose -->|Create or Edit New Order| Form["SCR-02 Outbound Order Create / Edit Form"]
    Choose -->|Delete New, Allocate, or Pre-Pick Cancel| RoleDir{"Active role permitted? (Dispatcher for all; Supervisor also for pre-pick cancel)"}

    Form --> SubmitForm["Submit Outbound Order (Partner + SKU lines)"]
    SubmitForm --> RoleForm{"Active role still WMS Operator / Dispatcher?"}
    RoleForm -->|No| AuthErrForm["SCR-02 Plain-language authorization denial"]
    RoleForm -->|Yes| StillNew{"Order still in New state?"}
    StillNew -->|No| LockErrForm["SCR-02 Block: only New orders can be edited"]
    StillNew -->|Yes| ValidOrder{"Active customer/both Partner, >=1 unique active SKU, positive integer Base UoM / valid Packaging?"}
    ValidOrder -->|No| FormErr["SCR-02 Inline validation error (Partner, lines, or quantity)"]
    ValidOrder -->|Yes| PersistNew["Save New Outbound Order (zero stock mutation)"] --> Dir

    RoleDir -->|No| AuthErrDir["SCR-01 Plain-language authorization denial"]
    RoleDir -->|Yes| ActionKind{"Requested lifecycle transition"}

    ActionKind -->|Delete New| DelCheck{"Order still in New?"}
    DelCheck -->|No| LockErrDir["SCR-01 Block: cannot delete order after New"]
    DelCheck -->|Yes| DelOk["Delete New Outbound Order"] --> Dir

    ActionKind -->|Allocate 100% FEFO/FIFO| AllocCheck{"Order in New AND 100% eligible good Available Stock in active unfrozen Storage Bins?"}
    AllocCheck -->|No| ShortfallErr["SCR-01 Keep order in New + show per-SKU shortfall (excludes expired/held/frozen)"]
    AllocCheck -->|Yes| AllocOk["Reserve 100% bound to order (New -> Allocated) + spawn 1 open picking task"] --> Dir

    ActionKind -->|Pre-Pick Cancel| CancelCheck{"Order in New or Allocated?"}
    CancelCheck -->|No| CancelErr["SCR-01 Block: post-pick orders require Supervisor cancel in SCR-09"]
    CancelCheck -->|Yes| CancelOk["Release all shelf allocations (no Putback Task) -> Cancelled"] --> Dir
```

A `WMS Operator / Dispatcher` opens `SCR-01 Outbound Orders Directory` and launches `SCR-02 Outbound Order Create / Edit Form` to create or edit a `New` `Outbound Order`, or triggers `Delete New`, `Allocate`, or `Pre-Pick Cancel` directly from `SCR-01` (pre-pick cancellation is also allowed for `Warehouse Manager / Supervisor`). Saving in `SCR-02` re-verifies the `WMS Operator / Dispatcher` role, confirms the order is still in `New`, and validates an active `customer`/`both` `Partner`, at least one unique active `SKU` line, and positive integer `Base UoM` (or valid active `SKU Packaging` multiple)—returning inline plain-language errors on failure or saving the `New` order with zero stock mutations. Deleting works only while `New`; allocating runs all-or-nothing 100% `FEFO / FIFO Allocation` across active unfrozen `Storage` `Bin` locations (excluding expired lots in warehouse-local time and `Batch Hold` lots), either reserving every line bound to the order and spawning one open picking task in `SCR-03`, or keeping the order in `New` with exact per-`SKU` shortfall details; pre-pick cancelling transitions `New` or `Allocated` to `Cancelled`, releasing any shelf reservations immediately without spawning a `Putback Task`.

### Flow: US-02 — Prioritize VIP orders, resolve holds and discrepancies, reclaim stalled picks, and cancel post-pick orders

```mermaid
flowchart TD
    Entry{"Warehouse Manager / Supervisor entry"} -->|Toggle VIP on New/Allocated order in SCR-01| VipRole{"Role still Supervisor AND order in New or Allocated?"}
    VipRole -->|No| VipErr["SCR-01 Block: unauthorized or order already past Allocated"]
    VipRole -->|Yes| VipOk["Toggle VIP priority (open picking task moves ahead of standard tasks)"] --> BackOrders["SCR-01 Outbound Orders Directory"]

    Entry -->|Open Discrepancy, Hold, Post-Pick Cancel, Reclaim, or Reassign| Dialog["SCR-09 Supervisor Exception, Hold & Cancel Dialog"]
    Dialog --> SupAction{"Selected supervisor action"}

    SupAction -->|Resolve Checker Discrepancy| DiscChoice{"Choose resolution + Reason Code"}
    DiscChoice -->|Approve Short-Shipped| DiscGoodCheck{"At least 1 good unit remains?"}
    DiscGoodCheck -->|No| DiscZeroErr["SCR-09 Block: Short-Shipped requires >=1 good unit"]
    DiscGoodCheck -->|Yes| QuarBinCheck1{"Damaged units present -> active unfrozen Quarantine Bin (Tier 1 auto-preselected, overridable)?"}
    QuarBinCheck1 -->|No| QuarMissing1["SCR-09 Block: activate or unfreeze a Quarantine Bin first"]
    QuarBinCheck1 -->|Yes| DiscApply["Move defect to Quarantine, write off shortage to lost_and_found, transition -> Checked"] --> BackOrders

    DiscChoice -->|Cancel Order| QuarBinCheck2{"Damaged units present -> active unfrozen Quarantine Bin available?"}
    QuarBinCheck2 -->|No| QuarMissing2["SCR-09 Block: activate or unfreeze a Quarantine Bin first"]
    QuarBinCheck2 -->|Yes| CancelSpawn["Quarantine damaged, write off shortage, spawn Putback Task for remaining good units -> Cancelled"] --> BackOrders

    SupAction -->|Resolve Soft Freeze / Batch Hold / Expiry Hold| HoldChoice{"Choose resolution + Reason Code"}
    HoldChoice -->|Re-allocate / Resume| HoldOk["Re-allocate eligible stock or resume after unfreeze/hold lift"] --> BackOrders
    HoldChoice -->|Approve Short-Shipped| HoldGoodCheck{"At least 1 eligible good unit remains?"}
    HoldGoodCheck -->|No| HoldZeroErr["SCR-09 Block: zero eligible good units remain"]
    HoldGoodCheck -->|Yes| HoldShort["Drop frozen/held/expired units, advance order as Short-Shipped"] --> BackOrders
    HoldChoice -->|Cancel Order| HoldCancel["Route expired/held units to Quarantine + spawn Putback Task for good units -> Cancelled"] --> BackOrders

    SupAction -->|Post-Pick Cancel In Picking..Packed| ReasonCheckC{"Valid Reason Code (and note if other)?"}
    ReasonCheckC -->|No| ReasonErrC["SCR-09 Block: mandatory Reason Code required"]
    ReasonCheckC -->|Yes| PostCancelOk["Invalidate active pick, release unpicked allocations, snapshot transit stock, spawn Putback Tasks (cart-origin bound to worker) -> Cancelled"] --> BackOrders

    SupAction -->|Reclaim Stalled In Picking Task| ReasonCheckR{"Valid Reason Code (no idle timer required)?"}
    ReasonCheckR -->|No| ReasonErrR["SCR-09 Block: mandatory Reason Code required"]
    ReasonCheckR -->|Yes| CartEmpty{"cart_user_<id> empty for this order?"}
    CartEmpty -->|Yes| ReleasePick["Release claim back to open queue in SCR-03"] --> BackQueue["SCR-03 Picking & Putback Task Queue"]
    CartEmpty -->|No| RecoverChoice["Recover held cart stock cleanly without stranding balances (OQ #2 in design)"] --> BackQueue

    SupAction -->|Reassign Cart-Origin Putback Task| ReassignCheck{"Physical handoff confirmed + target Picker / Storekeeper free?"}
    ReassignCheck -->|No| ReassignErr["SCR-09 Block: confirm handoff and pick a free Picker / Storekeeper"]
    ReassignCheck -->|Yes| ReassignOk["Atomic cart_user_A -> cart_user_B transfer with balanced Stock Ledger"] --> BackQueue
```

A `Warehouse Manager / Supervisor` manages urgent priorities directly from `SCR-01` (toggling VIP on `New` or `Allocated` orders so their open picking tasks jump ahead of standard tasks in `SCR-03`) and handles every exception inside `SCR-09 Supervisor Exception, Hold & Cancel Dialog`. On a `Checker` discrepancy hold, approving `Short-Shipped` requires at least 1 `good` unit remaining, writes off verified shortages to `lost_and_found`, and moves physically damaged units to an active unfrozen `Quarantine` Zone `Bin` (auto-preselected via `Putaway Rule` Tier 1 with explicit supervisor override; blocked if zero eligible `Quarantine` `Bin` locations exist), whereas cancelling applies the same `Quarantine` check for damaged units and spawns a `Putback Task` for remaining `good` units. On a `Soft Freeze`, `Batch Hold`, or expired-lot supervisor hold (during or after picking), the supervisor may re-allocate/resume once cleared, approve `Short-Shipped` if at least 1 eligible `good` unit remains, or cancel with `Quarantine` routing for expired/held lots and `Putback Task` for unaffected `good` units. Post-pick cancellation (`In Picking..Packed -> Cancelled`) requires a mandatory `Reason Code` (with note when `other`), immediately invalidates any active pick (blocking further scans/drop-offs), releases unpicked allocations, and spawns one `Putback Task` per `(origin, SKU, optional Batch)` tuple (cart-origin tasks start `In Progress` bound to the holding worker). Stalled `In Picking` reclaim is available immediately with a `Reason Code` (no idle timer), releasing empty claims to `SCR-03` or recovering held cart stock (supervisor choice between cart recovery vs. cancel deferred to `design` per `spec.md` §8 OQ #2). Reassigning a cart-origin `Putback Task` transfers the bound cart stock atomically from `cart_user_A` to `cart_user_B` only after physical handoff is confirmed and the target worker is free.

### Flow: US-03 — Claim and execute snake-route picking with Short-Pick handling

```mermaid
flowchart TD
    Queue["SCR-03 Picking & Putback Task Queue (VIP-first, then oldest)"] --> ClaimCheck{"Active role Picker / Storekeeper, task open, and 0 other In Progress tasks?"}
    ClaimCheck -->|No| ClaimErr["SCR-03 Block: already claimed, max-1 active task limit, or role denied"]
    ClaimCheck -->|Yes| Term["SCR-04 Snake-Route Picking Terminal (order -> In Picking; advisory Pick Sequence stops)"]

    Term --> StopAction{"Picker action at stop (any remaining allocated Bin allowed)"}

    StopAction -->|Scan Bin + SKU/Packaging/QR (USB wedge, camera, or Simulate Scan)| ScanValid{"Valid barcode, allocated Bin/SKU/Batch, qty <= allocated, AND not Cancelled?"}
    ScanValid -->|Order Cancelled| CancelNotice["SCR-04 Block scan: Order Cancelled notice -> return to SCR-03"] --> Queue
    ScanValid -->|Invalid scan or over-pick| ScanErr["SCR-04 Reject malformed, wrong Bin/SKU/Batch, or over-pick without stock mutation"] --> Term
    ScanValid -->|Valid| LiveGuard{"Bin NOT Soft Freeze AND Batch NOT held/expired (warehouse TZ)?"}
    LiveGuard -->|No| LazyRealloc{"Alternate eligible Bin stock found via FEFO/FIFO?"}
    LazyRealloc -->|Yes| AddAltStop["Add alternate Bin stop automatically"] --> Term
    LazyRealloc -->|No| SupHold["Place order on Supervisor Hold -> exit to SCR-03"] --> Queue
    LiveGuard -->|Yes| MoveCart["Move picked Base UoM qty -> cart_user_<id> (bound to order)"] --> MoreStops{"More allocated stops remaining?"}

    StopAction -->|Report Short-Pick (found < allocated)| ShortPickAtom["Atomically move positive found qty -> cart_user_<id>, place Soft Freeze on source Bin, release shortfall reservation, queue <=1 blind recount task"]
    ShortPickAtom --> AltAlloc{"Alternate-Bin FEFO/FIFO found for shortfall?"}
    AltAlloc -->|Yes: full or partial| AddAltStop
    AltAlloc -->|No: uncovered shortfall| MoreStops

    MoreStops -->|Yes| Term
    MoreStops -->|No: all stops processed| PickedZero{"Total picked qty across order (incl. cart_user_<id>) >= 1?"}
    PickedZero -->|No: 0 picked + shortfall| AutoCancel["Require Reason Code -> auto-cancel order (Cancelled) -> SCR-03"] --> Queue
    PickedZero -->|Yes, with uncovered shortfall| ShortShipReason{"Mandatory Reason Code provided to continue Short-Shipped?"}
    ShortShipReason -->|No| ShortShipErr["SCR-04 Block: Reason Code required for Short-Shipped"] --> Term
    ShortShipReason -->|Yes| DropStep
    PickedZero -->|Yes: 100% picked| DropStep

    DropStep["Select or scan Packing Zone Bin (auto-preselected if only 1 active)"] --> DropCheck{"Active unfrozen Packing Zone Bin AND order not Cancelled?"}
    DropCheck -->|No| DropErr["SCR-04 Block: invalid/inactive/frozen Packing Bin or Order Cancelled"] --> Term
    DropCheck -->|Yes| DropOk["Transfer bound cart stock -> Packing Bin (In Picking -> Picked) -> SCR-03"] --> Queue
```

A `Picker / Storekeeper` claims an open picking task from `SCR-03` (ordered VIP-first, then oldest); claiming atomically enforces one active `In Progress` floor task per worker and opens `SCR-04 Snake-Route Picking Terminal` (`In Picking`). Stops display in advisory `Pick Sequence` snake-route order, allowing the worker to scan any remaining allocated `Bin` on the active order so blocked aisles never stall work. Using 3-way barcode input (`USB` keyboard-wedge, mobile camera, or 1-tap `Simulate Scan`), the worker scans the `Bin` and either a `SKU`/`SKU Packaging` barcode (for non-batch items) or a structured QR / `SKU`+expected `Batch` confirmation (for batch-tracked items), confirming incremental or integer `Base UoM` quantities into `cart_user_<id>`. Malformed, wrong-`Bin`, wrong-`SKU`, wrong-`Batch`, or over-pick scans are blocked cleanly; post-pick cancellation stops further scans immediately with an `Order Cancelled` notice; and any `Soft Freeze`, `Batch Hold`, or warehouse-local expiry triggers automatic alternate-`Bin` `FEFO / FIFO Allocation` (or supervisor hold if none exists). On `Short-Pick`, the system atomically moves any positive found quantity to `cart_user_<id>`, applies `Soft Freeze` to the source `Bin`, releases the unpicked shortfall reservation, queues at most one open blind recount task per `Bin` (for Step 8), and attempts partial-allowed alternate-`Bin` reallocation. Once all stops are processed, 0 total picked units auto-cancels the order with a `Reason Code`; uncovered shortfalls with at least 1 picked unit require a mandatory `Reason Code` to continue as `Short-Shipped`. Drop-off auto-preselects the sole active `Packing` Zone `Bin` when only one exists, validates it is active and unfrozen, moves the bound cart stock into it, and transitions `In Picking -> Picked`.

### Flow: US-04 — Verify picked Outbound Orders and flag Checker discrepancies

```mermaid
flowchart TD
    Dir["SCR-01 Outbound Orders Directory"] --> OpenCheck{"Active role Checker AND order in Picked state?"}
    OpenCheck -->|No| OpenErr["SCR-01 Block: authorization denial or order not in Picked"]
    OpenCheck -->|Yes| Verify["SCR-05 Checker Verification Terminal (at Packing Zone Bin)"]

    Verify --> ScanLoop["Scan picked items via 3-way input (SKU/Packaging/QR + Batch confirm, client-local progress)"]
    ScanLoop --> Choice{"Checker action"}

    Choice -->|Submit verification confirmation| MatchCheck{"All picked quantities match 100% locally?"}
    MatchCheck -->|No| MismatchErr["SCR-05 Block: scanned counts do not match picked quantities"] --> Verify
    MatchCheck -->|Yes| HoldExpCheck{"All picked lots NOT under Batch Hold and NOT expired (warehouse TZ)?"}
    HoldExpCheck -->|No| EscalateHold["Block Packed path: place order on Supervisor Hold -> SCR-01"] --> Dir
    HoldExpCheck -->|Yes| CheckOk["Atomic Picked -> Checked (preserve bound reservation in Packing Bin, log audit)"] --> Dir

    Choice -->|Flag physical shortage or damaged items| ReasonCheck{"Mandatory Reason Code provided (and note if other)?"}
    ReasonCheck -->|No| ReasonErr["SCR-05 Block: Reason Code required to log discrepancy"] --> Verify
    ReasonCheck -->|Yes| FlagHold["Place order on Checker Discrepancy Hold (blocks packing until Supervisor resolves in SCR-09)"] --> Dir
```

An authorized `Checker` opens a `Picked` `Outbound Order` from `SCR-01` into `SCR-05 Checker Verification Terminal` at its `Packing` Zone `Bin`. Using 3-way barcode input (accepting structured QR or `SKU`/`SKU Packaging` + expected `Batch` confirmation, supporting incremental scans or scan-plus-integer `Base UoM` entry), the `Checker` tracks verification progress locally on the screen with zero intermediate server writes until ready. When every picked unit matches 100%, one atomic confirmation re-validates `Batch Hold` and warehouse-local expiry: if any lot became held or expired, the order moves to supervisor hold instead of advancing; otherwise it transitions `Picked -> Checked` and preserves the bound transit reservation in the `Packing` `Bin`. If the `Checker` finds physical shortages or damaged items, they log the discrepancy with a mandatory `Reason Code`, placing the order on discrepancy hold (blocking packing) for `Warehouse Manager / Supervisor` resolution in `SCR-09`.

### Flow: US-05 — Pack verified orders into Shipping Parcels, print labels, and stage to Expedition

```mermaid
flowchart TD
    Dir["SCR-01 Outbound Orders Directory"] --> OpenCheck{"Active role Packer AND order in Checked state (not on hold)?"}
    OpenCheck -->|No| OpenErr["SCR-01 Block: authorization denial or order not in Checked"]
    OpenCheck -->|Yes| Pack["SCR-06 Packer Parceling & Expedition Staging Terminal"]

    Pack --> Assign["Assign all verified units across 1..N Shipping Parcels (1/N..N/N)"]
    Assign --> PrintBtn["Optional: open SCR-07 Shipping Parcel Label Preview & Print"] --> LabelFmt{"Select format: 58x40 mm, 100x50 mm, custom mm, or A4"}
    LabelFmt -->|Custom mm| BoundsCheck{"Width 30..210 mm AND height 20..297 mm?"}
    BoundsCheck -->|No| BoundsErr["SCR-07 Inline dimension bounds error (caller state preserved)"] --> PrintBtn
    BoundsCheck -->|Yes| RenderPdf["Client-side vector Code128/QR preview & PDF download (non-blocking)"] --> Pack
    LabelFmt -->|Preset or A4| RenderPdf

    Assign --> Stage["Scan or select Expedition Zone Bin (auto-preselected if only 1 active) & confirm staging"]
    Stage --> ValidPack{"N >= 1 parcels AND 100% verified units assigned?"}
    ValidPack -->|No| PackErr["SCR-06 Block: create >=1 parcel and assign all verified units"] --> Pack
    ValidPack -->|Yes| ExpCheck{"Active unfrozen Expedition Zone Bin AND no Batch Hold / expiry?"}
    ExpCheck -->|Expired or held lot| HoldEsc["Place order on Supervisor Hold -> SCR-01"] --> Dir
    ExpCheck -->|Invalid/frozen Expedition Bin| ExpErr["SCR-06 Block: select active unfrozen Expedition Zone Bin"] --> Pack
    ExpCheck -->|Valid| StageOk["Lock parcel count N, move bound stock Packing -> Expedition, transition Checked -> Packed"] --> Dir
```

An authorized `Packer` opens a `Checked` `Outbound Order` (not under discrepancy hold) from `SCR-01` into `SCR-06 Packer Parceling & Expedition Staging Terminal` and distributes all verified units across one or more numbered `Shipping Parcel` packages (`1/N..N/N`). At any point during packing (or while `Packed` for either `Packer` or `Loader / Shipper`), opening `SCR-07 Shipping Parcel Label Preview & Print` generates client-side vector Code128 or QR package labels for thermal presets (`58x40 mm`, `100x50 mm`), custom millimeter dimensions (`30..210 mm` width × `20..297 mm` height — blocking out-of-bounds sizes inline), or A4 sheets without blocking packing or losing caller state. Staging requires at least 1 parcel, 100% of verified units assigned, an active unfrozen `Expedition` Zone `Bin` (auto-preselected when only one exists), and passing `Batch Hold` / warehouse-local expiry checks (else placing the order on supervisor hold). Confirming staging locks `N`, moves the order's bound transit stock atomically from `Packing` to `Expedition`, and transitions `Checked -> Packed`.

### Flow: US-06 — Verify Shipping Parcel loading and execute final shipment write-off

```mermaid
flowchart TD
    Dir["SCR-01 Outbound Orders Directory"] --> OpenCheck{"Active role Loader / Shipper AND order in Packed state?"}
    OpenCheck -->|No| OpenErr["SCR-01 Block: authorization denial or order not in Packed"]
    OpenCheck -->|Yes| Load["SCR-08 Loader / Shipper Dispatch Terminal (N parcels at Expedition Bin)"]

    Load --> ReprintOpt["Optional: open SCR-07 to re-print existing Packed parcel labels (no content change)"] --> Load
    Load --> ScanParcel["Scan Shipping Parcel labels via 3-way input (client-local progress 1/N..N/N)"]
    ScanParcel --> ParcelOwner{"Parcel belongs to this Outbound Order?"}
    ParcelOwner -->|No| WrongParcelErr["SCR-08 Reject parcel from another order"] --> Load
    ParcelOwner -->|Yes| TrackLocal["Mark distinct parcel scanned locally"] --> Load

    Load --> ConfirmShip["Submit atomic loading confirmation"]
    ConfirmShip --> CompleteCheck{"All N distinct Shipping Parcels (1/N..N/N) scanned?"}
    CompleteCheck -->|No| IncompleteErr["SCR-08 Block: scan every distinct parcel before confirming load"] --> Load
    CompleteCheck -->|Yes| HoldExpCheck{"Packed lots NOT under Batch Hold and NOT expired (warehouse TZ)?"}
    HoldExpCheck -->|No| HoldEsc["Block shipment: place order on Supervisor Hold -> SCR-01"] --> Dir
    HoldExpCheck -->|Yes| WinnerCheck{"Order still Packed (single-winner guard)?"}
    WinnerCheck -->|No: duplicate/concurrent ship| DupErr["SCR-08 Reject duplicate write-off cleanly (no double decrement)"] --> Dir
    WinnerCheck -->|Yes| ShipOk["Release bound reservation, write off Expedition Bin -> shipped, transition Packed -> Shipped (terminal)"] --> Dir
```

An authorized `Loader / Shipper` opens a `Packed` `Outbound Order` from `SCR-01` into `SCR-08 Loader / Shipper Dispatch Terminal`, with optional non-mutating access to `SCR-07` to re-print damaged parcel labels. Using 3-way barcode input, the worker scans every distinct `Shipping Parcel` label (`1/N` through `N/N`), rejecting parcels belonging to any other order and tracking progress locally until all `N` distinct parcels are confirmed. Clicking `Confirm Loading` blocks if any parcel is missing, re-validates `Batch Hold` and warehouse-local expiry (routing recalled or expired lots to supervisor hold so they never leave the dock), and executes a single-winner atomic transition `Packed -> Shipped`, releasing the order's bound transit reservation on the `Expedition` `Bin` and writing off the exact shipped quantities to Virtual Location `shipped`. Duplicate or concurrent confirmation attempts are cleanly rejected, and `Shipped` orders are terminal (no edits or cancellations).

### Flow: US-07 — Claim and execute Putback Tasks for cancelled post-pick orders

```mermaid
flowchart TD
    Queue["SCR-03 Picking & Putback Task Queue (or Active Task/Cart Banner)"] --> TaskOrigin{"Putback Task origin"}

    TaskOrigin -->|cart_user_<id> origin| BoundAuto["Already In Progress bound to holding worker (blocks new claims)"] --> Exec["SCR-10 Putback Task Execution Terminal"]
    TaskOrigin -->|Packing or Expedition staging origin| ClaimCheck{"Active role Picker / Storekeeper, task open, and 0 other In Progress tasks?"}
    ClaimCheck -->|No| ClaimErr["SCR-03 Block: already claimed, max-1 active task limit, or role denied"]
    ClaimCheck -->|Yes| ClaimOk["Claim task In Progress (lazy Putaway Rule eval if Needs Target Bin)"] --> Exec

    Exec --> StagePickup{"Staging origin (not yet in cart)?"}
    StagePickup -->|Yes: confirm source pickup| PickupCart["Move cancelled transit stock from Packing/Expedition -> cart_user_<id>"] --> PlaceStep
    StagePickup -->|Yes: abort before/after pickup| AbortStaging["Return any cart stock to source staging Bin & re-queue open"] --> Queue
    StagePickup -->|No: cart-origin already in cart| PlaceStep

    PlaceStep{"Placement action with stock in cart_user_<id>"}
    PlaceStep -->|Attempt abort on cart-origin| AbortBlock["SCR-10 Block: cart-origin Putback Task must be completed or supervisor-reassigned in SCR-09"] --> PlaceStep
    PlaceStep -->|Place in suggested Storage Bin| SugValid{"Suggested Bin active, unfrozen, Storage, static-SKU & capacity valid?"}
    SugValid -->|Soft Freeze hit| Redirect["Auto-redirect to next Storage Bin (or flag Needs Target Bin)"] --> PlaceStep
    SugValid -->|Invalid/other violation| PlaceErr["SCR-10 Block: inactive, non-Storage, static-SKU, or capacity error"] --> PlaceStep
    SugValid -->|Yes| Complete["Clear bound reservation, return to Available Stock, release expected commitment, log Stock Ledger"] --> Queue

    PlaceStep -->|Manual override target Bin| OverrideCheck{"Valid Reason Code (note if other) + active unfrozen capacity-valid Storage Bin?"}
    OverrideCheck -->|No| OverrideErr["SCR-10 Block: missing Reason Code or invalid override Bin"] --> PlaceStep
    OverrideCheck -->|Yes| Complete
```

When a post-pick `Cancelled` order spawns `Putback Task` records—one per distinct `(origin location, SKU, optional Batch)` tuple—`cart_user_<id>`-origin tasks start immediately `In Progress` bound to the holding worker (appearing in `SCR-03` and the `Active Task/Cart Banner`, blocking new claims until cleared or supervisor-reassigned in `SCR-09`), whereas `Packing` and `Expedition` staging-origin tasks appear open in `SCR-03` for any free `Picker / Storekeeper` to claim atomically (lazily re-evaluating `Putaway Rule` if flagged `Needs Target Bin`). Inside `SCR-10 Putback Task Execution Terminal`, staging-origin tasks confirm pickup into `cart_user_<id>` first (and may be aborted back to their source staging `Bin`), while cart-origin tasks start ready for placement and cannot be aborted. Placing stock into the `Putaway Rule`-suggested `Storage` `Bin` handles `Soft Freeze` redirection automatically (falling back to `Needs Target Bin`), or accepts a manual override to another active unfrozen capacity-valid `Storage` `Bin` with a mandatory `Reason Code`. Completion atomically clears the cancelled order's bound transit reservation, returns the stock to sellable `Available Stock`, releases expected commitments, and posts zero-sum `Stock Ledger` entries.

### Flow: US-08 — Monitor live Outbound Order fulfillment and picking/putback task queues across roles

```mermaid
flowchart TD
    Shell["Workspace Shell (uk/en, mobile & desktop)"] --> MemberCheck{"Active membership in target warehouse?"}
    MemberCheck -->|No| HideWarehouse["Hide warehouse existence completely (Not Found)"]
    MemberCheck -->|Yes| Dest{"Member opens outbound view"}

    Dest -->|Outbound Orders| OrdersView["SCR-01 Outbound Orders Directory (warehouse-scoped)"]
    Dest -->|Picking & Putback Queue| QueueView["SCR-03 Picking & Putback Task Queue (warehouse-scoped)"]

    OrdersView --> FilterAction["Search & filter by status, Partner, SKU, VIP, Short-Shipped, discrepancy, or assignee"]
    QueueView --> FilterAction

    FilterAction --> PollGate{"Browser tab visible AND user idle <= 90s?"}
    PollGate -->|Yes| ActivePoll["Auto-refresh every 8-10s"] --> FilterAction
    PollGate -->|No| PausePoll["Pause background polling (0 requests while hidden/idle)"]

    Shell --> BannerCheck{"Member holds In Progress picking/Putback Task or non-empty cart_user_<id> under another role?"}
    BannerCheck -->|Yes| Banner["Show persistent Active Task/Cart Banner with Resume CTA (blocks role revoke/leave)"]
    Banner -->|Click Resume| Resume["Open active SCR-04 Picking Terminal or SCR-10 Putback Terminal"]
    BannerCheck -->|No| RoleGate["Show only role-permitted actions (read-only for non-mutating roles)"]
```

Any authenticated warehouse member holding one of the 9 operational roles accesses `SCR-01 Outbound Orders Directory` or `SCR-03 Picking & Putback Task Queue` in `uk` (default) or `en` with full desktop and mobile parity; non-members probing another warehouse receive a hide-existence `Not Found` denial. Both views provide warehouse-scoped search and filtering (status, `Partner`, `SKU`, VIP priority, `Short-Shipped`, discrepancy hold, assignee) and gate 8–10 second periodic auto-refresh so zero polling requests fire while the browser tab is hidden or the user is idle for more than 90 seconds. If a worker holding an `In Progress` picking or `Putback Task` or non-empty `cart_user_<id>` switches active roles via `Role Switcher`, the Workspace Shell displays the persistent `Active Task/Cart Banner` with a direct `Resume` path back to `SCR-04` or `SCR-10`, while role revocation, member removal, and voluntary warehouse departure remain blocked until the task and cart are cleared or supervisor-reclaimed.

## AC coverage

| AC | Shown by | Notes |
|---|---|---|
| AC-01 | Flow US-01 → `SCR-01` / `SCR-02` (`PersistNew`, `DelOk`, `AllocOk`, `CancelOk`) | Covers `New` create/edit/delete, 100% all-or-nothing `FEFO / FIFO Allocation` (`New -> Allocated` + open picking task), and pre-pick cancel with zero `Putback Task`. |
| AC-02 | Flow US-01 → `SCR-02` / `SCR-01` (`AuthErrForm`, `LockErrForm`, `FormErr`, `LockErrDir`, `ShortfallErr`, `CancelErr`) | Covers inactive/supplier `Partner`, zero/duplicate lines, invalid UoM/packaging, post-`New` edit/delete block, and allocation shortfall staying in `New`. |
| AC-03 | Flow US-02 → `SCR-01` / `SCR-09` (`VipOk`, `HoldOk`, `HoldShort`, `HoldCancel`, `PostCancelOk`, `ReleasePick`, `RecoverChoice`, `ReassignOk`) | Covers VIP toggle, `Soft Freeze`/`Batch Hold`/expiry hold resolution, post-pick cancel with bound `Putback Task` spawn, immediate stalled-pick reclaim, and cart-origin reassignment. |
| AC-04 | Flow US-03 → `SCR-03` / `SCR-04` (`ClaimCheck`, `MoveCart`, `DropStep`, `DropOk`) | Covers atomic VIP-first claim (max 1 `In Progress` task), advisory `Pick Sequence` snake-route, 3-way scan into `cart_user_<id>`, and `Packing` `Bin` drop-off (`In Picking -> Picked`). |
| AC-05 | Flow US-03 → `SCR-04` (`ShortPickAtom`, `AltAlloc`, `PickedZero`, `ShortShipReason`, `AutoCancel`) | Covers `Short-Pick` `Soft Freeze`, unpicked shortfall release, <=1 blind recount task, partial alternate-`Bin` reallocation, `Short-Shipped` + `Reason Code`, and 0-qty auto-cancel. |
| AC-06 | Flow US-03 → `SCR-04` (`CancelNotice`, `ScanErr`, `LazyRealloc`, `SupHold`, `ShortShipErr`, `DropErr`) | Covers malformed/wrong/over-pick scans, `Soft Freeze`/`Batch Hold`/expiry blocks + reallocation/hold, invalid `Packing` `Bin`, and zero-unit `Short-Shipped` refusal. |
| AC-07 | Flow US-04 → `SCR-05` (`ScanLoop`, `HoldExpCheck`, `CheckOk`) | Covers 3-way item-by-item scan (client-local progress), `Batch Hold`/expiry re-validation, and atomic `Picked -> Checked` transition. |
| AC-08 | Flow US-04 + US-02 → `SCR-05` / `SCR-09` (`FlagHold`, `DiscGoodCheck`, `QuarBinCheck1`, `QuarMissing1`, `DiscApply`, `QuarBinCheck2`, `CancelSpawn`) | Covers `Checker` discrepancy hold + `Reason Code`, supervisor `Short-Shipped` (`Quarantine` Tier 1 auto-preselect/override + `lost_and_found`), and cancel + `Putback Task`. |
| AC-09 | Flow US-05 → `SCR-06` / `SCR-07` (`Assign`, `RenderPdf`, `StageOk`) | Covers `1..N` `Shipping Parcel` assignment, client-side vector Code128/QR labels (`58x40 mm`, `100x50 mm`, custom mm, A4; `Packed` re-print), and `Expedition` staging (`Checked -> Packed`). |
| AC-10 | Flow US-05 → `SCR-06` / `SCR-07` (`OpenErr`, `BoundsErr`, `PackErr`, `ExpErr`) | Covers non-`Checked`/hold blocks, zero parcels or unassigned units, out-of-bounds custom mm dimensions, and invalid/frozen `Expedition` `Bin`. |
| AC-11 | Flow US-06 → `SCR-08` (`ScanParcel`, `CompleteCheck`, `HoldExpCheck`, `WinnerCheck`, `ShipOk`) | Covers scanning all `N` distinct parcels (`1/N..N/N`, client-local progress), `Batch Hold`/expiry re-check, and single-winner `Packed -> Shipped` write-off to `shipped`. |
| AC-12 | Flows US-03, US-06, US-07 → `SCR-03` / `SCR-08` (`WrongParcelErr`, `IncompleteErr`, `DupErr`, `ClaimErr`) | Covers incomplete/wrong-order parcel blocks, terminal `Shipped` guard, max-1 active task limit, and per-order bound transit reservation isolation. |
| AC-13 | Flow US-07 → `SCR-03` / `SCR-10` (`BoundAuto`, `ClaimOk`, `PickupCart`, `Redirect`, `Complete`, `AbortStaging`) | Covers bound cart-origin and open staging-origin `Putback Task` execution, `Soft Freeze` redirection, `Needs Target Bin` recovery, manual override + `Reason Code`, and staging abort. |
| AC-13b | Flow US-07 → `SCR-03` / `SCR-10` (`ClaimErr`, `AbortBlock`, `PlaceErr`, `OverrideErr`) | Covers invalid/frozen/static/capacity placement blocks, missing override `Reason Code`, cart-origin abort block, and max-1 active task claim block. |
| AC-14 | Flow US-08 → `SCR-01` / `SCR-03` (`OrdersView`, `QueueView`, `FilterAction`, `PollGate`, `ActivePoll`, `PausePoll`) | Covers all 9 roles browsing/searching/filtering warehouse-scoped lists in `uk`/`en` across mobile & desktop, with 8–10s polling paused when tab hidden or idle > 90s. |
| AC-15 | Flows US-01..US-08 → Role & tenant gates (`RoleDir`, `RoleForm`, `VipRole`, `ClaimCheck`, `OpenCheck`, `MemberCheck`, `RoleGate`) | Covers cross-tenant hide-existence (`Not Found`) and strict server-side per-role mutation checks across all screens. |
| AC-16 | Flows US-02, US-03, US-04, US-05, US-06, US-07, US-08 (`LazyRealloc`, `HoldExpCheck`, `Redirect`, `Banner`, `Resume`, `ShipOk`); `inventory` / `topology` / `warehouses` for (a), (b), (d) | Covers (b) lazy `Soft Freeze` redirect/re-alloc, (c) `Batch Hold`/expiry gates, (e) `Active Task/Cart Banner`, (f) bound transit & `Expedition -> shipped`. Cross-context (a) `Storage` manual move retargeting, (b) last active `Packing`/`Expedition`/`Quarantine` `Bin` guard, and (d) role-revoke/member-remove/departure block live in their owning screens/guards. |
