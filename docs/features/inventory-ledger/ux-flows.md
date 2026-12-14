---
status: approved
feature_size: "L"
updated_at: "2026-12-14"
---

# UX flows — inventory-ledger

> User flows for every UI-touching §4 user story, produced by `ux-flows` (after `clarify`, before
> `design`) and read by `design` (evidence for the target-surface + UI-architecture decisions),
> `sequences` (UI-driven flows align on SCR ids), `screens` (details every inventory row) and
> `plan-tests` (the e2e-through-UI paths). **Always markdown + mermaid `flowchart`**, whatever the
> design tool — this artifact is flow-altitude, not visual design.

## Platform decisions

- **Posture:** `responsive-both` — per `docs/design-system.md` (100% functional parity across warehouse-floor mobile phones `< 768px` and desktop screens `>= 1024px`, without desktop-only or hover-only traps).
- **Navigation shape:** Entered via the existing Workspace Shell (`Inventory` destination for all 9 active warehouse roles, plus `Putaway Rules` and `Stock Ledger` destinations/tabs). Mutation forms and previews (`SCR-03`, `SCR-04`, `SCR-06`, `SCR-07`, `SCR-08`) return cleanly to their parent directory (`SCR-01` or `SCR-05`) without losing active filter context.
- **Modality:** Full-page routes for Inventory Stock & Reconciliation (`SCR-01`), Stock Ledger History (`SCR-02`), and Putaway Rules Directory (`SCR-05`); focused modal dialogs on desktop / bottom-sheet drawers on mobile (`< 768px`) for Manual Bin-to-Bin Move (`SCR-03`), Lost & Found Adjustment (`SCR-04`), Putaway Rule Create / Edit (`SCR-06`), and FEFO / FIFO Lot-Order Preview (`SCR-08`); explicit confirmation dialog (`SCR-07`) for Putaway Rule soft deactivation, reactivation, or hard deletion.
- **Role-visibility boundary:** All 9 active warehouse roles can browse and search `SCR-01` and `SCR-02`; `System Administrator` exclusively accesses `SCR-06` and `SCR-07` rule mutations; `Warehouse Manager / Supervisor` exclusively accesses `SCR-04` adjustments; `Picker / Storekeeper` exclusively accesses `SCR-03` manual bin-to-bin moves; `WMS Operator / Dispatcher` (or any authorized evaluator role inspecting stock) can launch the read-only `SCR-08` FEFO / FIFO preview (with server-side role re-verification on every mutation).
- **Backend-only user stories (out of Step 5 UI scope):** `US-05` (`AC-09` capacity-aware putaway suggestion engine, expected-stock commitment/redirect/release hooks, and `AC-13` service-level virtual-location posting primitives for `external_supplier -> Bin`, `Bin <-> cart_user_<id>`, and `cart_user_<id> -> shipped`) is implemented strictly as backend service boundaries in Step 5 for consumption by Step 6 (`inbound`) and Step 7 (`outbound`) UIs. Resulting `expected` commitments (including any `unplaced` exception after a `Soft Freeze`) and `Virtual Location` ledger movements remain inspectable in `SCR-01` and `SCR-02`.

## Screen inventory

