---
status: approved
feature_size: "L"
updated_at: "2027-01-01"
---

# UX flows — global-ux-shell-dashboards-labels

> User flows for every UI-touching §4 user story, produced by `ux-flows` (after `specify`, before
> `design`) and read by `design` (evidence for the target-surface + UI-architecture decisions),
> `sequences` (UI-driven flows align on SCR ids), `screens` (details every inventory row) and
> `plan-tests` (the e2e-through-UI paths). **Always markdown + mermaid `flowchart`**, whatever the
> design tool — this artifact is flow-altitude, not visual design.

## Platform decisions

- **Posture:** `responsive-both` — per `docs/design-system.md` (100% functional parity across warehouse-floor mobile phones `< 768px` and desktop workstations `>= 1024px` with zero desktop-only or hover-only traps).
- **Navigation & modality:** Persistent workspace shell (`SCR-01`) wraps all authenticated screens; create/edit (`SCR-03`), destructive confirmation (`SCR-04`), and barcode label printing (`SCR-09`) remain in-context modal dialogs so actors preserve list filters and scroll context on return.
- **Role-driven entry:** Landing on the workspace Overview routes automatically to the management view (`SCR-06`) for `System Administrator` / `Warehouse Manager / Supervisor` or the floor-role view (`SCR-07`) for the remaining seven operational roles; switching roles in `SCR-01` re-evaluates both the active view and the multi-role `Active Task/Cart Banner`.
- **Direct scan shortcut:** On `SCR-07`, `Checker`, `Packer`, and `Loader / Shipper` can jump straight into `SCR-08` via the inline instant scan input without detouring through list screens.

## Screen inventory

| ID | Screen | Purpose | Entry | Exit |
|---|---|---|---|---|
| SCR-01 | Workspace Shell & Active-Work Banner | Persistent header (warehouse name left, widened centered Command Palette, Role Switcher right), height-aligned sidebar with active-section highlight, and localized multi-role Active Task/Cart Banner | Any authenticated workspace route | Any workspace screen via sidebar, Command Palette, Role Switcher, or banner switch-and-resume control |
| SCR-02 | Workspace List & Filter Screen (Shared Pattern) | Standard operational list screen with single-row filter bar, conditional reset, ellipsis-truncated dropdowns, compact icon-only table actions, and local-timezone timestamps | Sidebar, Command Palette, or Overview KPI/funnel drill-down (`SCR-06`/`SCR-07`) | Edit modal (`SCR-03`), Confirmation modal (`SCR-04`), Label Printing (`SCR-09`), or detail/execution screen (`SCR-08`) |
| SCR-03 | Entity Create / Edit Modal (Shared Pattern) | Standard form modal with entity code in edit title, required `*` markers, unified disabled/numeric/textarea inputs, and dirty-state Save gating | List screen (`SCR-02`) | Saves and returns to `SCR-02`, or closes without saving back to `SCR-02` |
| SCR-04 | Operational Confirmation Modal | Safeguarded deactivation or permanent-deletion dialog showing entity identifier, consequences, safe alternative, Cancel autofocus on permanent delete, and immediate pre-check blocker warning | List screen (`SCR-02`) | Executes confirmed action, pivots to Deactivate instead, or cancels back to `SCR-02` |
| SCR-05 | Warehouse Settings | Settings-preserving warehouse switcher, `System Administrator`-only metadata editing, account-quota `+ Create warehouse` flow, and compact Danger Zone dialog | Sidebar Administration or Command Palette (`SCR-01`) | Stays on `SCR-05` for switched warehouse, creates Custom Warehouse, or navigates via `SCR-01` |
| SCR-06 | Management Operational Overview | `System Administrator` / `Warehouse Manager / Supervisor` home with warehouse context header, live relative status + manual refresh, clickable Inbound/Outbound stage funnels, threshold exceptions, shift activity summary, and 6 clickable KPI cards | Workspace landing, sidebar Overview, or Role Switcher (`SCR-01`) | Filtered operational lists (`SCR-02`) via stage funnels or KPI cards |
| SCR-07 | Floor-Role Operational Overview | Role-adapted home for `WMS Operator / Dispatcher`, `Receiver`, `Picker / Storekeeper`, `Checker`, `Packer`, `Loader / Shipper`, and `Inventory Auditor` (single primary CTA, instant scan + top-5 queue, or blind-redacted recount summary) | Workspace landing, sidebar Overview, or Role Switcher (`SCR-01`) | Direct order/task execution (`SCR-08`) or filtered worklists (`SCR-02`) |
| SCR-08 | Floor Execution Screen | Destination execution screen (order verify/pack/ship, task execution, or blind recount) reached from Overview instant scan/queue or multi-role banner | `SCR-07` instant scan/queue, `SCR-01` banner resume, or `SCR-02` row action | Completes operational step or returns to `SCR-07` / `SCR-02` |
| SCR-09 | Barcode Label Printing Dialog | Wide two-column label printing modal with filterable item list, deterministic pre-selection vs zero-selected state, live preview, PDF download, and direct print | Specific item row (`SCR-02`) or general print trigger (`SCR-02` / `SCR-08`) | Downloads PDF, triggers direct print, or closes back to caller (`SCR-02` / `SCR-08`) |

