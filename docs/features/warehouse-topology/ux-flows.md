---
status: approved
feature_size: "M"
updated_at: "2026-12-09"
---

# UX flows — warehouse-topology

> User flows for every UI-touching §4 user story, produced by `ux-flows` (after `clarify`, before
> `design`) and read by `design` (evidence for the target-surface + UI-architecture decisions),
> `sequences` (UI-driven flows align on SCR ids), `screens` (details every inventory row) and
> `plan-tests` (the e2e-through-UI paths). **Always markdown + mermaid `flowchart`**, whatever the
> design tool — this artifact is flow-altitude, not visual design.

## Platform decisions

- **Posture:** responsive-both — per `docs/design-system.md` (100% functional parity across mobile phones `< 768px` and desktop screens `>= 1024px`, without desktop-only or hover-only traps).
- **Navigation shape:** Entered via the existing Workspace Shell (`Topology` destination for all 9 active warehouse roles); all topology mutations and detail inspections launch from the unified Topology Directory (`SCR-01`) or Bin Detail View (`SCR-03`) and return cleanly without losing active filter context.
- **Modality:** Full-page route for the Topology Directory (`SCR-01`); focused dialog/sheet forms for Zone create/edit (`SCR-02`), single Bin create/edit (`SCR-04`), Bulk Bin Generator (`SCR-05`), and Soft Freeze/Unblock (`SCR-07`); slide-over drawer or full-page detail route for Bin Detail & Freeze History (`SCR-03`); explicit confirmation dialog (`SCR-06`) for Zone deletion and Bin lifecycle transitions (deactivate, reactivate, hard-delete).
- **Role-visibility boundary:** All 9 active warehouse roles can browse/search `SCR-01` and inspect read-only Bin details + freeze history in `SCR-03`; Zone/Bin configuration controls (`SCR-02`, `SCR-04`, `SCR-05`, `SCR-06`) are visible only to `System Administrator`, and Soft Freeze/Unblock controls (`SCR-07`) are visible only to `Warehouse Manager / Supervisor`, with server-side role re-verification on every mutation.
- **Backend-only user stories:** None — all 6 §4 user stories (`US-01`–`US-06`) are human-facing UI flows.

## Screen inventory

| ID | Screen | Purpose | Entry | Exit |
|---|---|---|---|---|
| SCR-01 | Topology Directory Screen | Browse, filter, and search Zones and Bins (canonical barcode address, Pick Sequence, storage mode, capacity limits, active/inactive status, Soft Freeze status + current Reason Code), inspect active-Bin quota status, and launch role-gated topology actions | Workspace Shell navigation, direct warehouse topology link, return from `SCR-02`–`SCR-07` | `SCR-02`, `SCR-03`, `SCR-04`, `SCR-05`, `SCR-06`, `SCR-07`, Workspace Shell |
| SCR-02 | Zone Create / Edit Form | Create a typed Zone (`Receiving`, `Storage`, `Quarantine`, `Packing`, `Expedition`) or edit an existing Zone (code, type, and display name while empty; display name only once populated) | `System Administrator` create-Zone or edit-Zone action in `SCR-01` | `SCR-01` |
| SCR-03 | Bin Detail & Freeze History View | Inspect a Bin's full metadata (canonical address, derived Tier Level, storage mode, Pick Sequence, metric capacity limits, active/inactive and Soft Freeze status) and read-only append-only Soft Freeze history sorted newest-first | Selecting any Bin in `SCR-01`, direct Bin link, return from `SCR-04`, `SCR-06`, `SCR-07` | `SCR-01`, `SCR-04`, `SCR-06`, `SCR-07` |
| SCR-04 | Bin Create / Edit Form | Create a 5-level Bin with automatic canonical barcode normalization and optional Pick Sequence / metric capacity limits, or edit mutable attributes of an active unfrozen Bin | `System Administrator` create-Bin action in `SCR-01` or edit-Bin action in `SCR-01` / `SCR-03` | `SCR-01`, `SCR-03` |
| SCR-05 | Bulk Bin Generator Screen / Sheet | Define inclusive Aisle, Rack, Tier, and Slot ranges (1–100 Bins), shared storage mode, and optional metric limits to atomically generate snake-route Pick Sequence Bins | `System Administrator` bulk-generate action in `SCR-01` | `SCR-01` |
| SCR-06 | Bin Lifecycle & Zone Delete Confirmation Dialog | Explicitly confirm empty-Zone deletion, unused-Bin hard-deletion, active-Bin soft deactivation, or inactive-Bin reactivation; surface domain-invariant blocks and readiness warnings | `System Administrator` delete-Zone action in `SCR-01`, or deactivate / reactivate / hard-delete Bin action in `SCR-01` / `SCR-03` | `SCR-01`, `SCR-03` |
| SCR-07 | Soft Freeze / Unblock Dialog | Place or lift a Soft Freeze on an active Bin with mandatory Reason Code (and required explanation for `Other`, optional note otherwise) | `Warehouse Manager / Supervisor` freeze or unblock action in `SCR-01` / `SCR-03` | `SCR-01`, `SCR-03` |

