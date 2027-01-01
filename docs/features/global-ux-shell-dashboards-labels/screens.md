---
status: approved
feature_size: "L"
tool: "code"
updated_at: "2027-01-01"
---

# Screens — global-ux-shell-dashboards-labels

> The canonical **screen manifest** — every screen in every state — produced by `screens` (between
> `api` and `tasks`) and read by `tasks` (each `ui` task cites SCR ids + states), `implement`
> (builds the screen to the declared states) and `review` (the built screen must match this).
> Downstream stages reference **only this manifest** — never the raw Figma / `.pen` file.

## Source

- **Tool:** `code` (from `docs/design-system.md`)
- **File:** inline wireframes below

## Screens

### SCR-01 — Workspace Shell & Active-Work Banner

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| default | Authenticated workspace route with no unfinished work in other roles (`US-03`, `AC-04`) | `WorkspaceShell`, `RackLoopLogo`, `CommandPalette`, `SelectField`, `Button` | wireframe below |
| active-work-single | Caller holds unfinished work in 1 other role (`US-04`, `AC-05`, `GET /api/w/{warehouseId}/active-work`) | `WorkspaceShell`, `ActiveCartBanner`, `Button` | wireframe below |
| active-work-multi | Caller holds unfinished work in 2+ other roles (e.g., non-empty cart + active recount task; `US-04`, `AC-05`) | `WorkspaceShell`, `ActiveCartBanner`, `StatusBadge`, `Button` | wireframe below |
| loading | Initial shell transition or role switch pending | `WorkspaceShell`, `PageSkeleton` | wireframe below |
| error | Role switch fails (`401`/`403` from active-role action) | `WorkspaceShell`, `Toast`, `ErrorAlert` | wireframe below |
| empty | `N/A: Workspace shell always renders navigation for an authenticated member's active role.` | — | — |

```text
+----------------------------------------------------------------------------------+
| [Logo == Header H] | Warehouse: Kyiv Central   [  Search / Command (Ctrl+K)  ]  [Role v] |
+--------------------+-------------------------------------------------------------+
| > Overview         | [!] Unfinished work in another role:                        |
| > Operations       | [Picker: items in cart ->] [Auditor: STG-01-01-1-A (#01a2) ->] |
|   * Cycle Counts * +-------------------------------------------------------------+
| > Inventory        |                                                             |
| > Administration   |   <Main viewport scrolling independently; thin dark scroll>  |
|--------------------|                                                             |
| User Name / Role   |                                                             |
+--------------------+-------------------------------------------------------------+
```

### SCR-02 — Workspace List & Filter Screen (Shared Pattern)

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| default | No active search/filter; rows loaded with two-line browser-local timestamps (`US-01`, `AC-01`) | `FilterBar`, `TextField`, `SelectField`, `DataTable`, `StatusBadge`, `Button`, `NEW: LocalTimestamp` | wireframe below |
| filtered | ≥1 search or filter active; `Reset (N)` button visible (`US-01`, `AC-01`) | `FilterBar`, `TextField`, `SelectField`, `Button`, `DataTable`, `NEW: LocalTimestamp` | wireframe below |
| loading | List query pending | `FilterBar`, `PageSkeleton` | wireframe below |
| empty | Zero rows match current query or warehouse has no records | `FilterBar`, `EmptyState`, `Button` | wireframe below |
| error | List query or row action fails | `FilterBar`, `ErrorAlert`, `Toast` | wireframe below |

```text
+----------------------------------------------------------------------------------+
| [ Q Search... (35-45%)     ] [Zone v] [Type v] [Status v]        [Reset (2)]     |
+----------------------------------------------------------------------------------+
| CODE    | NAME           | STATUS     | UPDATED          | ACTIONS               |
| 0001    | Laptop ...     | * Active   | 30.12.2026       | [Edit] [Print] [Off]  |
|         |                |            | 11:16 (UTC tip)  |                       |
| 0002    | Closed ASN     | * Closed   | 29.12.2026       | View ->               |
+----------------------------------------------------------------------------------+
```