## Flows

### Flow: US-01 — Standardize global form, filter, modal, and local-time ergonomics

```mermaid
flowchart TD
    A["SCR-02 List & Filter Screen"] -->|Enter search or filter| B{"Any filter active?"}
    B -->|Yes| C["SCR-02 Show Reset button & filtered local-time rows"]
    B -->|No| D["SCR-02 Hide Reset button & show default rows"]
    C -->|Click compact Edit icon| E["SCR-03 Edit Modal (code in title)"]
    D -->|Click compact Edit icon| E
    E -->|Inspect or edit fields| F{"Dirty and required fields valid?"}
    F -->|No| G["SCR-03 Keep Save disabled / show inline validation"]
    F -->|Yes| H["SCR-03 Enable Save & submit"]
    H --> A
```

An Account Holder opens a workspace list (`SCR-02`) where search and dropdown filters sit on one row with truncated labels and two-line local-timezone timestamps (`UTC` in hover tooltip). The Reset control appears only while at least one filter or query is active; closed/cancelled/completed rows show `View →` or `—` instead of blank cells. Clicking the compact Edit icon opens `SCR-03` with the entity code in the title, unified disabled/numeric/textarea inputs, and the Save button disabled until values change and all required `*` fields are valid; invalid submissions stay in `SCR-03` with localized inline feedback, while valid saves return to `SCR-02`.

### Flow: US-02 — Safeguard destructive confirmations with pre-checks and clear consequences

```mermaid
flowchart TD
    A["SCR-02 List & Filter Screen"] -->|Click Deactivate or Delete icon| B["SCR-04 Confirmation Modal"]
    B --> C{"Pre-check blocker present?"}
    C -->|Yes: stock / tasks / history| D["SCR-04 Show blocker banner & disable destructive CTA"]
    D -->|Click Deactivate instead| E["SCR-04 Switch to Deactivate flow"]
    D -->|Click Cancel| A
    C -->|No blockers| F{"Permanent delete?"}
    F -->|Yes| G["SCR-04 Autofocus Cancel + red warning icon"]
    F -->|No: Deactivate| H["SCR-04 Show consequences & confirm CTA"]
    G -->|Confirm| I["SCR-02 Entity removed & list refreshed"]
    G -->|Cancel| A
    H -->|Confirm| J["SCR-02 Entity deactivated & list refreshed"]
    H -->|Cancel| A
```

From a list screen (`SCR-02`), an authorized actor clicks a compact Deactivate or Permanent Delete icon to open `SCR-04`, which displays the action and entity identifier in the title plus consequences and the safe alternative in the body. If a pre-check reports a blocker (stock balances, active tasks, or operational history), `SCR-04` immediately shows a warning banner, disables the destructive action, and offers `Deactivate instead` when applicable. With no blockers, permanent-delete dialogs place initial autofocus on `Cancel` alongside a red warning icon, while confirming executes the action and refreshes `SCR-02`.

### Flow: US-03 — Align workspace header, sidebar navigation, and active-section state

```mermaid
flowchart TD
    A["SCR-01 Workspace Shell"] -->|View header & sidebar| B["SCR-01 Aligned logo/header height, warehouse name left, centered Command Palette, Role Switcher right"]
    B -->|Navigate via sidebar or Command Palette| C["SCR-02 Destination workspace screen"]
    C --> D["SCR-01 Highlight active sidebar section (incl. nested pages)"]
```

On any workspace screen wrapped by `SCR-01`, the sidebar logo area matches the header height, the current warehouse name is anchored on the left of the header, the widened Command Palette sits centered, and the Role Switcher sits on the right. Navigating to any top-level or nested route (such as Cycle Counts or detail views) highlights the owning sidebar item with the accent style.

### Flow: US-04 — Recover unfinished work across multiple roles via a localized banner

```mermaid
flowchart TD
    A["SCR-01 Workspace Shell (Role Switcher)"] -->|Switch to another active role| B{"Unfinished work in other roles?"}
    B -->|None| C["SCR-01 No banner shown"]
    B -->|1 other role| D["SCR-01 Localized banner: Role + bin/order + Switch button"]
    B -->|2+ other roles| E["SCR-01 Localized banner listing all affected roles as switch chips/rows"]
    D -->|Click Switch to Role| F["SCR-08 Switch role & open target task/cart screen"]
    E -->|Click any role chip/row| F
```