| ID | Screen | Purpose | Entry | Exit |
|---|---|---|---|---|
| SCR-01 | Inventory Stock & Reconciliation View | Browse, filter, and search live `Stock Quant` balances (`on-hand`, `allocated`, `available`, `expected`, `Quality Status`, and `unplaced` freeze exceptions), view zero-sum reconciliation totals, and launch role-gated inventory actions | Workspace Shell navigation (`Inventory`), return from `SCR-02`–`SCR-04`, `SCR-08` | `SCR-02`, `SCR-03`, `SCR-04`, `SCR-05`, `SCR-08`, Workspace Shell |
| SCR-02 | Stock Ledger History View | Browse and filter immutable double-entry `Stock Ledger` entries (bounded cursor pagination `<= 100` rows/page) across physical `Bin` and `Virtual Location` endpoints (`cart_user_<id>`, `external_supplier`, `shipped`, `lost_and_found`) | Workspace Shell or `SCR-01` Ledger link | `SCR-01`, Workspace Shell |
| SCR-03 | Manual Bin-to-Bin Move Form | Transfer physical stock in integer `Base UoM` (or valid `SKU Packaging` multiple) between active unfrozen physical `Bin` locations, moving `Available Stock` first and unheld `allocated` stock with reservation relocation | `Picker / Storekeeper` Move action in `SCR-01` | `SCR-01` |
| SCR-04 | Lost & Found Adjustment Form | Post positive or negative compensating stock adjustments for a `SKU` (and `Batch` if tracked) in an active unfrozen physical `Bin` against `lost_and_found` with a mandatory `Reason Code` | `Warehouse Manager / Supervisor` Adjust action in `SCR-01` | `SCR-01` |
| SCR-05 | Putaway Rules Directory | Browse, filter, and inspect active/inactive `Putaway Rule` entries (static-bin primary-SKU bindings and dynamic rules, priority rank, reference lock status) and launch rule management actions | Workspace Shell (`Putaway Rules`) or `SCR-01` | `SCR-06`, `SCR-07`, `SCR-01`, Workspace Shell |
| SCR-06 | Putaway Rule Create / Edit Form | Create or edit a static-bin primary-SKU binding or a dynamic `Storage` rule (`SKU` / `SKU Category` scope, `Storage` Zone, `Tier Level` `1..99`, priority rank, mixing flags) | `System Administrator` Create or Edit action in `SCR-05` | `SCR-05` |
| SCR-07 | Putaway Rule Lifecycle Confirmation Dialog | Confirm soft deactivation, reactivation, or hard deletion of an unreferenced `Putaway Rule`, or display reference-lock block when already referenced | `System Administrator` Deactivate, Reactivate, or Delete action in `SCR-05` | `SCR-05` |
| SCR-08 | FEFO / FIFO Lot-Order Preview Drawer | Read-only preview of deterministic `FEFO / FIFO Allocation` slices, excluded expired/held/frozen lots (evaluated in warehouse-local date), and shortfall for a selected `SKU` and quantity (no Step 5 execute/release controls) | `SCR-01` Preview Allocation action | `SCR-01` |

## Flows

### Flow: US-01 — Configure Putaway Rules and static-bin primary-SKU bindings

```mermaid
flowchart TD
    Dir["SCR-05 Putaway Rules Directory"] --> Action{"System Administrator chooses rule action"}

    Action -->|Create static or dynamic rule| FormCreate["SCR-06 Putaway Rule Create / Edit Form (empty)"]
    Action -->|Edit existing rule| FormEdit["SCR-06 Putaway Rule Create / Edit Form (pre-filled)"]
    Action -->|Deactivate, Reactivate, or Delete| Confirm["SCR-07 Putaway Rule Lifecycle Confirmation Dialog"]

    FormCreate --> SubmitSave["Submit Putaway Rule"]
    FormEdit --> SubmitSave

    SubmitSave --> RoleCheckSave{"Active role still System Administrator?"}
    RoleCheckSave -->|No| AuthErrSave["SCR-06 Plain-language role permission denial"]
    RoleCheckSave -->|Yes| TypeCheck{"Rule mode: static-bin binding or dynamic rule?"}

    TypeCheck -->|Static-bin binding| StaticValid{"Bin is active and static, SKU active, and no other active primary SKU on that Bin?"}
    StaticValid -->|No| StaticErr["SCR-06 Validation block (inactive/dynamic bin or duplicate primary SKU)"]
    StaticValid -->|Yes| PersistRule["Save Putaway Rule in active warehouse"]

    TypeCheck -->|Dynamic rule| DynamicValid{"Active SKU or Category scope, >=1 Storage constraint, valid Storage Zone, priority > 0, Tier 1..99?"}
    DynamicValid -->|No| DynamicErr["SCR-06 Inline validation error explaining failed rule"]
    DynamicValid -->|Yes| PersistRule

    PersistRule --> BackDir["SCR-05 Updated rule list + confirmation"]

    Confirm --> RoleCheckLife{"Active role still System Administrator?"}
    RoleCheckLife -->|No| AuthErrLife["SCR-07 Plain-language role permission denial"]
    RoleCheckLife -->|Yes| LifeAction{"Requested lifecycle action"}

    LifeAction -->|Soft deactivate or reactivate| UpdateStatus["Toggle rule active status immediately"] --> BackDir
    LifeAction -->|Hard delete| RefCheck{"Referenced by any expected commitment or ledger/putaway record?"}
    RefCheck -->|Yes| RefErr["SCR-07 Blocked: rule referenced; suggest soft deactivation instead"]
    RefCheck -->|No| DeleteRule["Permanently delete Putaway Rule"] --> BackDir
```