### SCR-03 — Entity Create / Edit Modal (Shared Pattern)

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| default (clean edit) | Edit modal opened with entity code in title (`Edit <Entity> · <Code>`); Save disabled until dirty (`US-01`, `AC-01`, `AC-02`) | `FormDialog`, `TextField`, `SelectField`, `TextAreaField`, `Button` | wireframe below |
| dirty-valid | ≥1 field changed and all `*` required fields valid; Save enabled (`US-01`, `AC-01`) | `FormDialog`, `TextField`, `SelectField`, `TextAreaField`, `Button` | wireframe below |
| validation | Missing required `*` field or invalid numeric step/value (`US-01`, `AC-02`) | `FormDialog`, `ErrorAlert`, `TextField`, `SelectField`, `Button` | wireframe below |
| disabled-fields | Post-use immutable fields locked with unified muted style & lock icon (`US-01`, `AC-01`) | `FormDialog`, `StatusBadge`, `TextField`, `SelectField`, `ErrorAlert` | wireframe below |
| loading (submitting) | Save request in flight; buttons guarded against double submit | `FormDialog`, `Button` | wireframe below |
| error | Server rejects mutation (`400`/`403`/`409`) | `FormDialog`, `ErrorAlert`, `Button` | wireframe below |
| empty | `N/A: Form modal always renders fields for create or loaded entity values.` | — | — |

```text
+-------------------------------------------------------+
| Edit SKU · LEN-IPG3                              [X]  |
+-------------------------------------------------------+  <- border-bottom
| [i] Locked fields: SKU Code, Base UoM (stock exists)  |
| SKU Code * [ LEN-IPG3 (disabled, lock) ]              |
| Weight     [ 2.25        kg ]  Length [ 35.9     cm ] |
| Notes      [ Non-resizable textarea (resize: none)  ] |
+-------------------------------------------------------+  <- border-top
|                           [ Cancel ]  [ Save (dis.) ] |
+-------------------------------------------------------+
```

### SCR-04 — Operational Confirmation Modal (Deactivate / Permanent Delete)

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| default (deactivate) | Deactivation confirmation with action + entity identifier, consequences, and safe note (`US-02`, `AC-03`) | `ConfirmDialog`, `Button` | wireframe below |
| default (permanent delete) | Permanent deletion with red warning icon left, consequences + deactivation alternative, and initial autofocus on `Cancel` (`US-02`, `AC-03`) | `ConfirmDialog`, `ErrorAlert`, `Button` | wireframe below |
| blocked (pre-check) | Pre-check reports stock, active tasks, or history blocker; destructive button disabled; `Deactivate instead` offered (`US-02`, `AC-03`) | `ConfirmDialog`, `ErrorAlert`, `Button` | wireframe below |
| loading (submitting) | Destructive action in flight; close & confirm buttons disabled | `ConfirmDialog`, `Button` | wireframe below |
| error | Server rejects confirmation (`403`/`409`) | `ConfirmDialog`, `ErrorAlert`, `Button` | wireframe below |
| empty | `N/A: Confirmation modal always targets one specific entity identifier.` | — | — |

```text
+-------------------------------------------------------+
| /!\ Permanently delete partner 0001 — Rozetka?   [X]  |
+-------------------------------------------------------+
| [!] Blocker: Partner is referenced by 2 ASNs.         |
|     Permanent deletion is blocked; deactivate instead.|
|                                                       |
| Consequences: Historical documents keep references.   |
+-------------------------------------------------------+
|       [ Cancel* ] [ Deactivate instead ] [ Delete (X) ]|
+-------------------------------------------------------+
```

### SCR-05 — Warehouse Settings

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| default (admin) | Active role is `System Administrator`: metadata cards editable, Warehouse Switcher retains Settings on switch, `+ Create warehouse` enabled when owned `< 1` (`US-05`, `AC-06`) | `SettingsSectionCard`, `TextField`, `Button`, `StatusBadge`, `ConfirmDialog`, `Toast` | wireframe below |
| read-only (non-admin) | Active role is not `System Administrator`: metadata fields read-only, Warehouse Switcher & account-quota `+ Create warehouse` remain available (`US-05`, `AC-06`) | `SettingsSectionCard`, `TextField`, `Button`, `StatusBadge` | wireframe below |
| quota-reached | Account Holder already owns 1 Custom Warehouse (`403 QUOTA_EXCEEDED`); `+ Create warehouse` shows quota notice (`US-05`, `AC-06`) | `SettingsSectionCard`, `ErrorAlert`, `Button` | wireframe below |
| danger-zone | Owner opens Danger Zone delete modal (preserves Step 13 compact `hideCancel` + verbatim match; `US-02`, `AC-03`) | `ConfirmDialog`, `ErrorAlert`, `TextField`, `Button` | wireframe below |
| loading | Metadata save or warehouse switch pending | `SettingsSectionCard`, `Button`, `PageSkeleton` | wireframe below |
| error | Validation (`400`) or authorization (`403`) error on save/create | `SettingsSectionCard`, `ErrorAlert` | wireframe below |
| empty | `N/A: Warehouse Settings always loads the active warehouse record.` | — | — |