## Flows

### Flow: US-01 — Create and manage typed Zones

```mermaid
flowchart TD
    Dir["SCR-01 Topology Directory Screen"] --> Action{"Admin selects Zone action"}

    Action -->|Create Zone| FormCreate["SCR-02 Zone Create / Edit Form (empty)"]
    Action -->|Edit Zone| PopCheck{"Zone has any active or inactive Bins?"}
    PopCheck -->|No| FormEditAll["SCR-02 Zone Create / Edit Form (code, type, display name editable)"]
    PopCheck -->|Yes| FormEditName["SCR-02 Zone Create / Edit Form (display name editable; code and type locked)"]
    Action -->|Delete Zone| DelConfirm["SCR-06 Bin Lifecycle & Zone Delete Confirmation Dialog"]

    FormCreate --> SubmitSave["Submit Zone changes"]
    FormEditAll --> SubmitSave
    FormEditName --> SubmitSave

    SubmitSave --> RoleCheckSave{"Active role still System Administrator?"}
    RoleCheckSave -->|No| AuthErrSave["SCR-02 Plain-language role permission denial"]
    RoleCheckSave -->|Yes| ValidSave{"Code syntax 2-8 ASCII, unique, non-empty name, valid type, no locked-field change?"}
    ValidSave -->|Validation error| FieldErr["SCR-02 Inline field validation error (no Zone changed)"]
    ValidSave -->|Populated code or type changed concurrently| LockErr["SCR-02 Plain-language immutability block"]
    ValidSave -->|Valid| Saved["Normalize code to uppercase, save Zone, confirm"] --> Dir

    DelConfirm --> ConfirmChoice{"Confirm delete?"}
    ConfirmChoice -->|Cancel| Dir
    ConfirmChoice -->|Confirm| RoleCheckDel{"Active role still System Administrator?"}
    RoleCheckDel -->|No| AuthErrDel["SCR-06 Plain-language role permission denial"]
    RoleCheckDel -->|Yes| EmptyCheck{"Zero active and zero inactive Bins?"}
    EmptyCheck -->|No| BlockDel["SCR-06 Plain-language block: Zone must contain zero active and zero inactive Bins"]
    EmptyCheck -->|Yes| Deleted["Permanently remove empty Zone and confirm"] --> Dir
```

A `System Administrator` starts on the Topology Directory (`SCR-01`) and chooses to create, edit, or delete a Zone. On create, `SCR-02` opens with empty fields for zone code, operational type, and display name; on edit, `SCR-02` allows editing all three fields when the Zone is empty, or locks zone code and operational type (leaving only display name editable) once the Zone contains any active or inactive Bin. Submitting `SCR-02` re-verifies that the caller's active role is still `System Administrator` (denying stale-role tabs in plain language), validates syntax (2–8 uppercase ASCII alphanumeric characters without spaces/hyphens), per-warehouse code uniqueness, non-empty display name, valid operational type, and populated-Zone immutability—returning inline errors or an immutability block on failure without altering records—before normalizing the code to uppercase, saving, and returning to `SCR-01`. Choosing Delete opens `SCR-06` for explicit confirmation; cancelling returns to `SCR-01`, while confirming re-verifies the `System Administrator` role and atomically checks that zero active and zero inactive Bins exist in the Zone, either blocking in plain language or permanently removing the empty Zone and returning to `SCR-01`.

### Flow: US-02 — Create and edit individual Bins