An authorized `System Administrator` starts in `SCR-05 Putaway Rules Directory` and chooses to create a new rule, edit an existing rule in `SCR-06`, or change a rule's lifecycle state in `SCR-07`. On submit in `SCR-06`, the server re-verifies `System Administrator` authority (returning a plain-language denial if stale or unauthorized) and validates mode-specific invariants: a static-bin binding requires an active `static` `Bin`, an active `SKU`, and no existing active primary-SKU binding on that same `Bin`; a dynamic rule requires an active `SKU` or `SKU Category` scope, at least one placement criterion (`Storage` Zone, `Tier Level` `1..99` with `min <= max`, or mixing flags), a positive priority rank, and no non-`Storage` target Zone. Invalid inputs block the save and explain the failed rule without mutating existing rules; valid rules persist immediately and return to `SCR-05`. In `SCR-07`, soft deactivation or reactivation updates status immediately, whereas hard deletion checks whether any `expected` commitment or recorded putaway / `Stock Ledger` entry references the rule—deleting unused rules or blocking deletion on referenced rules and suggesting soft deactivation instead.

### Flow: US-02 — Post Reason-Coded inventory adjustments via `lost_and_found`

```mermaid
flowchart TD
    Stock["SCR-01 Inventory Stock & Reconciliation View"] -->|Supervisor selects Adjust| Form["SCR-04 Lost & Found Adjustment Form"]
    Form --> Submit["Submit Bin, SKU, optional Batch, Quality Status, integer delta, and Reason Code"]

    Submit --> RoleCheck{"Active role still Warehouse Manager / Supervisor?"}
    RoleCheck -->|No| AuthErr["SCR-04 Plain-language role permission denial"]
    RoleCheck -->|Yes| LocCheck{"Target is an active, unfrozen physical Bin (not Virtual Location)?"}
    LocCheck -->|No| LocErr["SCR-04 Blocked: inactive, Soft Freeze, or virtual location"]
    LocCheck -->|Yes| InputCheck{"Active SKU, valid Reason Code (+ text if other), and existing active Batch if tracked?"}
    InputCheck -->|No| InputErr["SCR-04 Inline validation error explaining missing/invalid field"]
    InputCheck -->|Yes| DirCheck{"Adjustment direction"}

    DirCheck -->|Positive delta| QualCheck{"Quality Status is good, OR Bin is in Quarantine Zone?"}
    QualCheck -->|No| QualErr["SCR-04 Blocked: defect/quarantine inflows require Quarantine Zone Bin"]
    QualCheck -->|Yes| CommitAdj["Atomically update Bin Stock Quant + append zero-sum lost_and_found Stock Ledger pair"]

    DirCheck -->|Negative delta| AllocCheck{"New on-hand >= current allocated and >= 0?"}
    AllocCheck -->|No| AllocErr["SCR-04 Blocked: cannot write off allocated stock below reservation"]
    AllocCheck -->|Yes| CommitAdj

    CommitAdj --> Done["SCR-01 Updated Stock Quant balance + reconciliation confirmation"]
```

An authorized `Warehouse Manager / Supervisor` opens `SCR-04 Lost & Found Adjustment Form` from `SCR-01` and enters the target physical `Bin`, `SKU` (and existing active `Batch` when batch-tracked), `Quality Status` (`good`, `defect`, or `quarantine`), non-zero integer `Base UoM` adjustment, and a `Reason Code` (with a required non-empty explanation when `other` is chosen). On submit, the server re-verifies `Warehouse Manager / Supervisor` authority, ensures the target is an active, unfrozen physical `Bin` (never a `Virtual Location` or `Soft Freeze` `Bin`), validates the `SKU`, `Batch`, and `Reason Code`, and enforces direction invariants: positive `defect` or `quarantine` adjustments must target a `Quarantine` Zone `Bin`, and negative adjustments cannot reduce `on-hand` below current `allocated` stock. Valid requests atomically update the `Bin`'s `Stock Quant` (initializing its earliest-receipt timestamp if `on-hand` was zero), append a zero-sum double-entry `Stock Ledger` pair against the `lost_and_found` boundary endpoint, and return to `SCR-01`.