```text
+----------------------------------------------------------------------------------+
| Warehouse Settings                                                               |
| [ Switch Warehouse: Kyiv Central v ] (keeps /settings)   [ + Create warehouse ]  |
+----------------------------------------------------------------------------------+
| SettingsSectionCard: Warehouse Name & Address (editable for Admin, read-only oth)|
| [ Name * ]   [ Address (optional) ]                                     [ Save ] |
+----------------------------------------------------------------------------------+
| SettingsSectionCard (Danger Zone — Owner only, compact hideCancel ConfirmDialog) |
+----------------------------------------------------------------------------------+
```

### SCR-06 — Management Operational Overview

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| default | `System Administrator` or `Warehouse Manager / Supervisor` loads Overview; warehouse context header (no duplicate role badge), `Online (updated just now)` + `↻` (zero `9s` copy), clickable Inbound/Outbound funnels, shift activity summary, and 6 clickable KPI cards (`US-06`, `AC-07`) | `MetricCard`, `StatusBadge`, `Button`, `NEW: LocalTimestamp` | wireframe below |
| exceptions-active | ≥1 exception counter (`Delayed`, `Open VIP`, `Manual holds`) is `> 0`; highlights in amber/red (`US-06`, `AC-07`) | `MetricCard`, `StatusBadge`, `Button` | wireframe below |
| offline / paused | Tab hidden or idle `> 90 s` / network offline; live badge shows `Offline` or paused without `9s` copy | `StatusBadge`, `Button` | wireframe below |
| loading | Initial Overview load or manual `↻` refresh pending | `PageSkeleton`, `Button` | wireframe below |
| empty | New warehouse with zero stock/documents (`0 / 0 · 0%`, zeroed funnel stages) | `MetricCard`, `StatusBadge`, `EmptyState` | wireframe below |
| error | `GET /api/w/{warehouseId}/analytics/overview` fails (`401`/`403`/`404`/network) | `ErrorAlert`, `Button` | wireframe below |

```text
+----------------------------------------------------------------------------------+
| Operational Dashboard · Warehouse «Kyiv Central»    * Online (updated just now) [R]|
+----------------------------------------------------------------------------------+
| Inbound:  [Draft: 0] -> [Expected: 2] -> [Receiving: 1] -> [Discrepancy: 0]      |
| Outbound: [New: 1] -> [Allocated: 2] -> [Picking: 0] -> [Checking: 1] -> [Pack: 1]|
| Exceptions: [Delayed: 0]  [Open VIP: 2 (!amber)]  [Manual holds: 1 (!red)]       |
+----------------------------------------------------------------------------------+
| Shift Activity: Floor workers: 2 · Active carts: 1 · Active tasks: 3             |
+----------------------------------------------------------------------------------+
| [Occupied Bins 1/13 · 8% ^] [Stocked SKUs ^] [Quarantine ^]                      |
| [Frozen Bins ^]             [Shortages ^]    [Pending Adjustments ^]             |
+----------------------------------------------------------------------------------+
```

### SCR-07 — Floor-Role Operational Overview

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| default (operator / picker) | `WMS Operator / Dispatcher` or `Picker / Storekeeper` view: single Primary CTA + secondary neighbors; symmetrical 4-column desktop metric grid for Picker (`US-07`, `AC-08`) | `MetricCard`, `Button`, `StatusBadge` | wireframe below |
| default (checker / packer / loader) | Instant scan input (`Scan cart / waybill / parcel to begin`) + top-5 eligible orders table + completed-today counter (`US-07`, `AC-08`) | `BarcodeScanInput`, `DataTable`, `MetricCard`, `StatusBadge`, `Button`, `NEW: LocalTimestamp` | wireframe below |
| scan-error (checker / packer / loader) | `POST /api/w/{warehouseId}/analytics/overview/scan` returns `400` or `404`; actor stays on Overview with inline localized error beneath scan input (`US-07`, `AC-09`) | `BarcodeScanInput`, `ErrorAlert`, `DataTable` | wireframe below |
| empty (checker / packer / loader) | Zero eligible orders in queue; renders friendly Empty State + completed-today counter (`US-07`, `AC-08`) | `BarcodeScanInput`, `EmptyState`, `MetricCard` | wireframe below |
| default (inventory auditor) | Blind-redacted view: clickable recount counters, primary `Open recount queue` CTA, active task card, and up to 5 assigned bins without any expected stock/SKU/discrepancy data (`US-07`, `AC-08`, `AC-10`) | `MetricCard`, `Button`, `StatusBadge`, `DataTable` | wireframe below |
| loading | Overview fetch or instant-scan lookup in flight | `PageSkeleton`, `Button` | wireframe below |
| error | Overview API failure (`401`/`403`/`404`/network) | `ErrorAlert`, `Button` | wireframe below |