```mermaid
flowchart TD
    Entry["SCR-01 Topology Directory Screen or SCR-03 Bin Detail & Freeze History View"] --> Mode{"Admin selects Bin action"}

    Mode -->|Create Bin| FormCreate["SCR-04 Bin Create / Edit Form (Zone, Aisle, Rack, Tier, Slot, storage mode, optional Pick Sequence, optional metric limits)"]
    Mode -->|Edit Bin| StatePre{"Bin active and not frozen?"}
    StatePre -->|Frozen| FrozenPre["SCR-01 / SCR-03 Plain-language block: Supervisor must lift Soft Freeze before editing"]
    StatePre -->|Inactive| InactivePre["SCR-01 / SCR-03 Plain-language block: Reactivate Bin before editing"]
    StatePre -->|Active and unfrozen| FormEdit["SCR-04 Bin Create / Edit Form (address and Tier Level locked; storage mode, Pick Sequence, metric limits editable)"]

    FormCreate --> SubmitCreate["Submit new Bin"]
    SubmitCreate --> RoleCreate{"Active role still System Administrator?"}
    RoleCreate -->|No| AuthErrCreate["SCR-04 Plain-language role permission denial"]
    RoleCreate -->|Yes| QuotaCreate{"Active-Bin quota available? (Custom <= 100, Sandbox <= 200)"}
    QuotaCreate -->|Custom cap reached| CapCustom["SCR-04 Plain-language block: Free-tier 100-active-Bin quota full"]
    QuotaCreate -->|Sandbox ceiling reached| CapSandbox["SCR-04 Plain-language block: 200-active-Bin Sandbox ceiling reached (deactivate Bins or reset Sandbox)"]
    QuotaCreate -->|Quota available| ValidCreate{"Valid syntax, unique canonical address across active+inactive, valid Pick Sequence and metric limits?"}
    ValidCreate -->|Invalid or duplicate| ErrCreate["SCR-04 Inline field validation error (no Bin created)"]
    ValidCreate -->|Valid| SavedCreate["Normalize address, derive Tier Level, auto-assign Pick Sequence if omitted in Storage Zone, save active Bin and confirm"] --> ReturnDir["SCR-01 Topology Directory Screen"]

    FormEdit --> SubmitEdit["Submit Bin attribute updates"]
    SubmitEdit --> RoleEdit{"Active role still System Administrator?"}
    RoleEdit -->|No| AuthErrEdit["SCR-04 Plain-language role permission denial"]
    RoleEdit -->|Yes| StateReCheck{"Bin still active and unfrozen?"}
    StateReCheck -->|Frozen concurrently| FrozenPost["SCR-04 Plain-language block: Supervisor must lift Soft Freeze first"]
    StateReCheck -->|Deactivated concurrently| InactivePost["SCR-04 Plain-language block: Reactivate Bin before editing"]
    StateReCheck -->|Active and unfrozen| ValidEdit{"Valid storage mode, Pick Sequence >= 1 or blank, metric limits > 0 (<= 2 decimals) or blank?"}
    ValidEdit -->|Validation error| ErrEdit["SCR-04 Inline field validation error (no Bin changed)"]
    ValidEdit -->|Valid| SavedEdit["Persist mutable attributes (canonical address and Tier Level unchanged) and confirm"] --> ReturnOrigin["SCR-01 or SCR-03 Origin view"]
```

A `System Administrator` initiates single-Bin creation from `SCR-01` or editing from `SCR-01` / `SCR-03`. For creation, `SCR-04` collects the target Zone, 5-level address segments (`Aisle`, `Rack`, `Tier`, `Slot`), storage mode (`static` or `dynamic`), optional `Pick Sequence`, and optional positive metric limits (`kg`, `cm`). On submit, the system re-verifies the `System Administrator` role, checks the warehouse's atomic active-Bin limit (blocking at 100 active Bins on a Free `Custom Warehouse`, or at 200 active Bins in the `Sandbox Warehouse` with guidance to deactivate Bins or reset the Sandbox), and validates segment syntax, per-warehouse canonical address uniqueness across all active and inactive Bins, `Pick Sequence` (`>= 1` or blank), and metric limits (`> 0`, up to 2 decimals, or blank). Valid submissions normalize the canonical barcode address (`<ZONE>-<AISLE>-<RACK>-<TIER>-<SLOT>`), derive immutable `Tier Level` (`1..99`), auto-assign `(warehouse max Pick Sequence, or 0) + 10` when `Pick Sequence` is omitted in a `Storage` Zone (leaving it unset in non-Storage Zones), save the active Bin, confirm, and return to `SCR-01`. For editing, currently frozen or inactive Bins are blocked immediately (and re-checked atomically on submit in case of concurrent freeze or deactivation) with plain-language guidance; otherwise `SCR-04` locks the canonical address and `Tier Level`, validates mutable attributes on submit, saves changes, confirms, and returns to `SCR-01` or `SCR-03`.