### Flow: US-03 — Execute manual bin-to-bin stock moves

```mermaid
flowchart TD
    Stock["SCR-01 Inventory Stock & Reconciliation View"] -->|Picker selects Move| Form["SCR-03 Manual Bin-to-Bin Move Form"]
    Form --> Submit["Submit source Bin, SKU, Batch, Quality Status, Base UoM or Packaging qty, and destination Bin"]

    Submit --> RoleCheck{"Active role still Picker / Storekeeper?"}
    RoleCheck -->|No| AuthErr["SCR-03 Plain-language role permission denial"]
    RoleCheck -->|Yes| LocCheck{"Distinct active unfrozen physical Bins, destination not Receiving/Packing/Expedition, valid qty/Packaging/Batch, and qty <= source on-hand?"}
    LocCheck -->|No| LocErr["SCR-03 Blocked: invalid location, self-move, virtual/frozen bin, or insufficient on-hand"]
    LocCheck -->|Yes| SplitCheck{"Consuming Available first: any allocated portion moved?"}

    SplitCheck -->|Yes: allocated > 0| AllocZone{"Destination Zone is Storage AND Batch is not on Batch Hold?"}
    AllocZone -->|No| AllocErr["SCR-03 Blocked: allocated stock moves require Storage Zone and unheld Batch"]
    AllocZone -->|Yes| StaticCapCheck

    SplitCheck -->|No: unallocated only| QualHoldCheck{"Stock is Batch Hold or defect/quarantine?"}
    QualHoldCheck -->|Yes| QuarZone{"Destination Zone is Quarantine?"}
    QuarZone -->|No| QuarErr["SCR-03 Blocked: held/defect/quarantine stock must move to Quarantine Zone"]
    QuarZone -->|Yes| StaticCapCheck
    QualHoldCheck -->|No: good unheld| StaticCapCheck{"Destination is dynamic OR has matching active static-bin rule, AND weight (on-hand + expected + moved) and unit dimensions fit?"}

    StaticCapCheck -->|No| CapErr["SCR-03 Blocked: static-bin mismatch, missing SKU weight, or capacity overflow"]
    StaticCapCheck -->|Yes| CommitMove["Atomically move Stock Quant (preserving FIFO lineage), append Stock Ledger entry, and notify reservation relocation if allocated > 0"]

    CommitMove --> Done["SCR-01 Updated source & destination balances confirmation"]
```

An authorized `Picker / Storekeeper` opens `SCR-03 Manual Bin-to-Bin Move Form` from `SCR-01` (optionally pre-filled from a `Stock Quant` row or barcode scan) and specifies the source `Bin`, `SKU`, optional `Batch`, `Quality Status`, quantity in integer `Base UoM` (or an active matching `SKU Packaging` multiple), and destination `Bin`. On submit, the server re-verifies `Picker / Storekeeper` authority, ensures both locations are distinct active, unfrozen physical `Bin`s (rejecting `Virtual Location`s, `Soft Freeze` `Bin`s, self-moves, and `Receiving`/`Packing`/`Expedition` destinations), and checks quantity and `Batch` validity against source `on-hand`. Consuming `Available Stock` first, any remaining `allocated` portion requires a `Storage` destination and an unheld `Batch`, while unallocated `Batch Hold`, `defect`, or `quarantine` stock requires a `Quarantine` destination. Finally, the engine verifies static-bin primary-SKU rules (while allowing manual multi-SKU/Batch consolidation on `dynamic` `Bin`s) and `Base UoM` weight/dimension capacity (including existing `on-hand + expected`), atomically updates both `Stock Quant` records with FIFO lineage preservation, appends a zero-sum `Stock Ledger` entry, triggers reservation relocation if `allocated` stock moved, and returns to `SCR-01`.

### Flow: US-04 — Preview FEFO / FIFO Allocation order (read-only in Step 5)