```text
+----------------------------------------------------------------------------------+
| Checker Overview · Warehouse «Kyiv Central»         * Online (updated just now) [R]|
+----------------------------------------------------------------------------------+
| [ Scan cart / waybill / parcel to begin...            ] [Scan] [Cam] [Simulate]  |
| [!] Inline error when 400/404: No eligible order found for scanned code.         |
+----------------------------------------------------------------------------------+
| Next 5 Orders to Verify                                      Completed today: 4  |
| ORDER     | PARTNER   | LINES | UPDATED          | ACTION                        |
| * OUT-001 | Rozetka   | 4     | 01.01.2027 11:16 | Open ->                       |
+----------------------------------------------------------------------------------+
```

### SCR-08 — Floor Execution Screen (Navigation Target)

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| default | Existing operational execution route (`verify`, `pack`, `ship`, `tasks`, `audit/recounts`) reached from `SCR-07` instant scan/queue or `SCR-01` multi-role banner (`US-04`, `US-07`, `AC-05`, `AC-08`) | Existing module execution screens (unchanged in Step 14; wrapped by `SCR-01`) | wireframe below |
| error | `N/A: Execution-screen internal errors are owned by existing inbound/outbound/tasks/audit modules (polished in Step 15).` | — | — |

```text
+----------------------------------------------------------------------------------+
| [SCR-01 Aligned Shell + Active Sidebar Highlight]                                |
| -> Existing Verify / Pack / Ship / Task / Recount destination screen             |
+----------------------------------------------------------------------------------+
```

### SCR-09 — Barcode Label Printing Dialog

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| default (pre-selected) | Opened from specific SKU/Bin/row: `Selected: 1`, 2-column `820px` layout without double scroll, live preview with bold code, 1–2 line unwrapped name, barcode + human-readable text, optional batch/expiry, high-contrast `#FFFFFF` `Download PDF (selected: 1)` + `Print` enabled (`US-08`, `AC-11`) | `LabelPrintDialog`, `FormDialog`, `TextField`, `SelectField`, `CheckboxField`, `Button` | wireframe below |
| empty (zero selected) | Opened as general list tool or all items unchecked (`Selected: 0`): preview displays localized prompt, `Download PDF (selected: 0)` and `Print` disabled (`US-08`, `AC-12`) | `LabelPrintDialog`, `FormDialog`, `EmptyState`, `Button` | wireframe below |
| validation (cap exceeded) | Total labels (`selected * copies`) exceeds `50` (`US-08`, `AC-12`) | `LabelPrintDialog`, `ErrorAlert`, `Button` | wireframe below |
| loading | Fetching label metadata or generating client-side PDF (`<= 800 ms`) | `LabelPrintDialog`, `PageSkeleton`, `Button` | wireframe below |
| error | Metadata fetch fails or invalid custom mm bounds | `LabelPrintDialog`, `ErrorAlert`, `Button` | wireframe below |

```text
+----------------------------------------------------------------------------------+
| Print Barcode Labels                                                         [X] |
+---------------------------------------+------------------------------------------+
| [ Q Filter items... ]  [Select all(N)]| Layout: [ Thermal 58x40mm v ] Copies [1] |
| Expiry date: [ dd.mm.yyyy ]           | +--------------------------------------+ |
| [x] LEN-IPG3 · Lenovo IdeaPad...      | | LEN-IPG3                             | |
| [ ] MON-ASUS · ASUS TUF VG27AQ        | | Lenovo IdeaPad Gaming 3 15ACH6       | |
| [ ] ... (8-10 visible unclipped rows) | | ||| || |||| | ||| || ||| || |||| ||  | |
|                                       | | 4820001000012                        | |
| Selected: 1 / 50                      | | Batch: LOT-27A · Exp: 31.12.2027     | |
|                                       | +--------------------------------------+ |
+---------------------------------------+------------------------------------------+
|                              [ Print ]   [ Download PDF (selected: 1) (#FFF) ]   |
+----------------------------------------------------------------------------------+
```

## New components

| Component | Why no existing primitive fits | Registered in design-system |
|---|---|---|
| `LocalTimestamp` | No existing primitive in `docs/design-system.md` renders server `UTC` ISO strings as hydration-safe two-line browser-local `dd.mm.yyyy` / `HH:mm` timestamps with exact ISO/UTC hover tooltip (`ADR-0003`) | pending (`/sdd-implement` registers `src/shared/ui/local-timestamp.tsx`) |