When an Account Holder switches operational roles via `SCR-01`, the system checks for both an in-progress task and a non-empty virtual cart held in other roles. If none exist, no banner appears. If unfinished work exists in one other role, `SCR-01` renders a localized banner showing the role, human-readable bin address or order number (never raw system UUIDs), and a single switch-and-resume button; if 2+ roles have unfinished work, `SCR-01` lists all of them as direct one-click switch items that activate the chosen role and open `SCR-08`.

### Flow: US-05 — Switch warehouses within Settings and create warehouses by account quota

```mermaid
flowchart TD
    A["SCR-05 Warehouse Settings"] -->|Select another warehouse| B["SCR-05 Stay on Warehouse Settings of selected warehouse"]
    A -->|Attempt metadata edit| C{"Active role is System Administrator?"}
    C -->|Yes| D["SCR-05 Save updated name/address"]
    C -->|No| E["SCR-05 Read-only metadata (edit blocked)"]
    A -->|Click + Create warehouse| F{"Owned Custom Warehouses below quota?"}
    F -->|Yes| G["SCR-05 Create Custom Warehouse & open new workspace"]
    F -->|No| H["SCR-05 Show quota limit notice & block creation"]
```

Inside Warehouse Settings (`SCR-05`), switching to another accessible warehouse keeps the Account Holder on `SCR-05` for the newly selected warehouse instead of redirecting to Overview. Editing warehouse name and address is enabled only when the active role is `System Administrator` (read-only for all other roles). Account-level `+ Create warehouse` remains available to any Account Holder whose owned Custom Warehouse count is below their plan quota, and blocks creation with a plain-language quota notice when the limit is reached.

### Flow: US-06 — Monitor shift operations via management funnels, activity summary, and KPI links

```mermaid
flowchart TD
    A["SCR-06 Management Operational Overview"] -->|View header & live status| B["SCR-06 Warehouse context + Online (updated just now) + manual refresh"]
    B -->|Click manual refresh| A
    B -->|Inspect funnels, exceptions & shift activity| C{"Drill down into a funnel stage or KPI card?"}
    C -->|Click Inbound/Outbound funnel stage| D["SCR-02 Open stage-filtered Inbound/Outbound list"]
    C -->|Click any of 6 KPI cards| E["SCR-02 Open corresponding filtered operational list"]
```

`System Administrator` and `Warehouse Manager / Supervisor` land on `SCR-06`, which displays the warehouse context header without a duplicate role badge and a compact live status (`Online` with relative last-updated time and manual refresh icon, zero `9s` copy). Inbound and Outbound progress render as clickable stage funnels, exception rows highlight in amber/red only when above zero, the Active Tasks card summarizes shift activity (floor workers, active carts, active tasks), and all six KPI cards (including Occupied Bins filled/total and percentage) link directly into filtered `SCR-02` worklists.

### Flow: US-07 — Start floor execution directly from role-adapted Overview dashboards

```mermaid
flowchart TD
    A["SCR-07 Floor-Role Operational Overview"] --> B{"Active floor role?"}
    B -->|WMS Operator / Picker| C["SCR-07 Single Primary CTA + secondary actions (4-col metrics for Picker)"]
    C -->|Click CTA| D["SCR-02 Open operational list or queue"]
    B -->|Checker / Packer / Loader| E["SCR-07 Instant scan input + next-5 orders queue"]
    E -->|Submit scan code| F{"Valid match for current stage?"}
    F -->|Yes| G["SCR-08 Open matched order Verify / Pack / Ship screen"]
    F -->|No| H["SCR-07 Stay on Overview & show localized inline error"]
    E -->|Click queue row| G
    B -->|Inventory Auditor| I["SCR-07 Blind-redacted recount counters + Open recount queue CTA + active task"]
    I -->|Click counter or CTA| G
```

Floor roles land on `SCR-07` adapted to their role: `WMS Operator / Dispatcher` and `Picker / Storekeeper` see one primary CTA with secondary neighbors (plus a 4-column metric row for `Picker / Storekeeper`). `Checker`, `Packer`, and `Loader / Shipper` see an instant scan input and a queue of the next five eligible orders (or an empty state with completed-today counter); scanning a valid code navigates straight to `SCR-08` (verify/pack/ship), while an unknown or wrong-stage code keeps the worker on `SCR-07` with a localized inline error. `Inventory Auditor` sees clickable recount counters, a primary recount-queue CTA, and active task context without an orphan heading while server-side blind-count redaction hides expected stock quantities, SKU lists, pending discrepancy counts, and short-pick hints.