```mermaid
flowchart TD
    Stock["SCR-01 Inventory Stock & Reconciliation View"] -->|Open allocation preview| Drawer["SCR-08 FEFO / FIFO Lot-Order Preview Drawer"]
    Drawer --> Submit["Select active SKU, positive integer Base UoM qty, and mode (all-or-nothing or partial)"]

    Submit --> InputCheck{"Active SKU and positive integer quantity?"}
    InputCheck -->|No| InputErr["SCR-08 Inline validation error (inactive SKU or invalid qty)"]
    InputCheck -->|Yes| Evaluate["Evaluate eligible good Available Stock in Storage Bins (excluding expired in warehouse-local time, Batch Hold, Soft Freeze, defect/quarantine)"]

    Evaluate --> CoverCheck{"Eligible stock >= requested qty?"}
    CoverCheck -->|Yes| ShowFull["SCR-08 Display ordered (Bin, SKU, Batch, Quality Status, qty) slices and full coverage"]
    CoverCheck -->|No| ModeCheck{"Selected preview mode"}

    ModeCheck -->|All-or-nothing| ShowBlock["SCR-08 Display would-block shortfall + excluded-lot reasons (expired/held/frozen)"]
    ModeCheck -->|Partial| ShowPartial["SCR-08 Display partial slices (or 0 allocated) + exact shortfall + excluded reasons"]

    ShowFull -->|Close| Back["SCR-01 Return to stock view (zero mutations)"]
    ShowBlock -->|Close| Back
    ShowPartial -->|Close| Back
```

An authorized user (such as `WMS Operator / Dispatcher` or an evaluator) opens `SCR-08 FEFO / FIFO Lot-Order Preview Drawer` from `SCR-01` to inspect how Step 5's allocation engine orders stock without mutating balances (actual execute and release operations in `AC-07` / `AC-08` remain backend service primitives for Step 7 Outbound, with no Step 5 execute/release UI buttons). Selecting an active `SKU`, a positive integer `Base UoM` quantity, and a mode (`all-or-nothing` or `partial`) runs a read-only simulation across active, unfrozen `Storage` `Bin`s using the warehouse's local calendar date—excluding expired `Batch` lots, `Batch Hold` lots, `Soft Freeze` `Bin`s, and `defect`/`quarantine` stock—and breaks equal-date ties by ascending `Pick Sequence` then canonical `Bin` address. Invalid inputs show an inline validation error; full coverage displays the ordered `(Bin, SKU, Batch, Quality Status, quantity)` slices; and shortfalls show either the all-or-nothing block with exact shortfall or the partial slices (including `0` allocated when zero eligible units exist) alongside excluded-lot reasons before closing back to `SCR-01`.

### Flow: US-06 — Inspect live Stock Quant balances and immutable Stock Ledger history

```mermaid
flowchart TD
    Entry["Workspace Shell or direct link to Inventory / Ledger"] --> MemberCheck{"Account Holder has active membership in target warehouse?"}
    MemberCheck -->|No| Hide404["Not Found (hide warehouse existence, zero disclosure)"]
    MemberCheck -->|Yes| ViewChoice{"Selected destination"}

    ViewChoice -->|Inventory Stock| StockLoad["SCR-01 Load active-warehouse Stock Quant balances and zero-sum reconciliation summary"]
    StockLoad --> StockFilter["Apply search/filters (SKU, Batch, Zone, Bin, Quality Status) with <= 100 rows/page cursor"]
    StockFilter --> StockHasRows{"Matching Stock Quant rows?"}
    StockHasRows -->|Yes| StockShow["SCR-01 Render localized Stock Quant rows, unplaced freeze flags, and zero-sum totals"]
    StockHasRows -->|No| StockEmpty["SCR-01 Empty state with filter-reset action"]

    StockShow --> NextAction{"User action on SCR-01"}
    StockEmpty --> NextAction
    NextAction -->|Open Stock Ledger| LedgerLoad
    NextAction -->|Picker Move| MoveForm["SCR-03 Manual Bin-to-Bin Move Form"]
    NextAction -->|Supervisor Adjust| AdjForm["SCR-04 Lost & Found Adjustment Form"]
    NextAction -->|Admin Putaway Rules| RulesDir["SCR-05 Putaway Rules Directory"]
    NextAction -->|FEFO/FIFO Preview| PreviewDrawer["SCR-08 FEFO / FIFO Lot-Order Preview Drawer"]

    ViewChoice -->|Stock Ledger| LedgerLoad["SCR-02 Load immutable Stock Ledger entries with <= 100 rows/page cursor"]
    LedgerLoad --> LedgerFilter["Filter by Bin / Virtual Location (cart_user, external_supplier, shipped, lost_and_found), SKU, Batch, or Reason Code"]
    LedgerFilter --> LedgerHasRows{"Matching ledger entries?"}
    LedgerHasRows -->|Yes| LedgerShow["SCR-02 Render localized double-entry ledger rows + boundary net offsets"]
    LedgerHasRows -->|No| LedgerEmpty["SCR-02 Empty state with filter-reset action"]
    LedgerShow -->|Back to Stock| StockLoad
    LedgerEmpty -->|Back to Stock| StockLoad
```