### Flow: US-03 — Bulk-generate Bins in snake-route order

```mermaid
flowchart TD
    Dir["SCR-01 Topology Directory Screen"] --> OpenGen["Admin opens Bulk Bin Generator"]
    OpenGen --> GenForm["SCR-05 Bulk Bin Generator Screen / Sheet (Zone, Aisle/Rack/Tier/Slot ranges, shared storage mode, optional metric limits, count preview)"]

    GenForm --> Choice{"Cancel or Generate?"}
    Choice -->|Cancel| Dir
    Choice -->|Submit batch| RoleCheck{"Active role still System Administrator?"}

    RoleCheck -->|No| AuthErr["SCR-05 Plain-language role permission denial"]
    RoleCheck -->|Yes| RateCheck{"Account Holder <= 10 bulk attempts in trailing 60s?"}
    RateCheck -->|Rate limit exceeded| RateErr["SCR-05 Plain-language cooldown error with seconds to wait (zero Bins created)"]
    RateCheck -->|Within limit| RangeCheck{"Valid ranges (from <= to), 1-100 Bins, valid shared limits?"}
    RangeCheck -->|Invalid range or > 100 Bins| RangeErr["SCR-05 Inline range or limit error (zero Bins created)"]
    RangeCheck -->|Valid batch| AtomicCheck{"Atomic warehouse check: quota fits (Custom <= 100 / Sandbox <= 200) and zero active+inactive address collisions?"}
    AtomicCheck -->|Custom quota exceeded| QuotaCustomErr["SCR-05 Atomic rejection naming remaining Custom active-Bin quota (zero partial Bins)"]
    AtomicCheck -->|Sandbox ceiling exceeded| QuotaSandboxErr["SCR-05 Atomic rejection naming 200-Bin Sandbox ceiling with deactivate/reset guidance (zero partial Bins)"]
    AtomicCheck -->|Address collision| CollisionErr["SCR-05 Atomic rejection naming conflicting canonical barcode address (zero partial Bins)"]
    AtomicCheck -->|All checks pass| CommitBatch["Atomically create all Bins in snake-route order (odd Aisle Racks asc, even Aisle Racks desc, Tiers asc, Slots asc; Pick Sequence max+10 step +10) and confirm total count"] --> Dir
```

A `System Administrator` launches the Bulk Bin Generator (`SCR-05`) from the Topology Directory (`SCR-01`), selects a target Zone, defines inclusive integer ranges (`from <= to`) for Aisle, Rack, and Tier plus an inclusive integer or single-letter (`A-Z`) range for Slot (1–100 Bins), sets a shared storage mode (default `dynamic`) and optional shared metric capacity limits, and reviews the resulting batch count against remaining warehouse quota. Cancelling returns cleanly to `SCR-01`. Submitting re-verifies the `System Administrator` role (denying stale-role sessions in plain language) and checks the Account Holder's durable trailing 60-second bulk-generation rate limit (`<= 10` attempts per minute across Custom and Sandbox Warehouses combined, blocking the 11th attempt with wait seconds and zero Bins created). Next, the system validates range bounds (`from <= to`), batch size (`1..100`), and shared metric limits, then runs an atomic warehouse-scoped check verifying both active-Bin capacity (`<= 100` on Free `Custom Warehouse`, `<= 200` on `Sandbox Warehouse`, serialized against concurrent requests) and zero canonical address collisions across all active and inactive Bins—rejecting the entire batch with zero partial Bins and a specific explanation if any check fails. When all checks pass, the batch is created atomically in snake-route order (Aisles ascending, Racks ascending on odd Aisles and descending on even Aisles, Tiers bottom-to-top, Slots ascending; Pick Sequences starting at `warehouse_max + 10` in `+10` steps), confirms the total count created, and returns to `SCR-01`.

### Flow: US-04 — Deactivate, reactivate, or delete unused Bins