### Flow: US-08 — Print accurate barcode labels in a two-column dialog with safe zero-selection

```mermaid
flowchart TD
    A["SCR-02 / SCR-08 Caller screen"] --> B{"Opened from specific item or general list?"}
    B -->|Specific SKU / bin / row| C["SCR-09 Two-column dialog (Selected: 1, live preview active)"]
    B -->|General list trigger| D["SCR-09 Two-column dialog (Selected: 0, preview hint, buttons disabled)"]
    D -->|Check 1..50 items| C
    C -->|Uncheck all items| D
    C -->|Attempt > 50 labels| E["SCR-09 Block & show localized 50-label cap message"]
    C -->|Click Download PDF| F["SCR-09 Generate & download PDF matching preview"]
    C -->|Click Print| G["SCR-09 Trigger direct browser print"]
    F --> A
    G --> A
```

Opening `SCR-09` from a specific SKU, Bin, or table row opens the wide two-column dialog without double scrolling and pre-selects that item (`Selected: 1`), immediately showing a live label preview (bold entity code, full 1–2 line name, barcode graphic with human-readable text below, optional batch/expiry) and enabling both the high-contrast `Download PDF (selected: N)` and direct `Print` actions. Opening `SCR-09` as a general tool (or unchecking all items) enters the `Selected: 0` state with a localized preview hint and disabled download/print buttons; exceeding 50 labels per sheet is blocked with a localized error message.

## AC coverage

| AC | Shown by | Notes |
|---|---|---|
| AC-01 | Flow US-01 → `SCR-02` filter/reset/table/timestamps & `SCR-03` edit modal | Covers single-row filter bar, conditional reset, truncated selects, disabled/numeric/textarea fields, code-in-title, compact icon actions (`View →` / `—`), and two-line local timestamps (`UTC` tooltip) |
| AC-02 | Flow US-01 → `SCR-03` decision `Dirty and required fields valid?` → `No` | Keeps Save disabled when unchanged or missing required `*` fields and blocks invalid submissions |
| AC-03 | Flow US-02 → `SCR-04` `Pre-check blocker present?` & `Permanent delete?` branches | Covers identifier/consequences/safe alternative, Cancel autofocus on permanent delete (preserving compact Settings Danger Zone), and immediate pre-check blocker warning + `Deactivate instead` |
| AC-04 | Flow US-03 → `SCR-01` header/sidebar alignment & active highlight | Covers logo/header height match, warehouse name left, centered widened Command Palette, Role Switcher right, and active sidebar highlight including nested pages |
| AC-05 | Flow US-04 → `SCR-01` `Unfinished work in other roles?` → `1 other role` / `2+ other roles` → `SCR-08` | Covers localized multi-role Active Task/Cart Banner with human-readable bin/order identifiers and one-click switch-and-resume |
| AC-06 | Flow US-05 → `SCR-05` switch, `Active role is System Administrator?`, and `Owned Custom Warehouses below quota?` branches | Covers Settings-preserving warehouse switch, `System Administrator`-only metadata edit, and account-quota `+ Create warehouse` availability/blocking |
| AC-07 | Flow US-06 → `SCR-06` header, funnels, exceptions, shift activity & KPI drill-downs → `SCR-02` | Covers warehouse context header, removal of duplicate role badge and `9s` copy, `Online` relative status + manual refresh, clickable funnels, threshold exceptions, shift activity, and 6 clickable KPI cards |
| AC-08 | Flow US-07 → `SCR-07` role branches → `SCR-02` / `SCR-08` | Covers single primary CTA for Operator/Picker, 4-col Picker metrics, Checker/Packer/Loader instant scan + top-5 queue, and Auditor clickable recount counters + primary CTA |
| AC-09 | Flow US-07 → `SCR-07` `Valid match for current stage?` → `No` | Keeps Checker/Packer/Loader on `SCR-07` and displays localized inline error beneath instant scan input |
| AC-10 | Flow US-07 → `SCR-07` `Inventory Auditor` branch | Enforces server-side blind-count secrecy redaction across all Auditor cards, counters, and assigned-bin views |
| AC-11 | Flow US-08 → `SCR-09` `Specific SKU / bin / row` → `Download PDF` / `Print` | Covers wide 2-column layout without double scroll, pre-selected 1 item, full readable preview/PDF layout with human-readable barcode text, and enabled high-contrast download + direct print |
| AC-12 | Flow US-08 → `SCR-09` `Selected: 0` & `Attempt > 50 labels` branches | Covers deterministic zero-selected preview prompt + disabled buttons and 50-label sheet cap enforcement |