Any authenticated member holding one of the 9 operational roles navigates to `SCR-01 Inventory Stock & Reconciliation View` or `SCR-02 Stock Ledger History View`. If the caller lacks active membership in the target warehouse, the system hides the warehouse's existence (`Not Found`) with zero data disclosure. On `SCR-01`, the member browses, searches, and filters warehouse-scoped `Stock Quant` balances (`on-hand`, `allocated`, `available`, `expected`, `Quality Status`, and any `unplaced` expected-stock exception flags) using bounded cursor pagination (`<= 100` rows per page) alongside live zero-sum reconciliation totals; when filters yield no rows, an empty state offers a filter reset. From `SCR-01`, the user can switch to `SCR-02 Stock Ledger History View` (to inspect immutable double-entry movements including `Virtual Location` endpoints `cart_user_<id>`, `external_supplier`, `shipped`, and `lost_and_found` with bounded cursor pagination) or launch role-gated actions (`SCR-03`, `SCR-04`, `SCR-05`, `SCR-08`).

## AC coverage

| AC | Shown by | Notes |
|---|---|---|
| AC-01 | Flow US-01 → Create/Edit/Lifecycle branches (`SCR-05`, `SCR-06`, `SCR-07`) | Covers static-bin bindings, dynamic rules, soft deactivate/reactivate, and unused rule deletion |
| AC-02 | Flow US-01 → Validation & reference-lock block branches (`SCR-06`, `SCR-07`) | Covers invalid static/dynamic rule inputs and referenced-rule delete block |
| AC-03 | Flow US-02 → Positive/negative adjustment commit (`SCR-04` → `SCR-01`) | Covers `lost_and_found` double-entry adjustment, Reason Codes, and `Quarantine` inflows |
| AC-04 | Flow US-02 → Invariant block branches (`SCR-04`) | Covers frozen/inactive/virtual block, non-Quarantine `defect`/`quarantine` block, and `allocated` write-off protection |
| AC-05 | Flow US-03 → Atomic move commit (`SCR-03` → `SCR-01`) | Covers `Available` first then unheld `allocated` move, FIFO lineage preservation, and ledger entry |
| AC-06 | Flow US-03 → Invariant & capacity block branches (`SCR-03`) | Covers virtual/frozen/self-move, Zone rules, `Batch Hold`, static-bin rule, and metric weight/dimension limits |
| AC-07 | Flow US-04 → Read-only FEFO/FIFO preview (`SCR-08`) | Preview shows warehouse-local FEFO/FIFO ordering and partial-mode shortfall; live execute/release mutations are backend-only until Step 7 |
| AC-08 | Flow US-04 → Validation & all-or-nothing shortfall preview (`SCR-08`) | Preview surfaces invalid inputs and shortfall; live error paths verified via backend tests until Step 7 |
| AC-09 | N/A (backend-only service) | Putaway suggestion cascade, expected commitments, and `Soft Freeze` redirects are backend Step 5 primitives (`US-05`); resulting `expected` balances & `unplaced` flags show in `SCR-01` |
| AC-10 | Flow US-06 → Stock Quant & Stock Ledger inspection (`SCR-01`, `SCR-02`) | Covers warehouse-scoped filtering, localized labels, zero-sum reconciliation, and `Virtual Location` ledger visibility |
| AC-11 | Flows US-01, US-02, US-03, US-06 → Membership & role-check branches | Covers hide-existence `Not Found` on non-member access and server-side role re-verification denials |
| AC-12 | Flow US-03 → Reservation relocation on `allocated > 0` (`SCR-03`) | `AC-12(a)/(b)` topology/catalog locks and `Soft Freeze` redirect hooks are backend cross-context boundaries |
| AC-13 | N/A (backend-only service) | Virtual-location posting primitives (`external_supplier`, `cart_user_<id>`, `shipped`) are backend Step 5 primitives (`US-05`); resulting movements show in `SCR-02` |