```mermaid
flowchart TD
    Entry["SCR-01 Topology Directory Screen or SCR-03 Bin Detail & Freeze History View"] --> Action{"Admin selects Bin lifecycle action"}

    Action -->|Deactivate active Bin| ConfirmDeact["SCR-06 Bin Lifecycle & Zone Delete Confirmation Dialog (Deactivate)"]
    Action -->|Reactivate inactive Bin| ConfirmReact["SCR-06 Bin Lifecycle & Zone Delete Confirmation Dialog (Reactivate)"]
    Action -->|Hard-delete unused Bin| ConfirmDel["SCR-06 Bin Lifecycle & Zone Delete Confirmation Dialog (Hard-delete)"]

    ConfirmDeact --> ChoiceD{"Cancel or Confirm?"}
    ChoiceD -->|Cancel| ReturnCancel["SCR-01 or SCR-03 Origin view"]
    ChoiceD -->|Confirm| RoleD{"Active role still System Administrator?"}
    RoleD -->|No| AuthErrD["SCR-06 Plain-language role permission denial"]
    RoleD -->|Yes| GuardD{"Unfrozen, zero current stock, zero open tasks?"}
    GuardD -->|Currently frozen| FrozenErrD["SCR-06 Plain-language block: Supervisor must lift Soft Freeze first"]
    GuardD -->|Holds stock or open task| OccErrD["SCR-06 Plain-language block naming active stock or open-task occupancy invariant"]
    GuardD -->|Clear| DoDeact["Mark Bin inactive (frees 1 quota slot) and confirm"]
    DoDeact --> ReadyD{"Zero active unfrozen Bins left warehouse-wide for this Zone type?"}
    ReadyD -->|Yes| WarnD["SCR-01 / SCR-03 Non-blocking operational readiness warning"]
    ReadyD -->|No| ReturnCancel

    ConfirmReact --> ChoiceR{"Cancel or Confirm?"}
    ChoiceR -->|Cancel| ReturnCancel
    ChoiceR -->|Confirm| RoleR{"Active role still System Administrator?"}
    RoleR -->|No| AuthErrR["SCR-06 Plain-language role permission denial"]
    RoleR -->|Yes| QuotaR{"Active-Bin quota available? (Custom <= 100, Sandbox <= 200)"}
    QuotaR -->|Custom cap reached| CapCustomR["SCR-06 Plain-language block: Free-tier 100-active-Bin quota full"]
    QuotaR -->|Sandbox ceiling reached| CapSandboxR["SCR-06 Plain-language block: 200-active-Bin Sandbox ceiling reached (deactivate or reset Sandbox)"]
    QuotaR -->|Quota available| DoReact["Restore Bin to active status and confirm"] --> ReturnCancel

    ConfirmDel --> ChoiceH{"Cancel or Confirm?"}
    ChoiceH -->|Cancel| ReturnCancel
    ChoiceH -->|Confirm| RoleH{"Active role still System Administrator?"}
    RoleH -->|No| AuthErrH["SCR-06 Plain-language role permission denial"]
    RoleH -->|Yes| GuardH{"Unfrozen, zero current/historical movements, zero open/completed tasks, zero Soft Freeze history?"}
    GuardH -->|Currently frozen| FrozenErrH["SCR-06 Plain-language block: Supervisor must lift Soft Freeze first"]
    GuardH -->|Has historical movement, task, or Soft Freeze history| HistErrH["SCR-06 Plain-language block: softly deactivate instead to preserve audit history"]
    GuardH -->|Completely unused| DoDel["Permanently delete unused Bin and confirm"]
    DoDel --> ReadyH{"Was active and zero active unfrozen Bins left warehouse-wide for this Zone type?"}
    ReadyH -->|Yes| WarnH["SCR-01 Non-blocking operational readiness warning"]
    ReadyH -->|No| ReturnDir["SCR-01 Topology Directory Screen"]
```

A `System Administrator` triggers Deactivate (on an active Bin), Reactivate (on an inactive Bin), or Hard-delete (on an active or inactive unused Bin) from `SCR-01` or `SCR-03`, opening the explicit confirmation dialog (`SCR-06`). Cancelling any branch returns cleanly to the origin screen (`SCR-01` or `SCR-03`). Confirming always re-verifies the `System Administrator` role first (denying stale-role tabs in plain language). On Deactivate, the system blocks currently frozen Bins (instructing that a `Warehouse Manager / Supervisor` must lift the Soft Freeze first) and blocks Bins holding any stock balance or referenced by an open warehouse task (evaluated via the cross-module occupancy boundary); otherwise it marks the Bin `inactive`, frees one active-Bin quota slot, confirms the change, and shows a non-blocking readiness warning on `SCR-01` / `SCR-03` if zero active unfrozen Bins remain warehouse-wide across all Zones of that operational type. On Reactivate, the system atomically checks active-Bin capacity (`<= 100` on Free `Custom Warehouse`, `<= 200` on `Sandbox Warehouse` with deactivate/reset guidance), blocking when full and otherwise restoring the Bin to `active`. On Hard-delete, the system blocks currently frozen Bins and blocks any Bin with current or historical inventory movements, open or completed tasks, or any Soft Freeze history record (instructing the admin to softly deactivate it instead to preserve audit history); only completely unused empty Bins are permanently removed, returning to `SCR-01` (with the same non-blocking readiness warning if removing an active Bin leaves zero active unfrozen Bins warehouse-wide for that Zone type).

### Flow: US-05 — Soft-freeze and unblock Bins with audit trail

```mermaid
flowchart TD
    Entry["SCR-01 Topology Directory Screen or SCR-03 Bin Detail & Freeze History View"] --> Action{"Supervisor selects action"}

    Action -->|Inspect freeze history| Detail["SCR-03 Bin Detail & Freeze History View (newest-first append-only timeline)"]
    Action -->|Freeze active unfrozen Bin| FreezeDlg["SCR-07 Soft Freeze / Unblock Dialog (Freeze Reason Code + required explanation for Other / optional note)"]
    Action -->|Unblock active frozen Bin| UnblockDlg["SCR-07 Soft Freeze / Unblock Dialog (Unblock Reason Code + required explanation for Other / optional note)"]

    FreezeDlg --> SubmitChoice{"Cancel or Submit?"}
    UnblockDlg --> SubmitChoice
    SubmitChoice -->|Cancel| ReturnOrigin["SCR-01 or SCR-03 Origin view"]
    SubmitChoice -->|Submit| RoleCheck{"Active role still Warehouse Manager / Supervisor?"}

    RoleCheck -->|No| AuthErr["SCR-07 Plain-language role permission denial (no state or history changed)"]
    RoleCheck -->|Yes| StateCheck{"Bin active and not already in requested freeze state?"}
    StateCheck -->|Bin is inactive| InactiveErr["SCR-07 Plain-language block: only active Bins can be frozen or unblocked (no history appended)"]
    StateCheck -->|Already frozen or already unfrozen| RepeatErr["SCR-07 Plain-language block: Bin is already in requested state (no duplicate history row)"]
    StateCheck -->|Valid transition| ReasonCheck{"Valid Reason Code and non-blank explanation when Other?"}
    ReasonCheck -->|Missing or blank| ReasonErr["SCR-07 Inline validation error (no history appended)"]
    ReasonCheck -->|Valid| CommitFreeze["Update is_frozen state, append immutable freeze history record (actor, timestamp, action, Reason Code, note), confirm"]
    CommitFreeze --> ReadyCheck{"Freeze left zero active unfrozen Bins warehouse-wide for this Zone type?"}
    ReadyCheck -->|Yes| ReadyWarn["SCR-01 / SCR-03 Non-blocking operational readiness warning + updated history"]
    ReadyCheck -->|No| ReturnOrigin
```

A `Warehouse Manager / Supervisor` can inspect a Bin's append-only, newest-first Soft Freeze history directly in `SCR-03` or trigger Soft Freeze (on an active unfrozen Bin) or Unblock (on an active frozen Bin) from `SCR-01` or `SCR-03`, opening `SCR-07`. Cancelling returns to the origin screen (`SCR-01` or `SCR-03`). Submitting re-verifies that the caller's active role is still `Warehouse Manager / Supervisor` (denying any other role or stale-role tab without mutating state or history), then checks that the Bin is `active` (blocking inactive Bins) and not already in the requested freeze state (blocking concurrent duplicate freeze/unblock attempts with zero duplicate history rows). Next, it validates that a recognized freeze or unblock Reason Code is selected and that a non-blank explanation is provided whenever `Other` is chosen (optional note otherwise). On success, the system updates the Bin's Soft Freeze state, appends an immutable audit history record (actor, timestamp, action, Reason Code, explanation/note), confirms the change, and returns to `SCR-01` or `SCR-03`—displaying a non-blocking readiness warning if placing the Soft Freeze leaves zero active unfrozen Bins warehouse-wide across all Zones of that operational type.

### Flow: US-06 — Browse and search warehouse topology read-only

```mermaid
flowchart TD
    Open["User opens warehouse topology URL or Workspace Shell Topology navigation"] --> MemberCheck{"Active membership in target warehouse?"}

    MemberCheck -->|No| HideDeny["Hide-existence access denial (zero disclosure of target warehouse Zones or Bins)"]
    MemberCheck -->|Yes| Dir["SCR-01 Topology Directory Screen (role-filtered: config and Soft Freeze controls hidden for non-permitted roles)"]

    Dir --> FilterAct["Browse, search by canonical barcode address, or filter by Zone, Zone type, storage mode, active/inactive, or Soft Freeze status"]
    FilterAct --> MatchCheck{"Matching Zones and Bins found?"}
    MatchCheck -->|Zero matches| EmptyList["SCR-01 Empty or no-match state with filter reset action"] --> Dir
    MatchCheck -->|Matches found| ListView["SCR-01 Matching Zones and Bins (canonical address, Pick Sequence, metric limits, active state, Soft Freeze badge + current Reason Code)"]

    ListView --> SelectBin["Select a Bin to inspect details"]
    SelectBin --> BinMemberCheck{"Active membership still valid for Bin's warehouse?"}
    BinMemberCheck -->|No| HideDeny
    BinMemberCheck -->|Yes| Detail["SCR-03 Bin Detail & Freeze History View (full metadata + read-only newest-first append-only Soft Freeze history; mutation controls hidden for non-permitted roles)"]
    Detail --> BackDir["Return to SCR-01 preserving active search and filter context"] --> Dir
```

Any `Account Holder` navigating to a warehouse's topology via Workspace Shell navigation or a direct URL first passes a strict tenant membership check; non-members probing another `Custom Warehouse`'s Zones or Bins receive a hide-existence denial that discloses zero information about whether the target warehouse, Zone, or Bin exists. Active members across all 9 operational roles land on `SCR-01` (with Zone/Bin configuration actions hidden from non-`System Administrator` roles and Soft Freeze actions hidden from non-`Warehouse Manager / Supervisor` roles), where they can browse, search by canonical barcode address, and filter by Zone, Zone type, storage mode, active/inactive status, or Soft Freeze status on both mobile and desktop. When filters match zero records, `SCR-01` shows a clear empty/no-match state with a reset path; matching rows display canonical barcode address, Pick Sequence, metric capacity limits, active/inactive status, Soft Freeze badge, and current freeze Reason Code (when frozen). Selecting any Bin re-verifies warehouse membership (hiding existence on cross-tenant probes) and opens `SCR-03`, showing full Bin details alongside the read-only append-only Soft Freeze history sorted newest-first (timestamp, action, Reason Code, explanation/note, and actor display name), with a clean return to `SCR-01` preserving active filters.

## AC coverage

| AC | Shown by | Notes |
|---|---|---|
| AC-01 | Flow US-01 -> `FormCreate` / `FormEditAll` / `FormEditName` -> `Saved`, `DelConfirm` -> `Deleted` | Covers Zone creation with uppercase code normalization, full edit while empty, display-name-only edit once populated, and permanent deletion of empty Zones (`SCR-01`, `SCR-02`, `SCR-06`). |
| AC-01b | Flow US-01 -> `ValidSave` -> `FieldErr` | Inline validation errors on `SCR-02` for duplicate zone code, bad syntax (outside 2–8 ASCII alphanumeric or spaces/hyphens), blank display name, or unrecognized operational type without altering existing records. |
| AC-02 | Flow US-01 -> `PopCheck` -> `FormEditName`, `ValidSave` -> `LockErr`, `EmptyCheck` -> `BlockDel` | Locks code and operational type once populated (plus concurrent-change immutability block on `SCR-02`) and blocks deletion on `SCR-06` if any active or inactive Bin exists in the Zone. |
| AC-03 | Flow US-02 -> `FormCreate` -> `SavedCreate`, `FormEdit` -> `SavedEdit` | Covers 5-level Bin creation with canonical barcode normalization, derived immutable `Tier Level`, auto-assigned `Pick Sequence` in `Storage` Zones (unset in non-Storage), optional metric limits (`kg`, `cm`), and mutable attribute edits on active unfrozen Bins (`SCR-01`, `SCR-03`, `SCR-04`). |
| AC-04 | Flow US-02 -> `ValidCreate` -> `ErrCreate`, `ValidEdit` -> `ErrEdit` | Inline validation errors on `SCR-04` for duplicate canonical address across active+inactive Bins, bad segment syntax, invalid `Pick Sequence`, or non-positive / >2-decimal metric limits. |
| AC-05 | Flow US-03 -> `GenForm` -> `CommitBatch` | Atomic Bulk Bin Generator (`SCR-05`) creating 1–100 Bins with normalized addresses, shared storage mode/limits, and step-10 snake-route `Pick Sequence` assignment (odd Aisle Racks asc, even Aisle Racks desc, Tiers asc, Slots asc). |
| AC-06 | Flow US-03 -> `RangeCheck` -> `RangeErr`, `AtomicCheck` -> `QuotaCustomErr` / `CollisionErr` | Atomic zero-partial-Bin rejection on `SCR-05` for inverted ranges (`from > to`), >100 Bins, Free `Custom Warehouse` 100-active-Bin cap breach (including concurrent requests), or any active+inactive canonical address collision. |
| AC-06b | Flow US-03 -> `RateCheck` -> `RateErr` | Blocks the 11th Bulk Bin Generator attempt within the durable trailing 60-second window per `Account Holder` (Custom + Sandbox combined) on `SCR-05` with zero Bins created and wait-seconds guidance. |
| AC-07 | Flow US-04 -> `ConfirmDeact` -> `DoDeact` / `WarnD`, `ConfirmReact` -> `DoReact`, `ConfirmDel` -> `DoDel` / `WarnH` | Covers unused empty Bin hard-deletion, soft deactivation freeing 1 active-Bin quota slot, reactivation within quota, and non-blocking warehouse-wide Zone-type readiness warnings (`SCR-01`, `SCR-03`, `SCR-06`). |
| AC-08 | Flow US-02 -> `QuotaCreate` -> `CapCustom`, `StatePre` / `StateReCheck` -> `FrozenPre` / `InactivePre` / `FrozenPost` / `InactivePost`; Flow US-04 -> `QuotaR` -> `CapCustomR`, `GuardD` -> `FrozenErrD`, `GuardH` -> `FrozenErrH` | Blocks create/reactivate at 100 active Bins on Free `Custom Warehouse`, blocks edit/deactivate/delete of currently frozen Bins, and blocks editing inactive Bins until reactivated. |
| AC-09 | Flow US-02 -> `QuotaCreate` -> `CapSandbox`; Flow US-03 -> `AtomicCheck` -> `QuotaSandboxErr`; Flow US-04 -> `GuardD` -> `OccErrD`, `GuardH` -> `HistErrH`, `QuotaR` -> `CapSandboxR` | Blocks deactivation of stock- or open-task-occupied Bins (via cross-module occupancy boundary), blocks hard-deletion of historically used or previously frozen Bins (directing to soft deactivation), and enforces the independent 200-active-Bin `Sandbox Warehouse` ceiling with deactivate/reset guidance. |
| AC-10 | Flow US-05 -> `FreezeDlg` / `UnblockDlg` -> `CommitFreeze` -> `ReadyCheck` / `ReadyWarn`, `Action` -> `Detail` | Supervisor places/lifts Soft Freeze on `SCR-07` with structured freeze/unblock Reason Code (+ required `Other` explanation / optional note), appends immutable freeze history, shows warehouse-wide readiness warning when applicable, and inspects newest-first history on `SCR-03`. |
| AC-11 | Flow US-05 -> `StateCheck` -> `InactiveErr` / `RepeatErr`, `ReasonCheck` -> `ReasonErr` | Blocks Soft Freeze / Unblock on `SCR-07` without appending a history record when Bin is `inactive`, already in the requested freeze state, or missing a valid Reason Code / required `Other` explanation. |
| AC-12 | Flow US-01 -> `RoleCheckSave` / `RoleCheckDel`; Flow US-02 -> `RoleCreate` / `RoleEdit`; Flow US-03 -> `RoleCheck`; Flow US-04 -> `RoleD` / `RoleR` / `RoleH`; Flow US-05 -> `RoleCheck` | Re-verifies active warehouse role (`System Administrator` for topology config, `Warehouse Manager / Supervisor` for Soft Freeze/Unblock) on every mutation, denying unauthorized or stale-role actions in plain language with zero state change. |
| AC-13 | Flow US-06 -> `Dir` -> `FilterAct` -> `ListView` / `EmptyList` -> `Detail` | Any of the 9 active roles browses, searches, and filters Zones/Bins on desktop or mobile in `SCR-01` and inspects full Bin metadata + read-only newest-first Soft Freeze history in `SCR-03`, with unpermitted mutation controls hidden. |
| AC-14 | Flow US-06 -> `MemberCheck` -> `HideDeny`, `BinMemberCheck` -> `HideDeny` | Non-members probing another `Custom Warehouse`'s Zones or Bins receive a hide-existence denial disclosing zero cross-tenant topology data. |
