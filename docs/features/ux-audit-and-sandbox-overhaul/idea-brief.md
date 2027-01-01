---
status: Draft
owner: "Nazarii Lesniak"
updated_at: "2027-01-01"
depth: "medium"
---

# Idea brief — ux-audit-and-sandbox-overhaul

## 1. Raw idea

Session prompt (translated to English from the owner's original Ukrainian prompt at the owner's explicit request):

> # 1. Identified Contradictions and Their Resolutions
>
> During review, 8 conflicts were identified between different parts of the text or with current system invariants:
>
> ### 1. Label `(refreshes every 9s while active)` vs `Online` status on Overview
> - **Contradiction:** At the start it says "remove this note completely from the project", while in the "Overview (Home)" section it says "Combine it with the green `• Online` indicator into a compact live status on the right: `• Online (updated just now)` + `↻` button".
> - **Resolution:** Completely remove the technical mention of the `9s` interval from all screens and locales. On operational screens with live polling, keep a concise `Online` status with relative last-updated time (`оновлено щойно` / `updated just now`) and a compact force-refresh icon `↻`.
>
> ### 2. Initial state of the Demo Warehouse (Sandbox): "clean with no user actions" vs "each role must have several tasks"
> - **Contradiction:** The first line says "Sandbox warehouse, clean and with no user actions, i.e., standard start", while the summary says "rework the baseline dataset... currently there are many tasks blocking each other... each role must have several tasks".
> - **Resolution:** "Clean start" means zero tasks already claimed by the user (`in_progress`), no active carts (`cart_user_<id>`), and no mutual bin locks that prevent walking through the basic flow. Instead, the initial seed creates ready open (`open` / expected) documents and tasks on distinct independent bins for every operational role using realistic Ukrainian companies and electronics.
>
> ### 3. Multiple roles with unfinished work in the "Unfinished work in another role" banner
> - **Context:** Under the queue invariant, one account holds at most 1 active `in_progress` task at a time, but can simultaneously hold a non-empty virtual cart (e.g., as Picker) and an active task in another role (e.g., Inventory Auditor), or an open receiving/packing session.
> - **Resolution:** If active work exists in one other role — show a localized line with the role, object, and a single button `Switch to: <Role> →`. If unfinished work exists in 2+ roles — list all such roles as compact chips/rows (`Picker: items in cart · Inventory Auditor: recount STG-01-01-1-A (#01a2c0e3)`), where each chip or list item switches immediately to that role and navigates to its screen.
>
> ### 4. Creating a new warehouse — "System Administrator only" vs new user onboarding
> - **Contradiction:** System Administrator is a role inside an already-created warehouse. If creating a warehouse required this role globally, a new user with zero warehouses could not complete onboarding.
> - **Resolution:** Inside the workspace (Warehouse Settings), the `+ Create warehouse` button and editing warehouse name/address are visible and executable only for the active System Administrator role (respecting the owner's plan quota). On the separate initial onboarding screen (when the user has 0 warehouses), creating the first custom warehouse remains available to the account holder.
>
> ### 5. Two different requirements for the "Print Barcode Labels" modal in the 0-selected state
> - **Contradiction:** The first block proposed "Either auto-check the first item, or write `Download PDF (selected: 1)`", while the second block ("New UX details") clearly defined a 0-selected state with a preview hint and a `disabled` button.
> - **Resolution:** Lock deterministic behavior:
>   - if the modal is opened from a specific SKU / bin / table row — that 1 item is pre-selected (`Selected: 1`);
>   - if the modal is opened as a general print tool from a list (or the user unchecks all items) — `0` are selected: the preview shows the hint "Check SKUs or bins from the list to see the label layout", and the `Download PDF (selected: N)` and `🖨 Print` buttons are `disabled`.
>
> ### 6. Read-only notice (`View mode`) in Topology vs Putaway Rules
> - **Contradiction:** For Topology it says "Remove the View mode info...", while for Putaway Rules it says "Add a lightweight `🔒 View mode` badge for roles without edit permissions".
> - **Resolution:** Remove large full-width informational banners in both sections. Instead, for roles without edit permissions, use a single unobtrusive compact badge `🔒 View mode` with a short tooltip next to the page heading.
>
> ### 7. "Edit Bin" modal: "Active / Frozen" toggles and Address ↔ Tier binding
> - **System context:** Per domain invariants (`CONTEXT.md`): (a) a bin's 5-level barcode address is immutable after creation, and Tier Level is uniquely derived from the 4th segment of the address (`AAA-01-01-1-A` → tier `1`); (b) freezing a bin (Freeze Hold) requires a separate Reason Code and Warehouse Manager permissions, whereas editing geometry requires System Administrator permissions and is allowed only for unfrozen bins.
> - **Resolution:** In the Edit Bin modal, make `Tier Level` automatically derived (`read-only`) from the bin address so desynchronization is physically impossible. Under the heading, display a contextual badge of zone, type, and current status (`Zone: AAA · Storage · Active / Frozen`), with a quick action to navigate to freeze/deactivate when permitted.
>
> ### 8. Timezone `UTC` vs `Europe/Kyiv`
> - **System context:** In the previous iteration (`spec.md`), warehouse-level timezone settings were removed from the DB, which caused a technical `UTC` badge to appear in the UI.
> - **Resolution:** Keep `UTC` in the DB and server calculations (without restoring the `warehouses.timezone` column), but render all dates and times on the client in the user's browser local timezone (automatically `Europe/Kyiv` for Ukraine), remove the `UTC` badge from headers, and keep the exact ISO/UTC timestamp only in a tooltip on hover.
>
> ---
>
> # 2. Optimized and Structured Requirements List
>
> > **Cross-cutting rule for the entire project:**
> > 1. All text changes, statuses, placeholders, grammatical genders, numeral pluralization, and hints are aligned across both locales (`uk` and `en`).
> > 2. All recurring UX patterns are applied consistently across all analogous pages and modals in the system (even if a specific dialog was not listed separately), without inventing new functionality outside these rules.
>
> ## Block A. Global UX Patterns (shared across all modules, tables, and modals)
> - **Single-row filter bars:** Search input with an inner magnifying glass icon (35–45% width) + flexible selects on the right in a single row. Show the `Reset filters` (or `Reset (N)`) button only when at least one filter or search query is active.
> - **Selects (`<select>`):** Mandatory ellipsis truncation without overlapping the chevron (`text-overflow: ellipsis; overflow: hidden; white-space: nowrap; padding-right: 32px`) and flexible width.
> - **Disabled (`disabled`) form fields:** Unified appearance for both inputs and selects (`opacity: 0.5`, `cursor: not-allowed`, no hover border, active chevron `⌄` hidden or replaced with a lock icon). When multiple fields are locked — either replace them with a compact static badge summary or list all locked fields in the banner with the exact reason.
> - **Numeric fields and `textarea`:** Remove native browser white spinners (`▲/▼`); allow appropriate `step` (`0.01` for weight, `0.1` for cm); place units (`kg`, `cm`, `pcs`) inside the input as a muted right suffix beneath short single-line labels (`Weight`, `Length`, `Width`, `Height`). For all `textarea` elements in modals — `resize: none`.
> - **Required fields and dirty state:** Mark required fields with `*` (or optional sections with `(optional)`). In all edit modals: include the entity code in the title (`Edit <Entity> · <Code>`) and keep the `Save` button `disabled` until there are changes (dirty state) and required fields are filled.
> - **Scrollbars and modal geometry:** Unified thin dark scrollbars (`scrollbar-width: thin`), subtle `border-bottom` dividers under headers and `border-top` above footers in all modals.
> - **Confirmation modals (Deactivate / Permanently Delete):**
>   - Title always includes the action and entity identifier (`Deactivate SKU 0001?`, `Permanently delete partner 0001 — Rozetka?`), and for permanent deletion — a red warning icon on the left and initial autofocus on the `Cancel` button.
>   - Dialog body always contains 1–2 sentences on consequences and the safe alternative (deactivation).
>   - **Pre-check before click:** If the entity has stock balances, active tasks, or operational history blocking deactivation or hard-delete, show a warning banner immediately inside the modal and disable the destructive button (for hard-delete — offer a `Deactivate instead` button).
> - **Table `ACTIONS` columns:** Replace wide text buttons (`Edit`, `Deactivate`, `Delete permanently`) with compact action icons with tooltips. For closed/cancelled/completed rows, never leave empty space — show a lightweight `View →` action (or `—` if no detail page exists).
> - **Date and time format:** Unified `dd.mm.yyyy` date format in forms and tables; display operation timestamps in the browser's local timezone (`Europe/Kyiv`) across two neat lines without breaking hyphens (`30.12.2026` on top + `11:16` in gray below), with `UTC` in a tooltip.
>
> ## Block B. Workspace Shell (Header, Sidebar, Banner, Warehouse Settings)
> - **Header and Sidebar:**
>   - The height of the logo section in the sidebar must exactly equal the height of the Header.
>   - Move the current warehouse name display from the sidebar to the left side of the Header.
>   - Header structure: left — Warehouse name (`Warehouse: <Name>`), center — widened Command Palette (wider than the `span` text, centered), right — Active Role selector.
>   - Always highlight the active current section in the left sidebar (including Cycle Counts and nested pages) with the accent color.
> - **Global "Unfinished work in another role" banner:**
>   - Remove raw English text and DB UUID (`Blind recount task 01a2c0e3`).
>   - Localize and include the address/object and role: `Inventory Auditor: Stock recount of bin AAA-01-01-1-A (#01a2c0e3)`.
>   - If unfinished work exists in multiple roles (e.g., non-empty cart + active task), list all such roles with direct one-click switching into each.
> - **Warehouse Settings:**
>   - When switching to another warehouse from the Warehouse Settings page, keep the user on the selected warehouse's settings page (`/w/[newWarehouseId]/settings`).
>   - Allow creating a new warehouse from settings and editing warehouse name/address only for the active System Administrator role.
>
> ## Block C. Overview (Home) and Role Dashboards
> - **Overview header:**
>   - Add context before the warehouse name: `Operational Dashboard · Warehouse «New»` (or a `Warehouse: New` badge).
>   - Remove the duplicate blue current-role badge beneath the role selector.
>   - Completely remove the text `(refreshes every 9s while active)` from the project. On the right, display a compact `Online (updated just now)` status + force-refresh button `↻`.
> - **System Administrator and Warehouse Manager:**
>   - **Document progress:** replace the `0/0/0/0/0/0` string with a clickable mini-funnel of stages for Inbound and Outbound (`[ New: 0 ] → [ Allocated: 0 ] → [ Picking: 0 ] → [ Checking: 0 ] → [ Packing: 0 ]`). Convert bottom exception rows (`Delayed`, `Open VIP`, `Manual holds`) into indicators that highlight in amber/red only when value `> 0`.
>   - **Active tasks:** replace the linear personal-cart phrasing with a shift activity summary (workers on the floor, active carts, current active tasks).
>   - **KPI cards:** in "Occupied bins", add denominator and percentage (`1 / 13 · 8% filled`); make all 6 KPI cards clickable links to the corresponding filtered lists (border highlight + `↗` on hover).
> - **WMS Operator and Picker:**
>   - Keep only one filled blue (Primary CTA) main button per role; make neighboring actions `secondary`.
>   - For Picker, align the 4 metrics into a symmetrical 4-in-one-row grid (`lg:grid-cols-4`).
> - **Receiver, Checker, Packer, Loader, Inventory Auditor:**
>   - For Checker, Packer, and Loader: place an instant scan input right on the dashboard (`Scan cart / waybill / parcel to begin`) and a queue table of the next 5 orders (or a friendly Empty State + completed-today counter).
>   - For Inventory Auditor: remove the orphan `Recount queue` heading, make counters clickable, add a primary `Open recount queue` button (and/or a list of assigned bins under the cards) and display the active task.
>
> ## Block D. Warehouse Topology and Bins
> - **Topology page:**
>   - Remove the View mode text paragraph (replace with a compact `🔒 View mode` badge for read-only roles only).
>   - Zone cards in 1 compact row without tautology: `[type icon] AAA · Zone name · Filled 0 / 1 bins` (with proper pluralization `комірка/комірки/комірок` and `bin/bins`). Keep the zone delete icon `disabled` while the zone has bins / stock.
>   - Single-row filters: `Search by barcode` + `Zone` + `Type` + `Mode` + single `Status` select (replacing two separate "Active" and "Frozen" dropdowns).
>   - In the bins table, split `Max weight` and `Dimensions (L×W×H)` into two separate columns (numbers without repeating `kg`/`cm` in every cell).
> - **Zone Modals (Create / Edit):**
>   - Field order on creation: `1. Operational type` → `2. Zone name` → `3. Zone code` with dynamic placeholders based on type (Receiving → `RCV` / "Goods receiving zone", Packing → `PKG` / "Packing tables", Storage → `STG` / "Main storage").
>   - Automatic `UPPERCASE` and character filtering in `Zone code` + hint: "Used as bin address prefix (e.g., `STG-01-01-1-A`)".
>   - When editing a zone that has bins: title `Edit zone <CODE>`, exact text with bin count (`N`), compact static summary of locked `Code · Type` (or unified disabled style with lock), autofocus in `Zone name`, and `disabled` `Save` button when unchanged.
> - **"Edit Bin" modal:**
>   - Contextual badge under the heading (`Zone: AAA · Storage · Active / Frozen`).
>   - Top-align the row of `Storage mode` (masculine gender values in UK: `Динамічний` / `Статичний`) and `Pick sequence` (`placeholder="Auto (+10)"` + short hint/tooltip).
>   - Make `Tier level` synchronized (`read-only` derived) from the 4th segment of the barcode address.
>   - `Maximum dimensions and weight` section: `Weight`, `Length`, `Width`, `Height` fields with inner `kg`/`cm` suffixes + `No dimension limits` chip/checkbox (instead of artificial `10000`).
> - **"Bulk Bin Generator" modal:**
>   - Remove `(snake)` from the title; align grammatical gender `Динамічний`/`Статичний`.
>   - Compact tabular `From — To` range grid (so the modal fits without scrolling) + `Bin limits (optional)` section with `kg`/`cm` suffixes and `No limit` placeholder.
>   - Sticky summary block above the button footer with address preview (`Address range: AAA-01-01-1-A … AAA-01-02-2-B`) and collision warning for existing bins (`New: 7 bins (1 already exists and will be skipped)`).
> - **"Deactivate Bin" modal:**
>   - Replace the word "slot" (`слот`) with "spot" (`місце`) in UK: "…frees 1 spot in the plan limit (12 / 100 remaining)…" + pre-check for stock or open tasks.
> - **"Storage Bin" detail page:**
>   - Remove the `Storage (Storage)` tautology — render a clickable link to the zone + type badge; next to `Active`, immediately show the freeze status (`Frozen: Cycle Count`) when frozen.
>   - Parameters block in 5 clean columns: `Tier level`, `Storage mode` (`Dynamic`/`Static`), `Pick sequence`, `Max weight` (`10 000 kg` or `No limits`), `Dimensions (L×W×H)`.
>   - Add a "Current Contents (Stock in Bin)" block (SKU list, quantities, utilization, or Empty State "Bin is currently empty").
>   - In the "Bin Freeze History" table: align the header inside a card matching the page rhythm; unify action badges to `Freeze` / `Unfreeze`; localize system notes and convert raw UUIDs into short clickable links with copy (`Adjustment confirmed #01a2c6a6 ↗`).
>
> ## Block E. SKU Catalog, Categories, Packaging, and Partners
> - **SKU Catalog table:**
>   - Single-row filter bar; soft photo placeholder without bright border (`opacity: 0.35`).
>   - Replace the uninformative `Base UoM multiplier (0)` column with useful columns: `Packaging` (`Pcs only` or `Case (12 pcs)`), `Tracking` (batch / expiry / held-batch indicators), `Total stock`, and a compact icon-only `Actions` column (`Edit`, `Print barcode`, `Deactivate`).
>   - Add sorting `↕` by `SKU CODE`, `NAME`, `CATEGORY`, and one-click barcode copy.
> - **"SKU Categories" modal:**
>   - Top row: `New category...` input + `+ Add` button in one row (remove the misleading `Save` button from the footer, leaving only `Close` or `×`).
>   - Category list as compact single-row cards: name + `Active` badge (feminine gender in UK: `Активна`) + explicit `1 SKU` counter, on the right — compact icons for inline edit, deactivate, and delete (trash icon `disabled` with tooltip when `> 0` SKUs).
> - **"Create SKU" and "Edit SKU" modals:**
>   - Compact top block: left square photo dropzone (click + Drag & Drop, small caption `JPEG, PNG, WebP up to 2 MB`), right in two rows — `Name *`, `SKU Code *` (placeholder `e.g., LEN-IPG3`), and `Barcode` (EAN-13 / UPC + internal barcode auto-generate button).
>   - Group `Batch tracking` and its dependent `Mandatory expiry date` into one card (with visual nesting/indentation of the second checkbox).
>   - When editing an SKU: unified disabled appearance and accurate banner text for all actually locked fields (`SKU Code`, `Base UoM`, `Barcode` when stock/documents exist; otherwise a small hint instead of a large blue banner).
> - **SKU Detail screen:**
>   - Under the header, add a "Parameters & Specifications" block (`Base UoM`, `Weight`, `Dimensions + volume`, `Tracking rules`, `Description` if filled) and a "Warehouse Stock" summary bar (`On hand · Available · Allocated` + bins).
>   - Add a `Print label` button, copy icons next to SKU code and barcode, and a soft interactive photo frame (`+ Photo`).
>   - Rename lower sections to "Packaging Levels" (with relevant explanation about boxes/pallets instead of copy-pasted catalog filter text) and "Product Batches" (when batch tracking is off — hide the card or provide a direct link to enable it in `Edit SKU`).
> - **"Add Packaging" modal:**
>   - Placeholder and quick chips for name (`Box · Case · Pallet`); live formula beneath multiplier (`1 case = 12 pcs`); calculated net weight hint from SKU unit weight (`e.g., 36 kg`); `ITF-14 / EAN-13` packaging placeholder and validation preventing the packaging barcode from matching the unit SKU barcode.
> - **Partners directory and its modals:**
>   - Short table headers: `CODE`, `NAME`, `TYPE`, `CONTACTS`, `STATUS`, `ACTIONS` (compact icons instead of wide buttons).
>   - Semantic type badge colors: `Supplier` — blue, `Customer` — purple/indigo, `Supplier & Customer` — teal.
>   - Two-line `CONTACTS` column (contact person + phone/email with quick copy); search also by phone and contact person.
>   - In create/edit modal: required `*` (`Code` auto-filled with next number, `Type`, `Name`), `(optional)` contacts section with `type="tel"` (`+380 (__) ___-__-__`), `type="email"` (`name@company.com`), optional fields `EDRPOU / Tax ID` and `Delivery address / note`. Type protection on edit: if ASNs/orders exist, allow only widening type to `Supplier & Customer`, not narrowing.
>
> ## Block F. Barcode Label Printing (shared component)
> - **Wide 2-column layout (`max-width: 820px`) without double scroll:**
>   - **Left column:** clean filter inputs without duplicating labels in placeholders; rename date field to `Expiry date` (`dd.mm.yyyy` format); tall list showing 8–10 visible items without clipped rows, `Select all (N)` button, and `Selected: X / 50` counter.
>   - **Right column:** layout/printer settings, copy count, and always-visible Live Preview block.
> - **Label layout itself (preview + PDF):**
>   - Fix both code duplication on the second line and "mute" barcode without human-readable text: always print bold `Entity code` at top, full `Name` in 1–2 lines without premature truncation, barcode graphic and its human-readable text below (+ `Batch` and `Expiry date` when set).
> - **Buttons and 0-selected state:**
>   - At `0` selected — hint in preview area and `disabled` buttons. At `≥ 1` — active `Download PDF (selected: N)` button with high-contrast white text `#FFFFFF` + adjacent quick print button `🖨 Print` (`window.print()`).
>
> ## Block G. Stock Balances, Stock Movement Ledger, and Putaway Rules
> - **Section navigation:**
>   - Convert sub-section links into persistent `Tabs` beneath the heading: `Stock Balances · Movement Ledger · Putaway Rules`.
>   - Move operational modal tool buttons (`FEFO / FIFO Simulation`, `Stock Adjustment`) to the top-right aligned with the page heading.
> - **"Stock Balances & Reconciliation" screen:**
>   - In the reconciliation bar, replace double zero `0 • 0` with `0` + verdict `Balanced` (or red `Needs reconciliation`); remove the `UTC` badge.
>   - In the table: clickable links to Bin and SKU detail pages; highlight `AVAILABLE` in semi-bold white with UoM (`1 pcs`), and dim zeros in `Allocated` and `Expected` (`opacity: 0.4`).
> - **"Stock Movement Ledger" screen:**
>   - Add date-range filter (`Today`, `Yesterday`, `Last 7 days`, `Custom range`) and report export button (`CSV`).
>   - Semantic movement type colors: `Receipt` — green, `Pick / Move` — blue, `Shipment` — purple, `Adjustment / Write-off` — amber.
>   - Short `QUANTITY` column header with visual balance-direction sign (`+1 pcs` green, `-1 pcs` red, `1 pcs` neutral for internal moves).
> - **"Putaway Rules" screen and its modals:**
>   - Compact `🔒 View mode` badge for non-admins; compact row action icons + quick priority reorder (`↑/↓` or drag-and-drop).
>   - Rename `BIN` column → `ZONE / BIN` (displaying tier constraints, e.g., `AAA · tiers 1–2`); format `MIXING` column as two neat chips (`Multi-SKU: ✓/✕`, `Multi-batch: ✓/✕`).
>   - Create/edit rule modal: concise type names (`Static bin`, `Dynamic rule`), explicit full-width (`100%`) scope toggle `[ Specific SKU ] / [ Entire category ]`, search/placeholder `Select a bin...` (with a friendly hint if no static bins exist yet), auto-filled next free priority with `1 = highest` hint, `All tiers` placeholders for min/max tier, equal-height (`align-items: stretch`) checkbox cards with calm borders.
>   - Rule deactivation/deletion dialogs: show the rule summary on the second line (`0001 — Laptop... → Zone AAA`) and explain consequences.
> - **"FEFO / FIFO Simulation / Check" modal:**
>   - Remove horizontal scroll and cramped inputs: Row 1 — `SKU` (100% width), Row 2 — `Quantity` (40%, `pcs` suffix) + `Allocation mode` (60%).
> - **"Manual Stock Adjustment" modal:**
>   - Explicit segmented toggle `[ + Receive / Surplus ] / [ − Write off ]` + positive quantity input.
>   - Live calculation under the input (`Currently in bin: 1 pcs → After adjustment: 2 pcs`) preventing negative write-offs.
>   - Disable `Batch` select (`Not applicable (tracking disabled)`) for non-batch SKUs; make `Reason explanation` required `*` for write-off/damage.
>
> ## Block H. Inbound ASNs and Dock Receiving
> - **"Inbound ASNs" table:**
>   - Add `EXPECTED DATE` column (+ quick date filter), display quantity progress `Received / Expected` (`0 / 1 pcs`), add `View →` (+ print receipt act) for closed and cancelled rows.
>   - For the Receiver role, enable the `Active` (`Expected` / `In Receiving`) status filter by default.
> - **"Create / Edit ASN" modal:**
>   - Compact form header without scrolling: `ASN number` (placeholder `Auto-generated, e.g., ASN-0004`) + `Expected date` in one row, `Supplier` on the second row, `Notes` in 2 rows (`resize: none`).
>   - Fix item row layout with proper `gap` and short single-line labels `SKU`, `Packaging`, `Quantity`. Auto-add 1 empty SKU row by default when opening Create ASN.
> - **"Dock Receiving" workspace screen:**
>   - Rename quantity field to `Received quantity`, item confirmation button to `+ Receive item`, and last column of the top table to `REMAINING TO RECEIVE`.
>   - For non-batch SKUs, disable `Batch code` and `Expiry date` with a `No batches` caption. Visually separate `Simulate Scan` buttons with a dashed demo border (or group them as a demo tool) so they aren't confused with the operational `Scan` button.
>   - In the bottom "Complete Receiving" card, hide `Discrepancy reason` and `Explanation` fields when `Total received === Expected`, and highlight `Complete receiving` with the primary accent color.
>
> ## Block I. Outbound Orders, Picking Terminal, and Supervisor Exception Resolution
> - **"Outbound Orders" table:**
>   - By default, sort active working orders above shipped and cancelled ones; for Picker, enable default filter `Available for picking`.
>   - Add the `+ New order` button on the list page also for the Warehouse Manager role.
>   - Add `SHIPPING DATE / DEADLINE` column and `View →` action for completed/cancelled rows.
>   - Replace `Toggle VIP` button with a `☆ / ★` star next to the order number (or explicit `Grant VIP / Remove VIP` action) and show an informative result toast (`VIP priority removed from OUT-SBX-002`).
> - **"New Order" modal:**
>   - Add `gap` between `SKU` and `Packaging`, widen the `SKU` column, and display an inline hint below each row `Available to allocate: N pcs`.
>   - Add a `★ VIP priority` toggle, `Desired ship date` field, and current auto-order-number format to the creation form.
> - **"Picking Terminal" workspace screen:**
>   - Add `← Back to picking queue` navigation and the worker's current cart code in the terminal header.
>   - In the task card, display full product name, thumbnail (if available), and prominent quantity with UoM (`10 pcs`).
>   - Step-by-step scan focus with cursor autofocus: `Step 1: Scan bin` (active blue border → green checkmark `✓` after scan) → `Step 2: Scan product` → `Step 3: Confirm quantity`.
> - **"Supervisor Exception Resolution" modal:**
>   - Localize raw statuses in the items table (`allocated` → `Allocated` badge).
>   - Disable/dim scenarios impossible for the order's current stage (e.g., "Cancel after pick" or "Reassign putback cart" while in `Allocated` stage, with caption `(available after picking starts)`).
>   - Semantic color for `Apply resolution`: blue (`primary`) for recovery actions and red (`danger`) only for cancellation/write-off.
>
> ## Block J. Warehouse Task Queue
> - **Column structure:**
>   1. `TASK TYPE` — semantic badges (`Recount` — purple, `Putaway` — green, `Putback` — blue, `Picking` — cyan/sky).
>   2. `OBJECT / SKU` — campaign name or "Bin recount" for cycle counts; SKU name + document number for inventory tasks.
>   3. `BIN / FROM`, `TO`, `QUANTITY` — for recounts, display a calm dash `—` in `TO` (instead of misleading "Unassigned (replacement needed)"), and `—` or `Hidden` in `QUANTITY`.
> - **Sorting, search, actions, and errors:**
>   - Priority default sort: 1) My `In progress` tasks (`Continue →` button) → 2) `Open` tasks available for my role (`Claim task` button) → 3) `Completed` (at bottom or hidden by `Active` filter). For tasks of other roles — muted hint `Role: Picker` (or filter by current role by default).
>   - Search by SKU code/name, bin address (`STG-01...`), and document number.
>   - Make error banner messages specific (exact reason, bin code, and dismiss `×` button).
>
> ## Block K. Cycle Counts (Campaigns, Recount Queue, Discrepancies)
> - **Persistent `Tabs` bar under the heading:**
>   - `Campaigns · Recount Queue (N) · Inventory Discrepancies (N)` (eliminates confusion with manual "Stock Adjustment"), with a persistent `+ Launch campaign` button at top-right.
> - **"Campaigns" tab:** single search input with inner magnifying glass (`Search by campaign name...`); new columns `Scope / Zone` (`Zone AAA · 1 bin`), visual mini progress bar next to `1/1`, `Discrepancies` (`No discrepancies` or `Found: +1 pcs`), `Created / Completed` (date and author).
> - **"Recount Queue" tab:** search by bin address; first column — large `Bin` address + `Pick sequence`, followed by `Campaign`, `Assignee`, `Attempt #1` (short hash `#01a2c694` only as small gray subtext), `ACTIONS` — `Start` / `Continue` / `View`.
> - **"Inventory Discrepancies" tab:** informative rows with `Bin`, `SKU`, `Expected → Actual (Variance)` (`0 → 1 pcs` + colored `+1` badge), `Counted by`; neat audit badge `Expected stock was viewed` with exact view timestamp tooltip.
> - **"Launch Campaign" modal:** default auto-name (`Cycle Count 01.01.2027`), quick search and zone filter chips, `Select all filtered` button, `Selected: N bins` counter, compact list of 7–8 visible rows without clipping with right-side context (`Stock: N pcs` / `Empty` / `disabled: Already in recount`), launch button `disabled` at 0 selected.
> - **Campaign Detail page (Inventory Auditor view):** primary task card title — bin address `AAA-01-01-1-A` (`Zone AAA · Tier 1 · Sequence #10`, timestamp, small `#01a2c614` on right), consistent green `Completed` badge, and explicit `Start recount →` / `Count details →` button.
>
> ## Block L. New Demo Warehouse Baseline Dataset (Sandbox Seed)
> - **Clean start without blockers:** Zero pre-claimed `in_progress` tasks and an empty user cart at startup (so the unfinished-work-in-another-role banner does not appear and bins do not block the basic end-to-end flow).
> - **Ready queue for every role on distinct bins:** Every operational role (Receiver, Picker, Checker, Packer, Loader, Inventory Auditor, WMS Operator, Warehouse Manager) immediately has several open documents/tasks at its respective stage that do not conflict over the same bins.
> - **Realistic Ukrainian data:** Clear partner and product names instead of abstract `Sandbox Loose Item 020` (e.g., suppliers/customers Rozetka, Comfy, Allo, Foxtrot, ERC, MTI, Nova Poshta, and real models of laptops, smartphones, monitors, networking gear, and accessories with proper barcodes, weights, dimensions, packaging, and batches).

## 2. Problem

- **Accumulated UI/UX friction, inconsistent modal/table ergonomics, raw technical strings, missing operational fields, and a blocking Sandbox baseline across the live WMS (`owner-reported`; `source-verified` across `src/shared/db/schema/{catalog,outbound}.ts`, `src/modules/outbound/application/order-lifecycle.ts`, `src/modules/warehouses/domain/active-work-port.ts`, `src/instrumentation.ts`, `src/modules/inventory/infrastructure/inventory-query-repository.ts`):**
  - Filter bars, `<select>` truncation, disabled inputs, numeric spinners, edit-modal dirty states, confirmation pre-checks, table action columns, and date/time formatting (`UTC` badge vs local browser time) behave inconsistently across modules.
  - Workspace shell (header/sidebar height alignment, active sidebar highlight, single-item English-only `ActiveWorkProviderPort` banner, Settings warehouse-switch redirect), Overview & role dashboards (duplicate role badge, `9s` technical label, raw `0/0/0/0/0/0` counts, missing inline scan/queue for floor roles), and Barcode Label Printing (double scroll, 0-selected state, label truncation/duplication) degrade evaluator and floor-worker usability.
  - Operational modules (Topology, SKU Catalog/Categories/Packaging/Partners, Inventory Balances/Ledger/Putaway Rules/Manual Adjustment, Inbound ASNs/Dock Receiving, Outbound Orders/Picking Terminal/Exception Resolution, Task Queue, Cycle Counts) have concrete ergonomic gaps, missing workflow fields (`partners` Tax ID & delivery note, `outbound_orders` desired ship date), missing read-side pre-checks and ledger date-range/CSV export, and RBAC friction (`warehouse_manager` unable to create/prepare outbound orders).
  - The current Demo Warehouse (Sandbox) seed starts with pre-claimed `in_progress` tasks, an active cart, conflicting bin locks, abstract placeholder item names (`Sandbox Loose Item 020`), awkward `"95-day"` framing, and overly uniform documents instead of realistic multi-line Ukrainian retail/electronics workflows.
- **Desired observable outcome (`owner-accepted`, Q1–Q7):** Deliver a cohesive, bilingual (`uk`/`en`) workspace UX overhaul, targeted schema/RBAC/port upgrades, and a clean-start realistic Ukrainian Demo Warehouse seed decomposed into **3 sequential steps** in living `docs/roadmap.md` (via `/sdd-roadmap`, preserving historical `docs/idea-brief.md` untouched).

## 3. Users

- **Technical evaluators, recruiters, and hiring managers (`owner-reported`; `source-verified`, `docs/idea-brief.md` §3):** Evaluate the full 9-role WMS loop solo in the Demo Warehouse without encountering immediate unfinished-work banners, deadlocked bins, or abstract placeholder SKUs, and can graduate to creating their own Custom Warehouse from Warehouse Settings.
- **Small manual-rack warehouse teams across all 9 fixed operational roles (`System Administrator`, `Warehouse Manager`, `WMS Operator`, `Receiver`, `Picker`, `Checker`, `Packer`, `Loader`, `Inventory Auditor`):** Rely on consistent tables, modals, label printing, local-timezone timestamps, role-tailored dashboards, and non-blocking floor workflows in both `uk` and `en`.

## 4. Why now

- **Trigger (`owner-reported`; `source-verified`, `docs/roadmap.md` Steps 1–13):** All 13 prior roadmap steps (core WMS MVP, locale domain split, portfolio README/favicons, and Step 13 visual shell/Glossary overhaul) are `shipped`. A full screen-by-screen UX audit of the live workspace produced a unified, contradiction-resolved requirements list (Blocks A–L) ready for structured roadmap decomposition.

## 5. Out of scope

**Agreed exclusions (`owner-accepted`, Q1–Q7):**
- Core ACID stock ledger invariants (`Stock_Quant`, zero-sum `Stock_Ledger`, deterministic `FOR UPDATE` / `SKIP LOCKED` lock ordering), Free-tier numeric quotas (`1` owned custom warehouse, `5` seats, `100` bins, `200` SKUs), and `$0` Vercel + Neon infrastructure remain unchanged.
- Restoring `warehouses.timezone` in PostgreSQL (DB and server calculations remain `UTC`; only client-side display formats timestamps in the browser's local timezone with `UTC` in tooltips).
- Granting `wms_operator` VIP priority authority (VIP remains strictly `warehouse_manager`-only both at order creation and in the `☆/★` table toggle).
- Restricting account-level `+ Create warehouse` inside Warehouse Settings to `system_administrator` (rejected after independent critique showed it permanently locks out invited non-admin users and Demo Warehouse evaluators).
- Inventing new product modules or enterprise features outside the explicitly enumerated Blocks A–L and cross-cutting UX consistency rules.
- Overly large stress-test documents in Sandbox Seed (e.g., 150-line documents — capped at realistic varied sizes such as ~2, ~8, and ~15 lines).

**Confirmed owner-required constraints & decisions (`owner-accepted`, Q1–Q7):**
- **3-step roadmap decomposition (`owner-accepted`, Q1, Q7):** Preserve historical `docs/idea-brief.md` untouched; decompose Blocks A–L into 3 sequential steps in living `docs/roadmap.md` via `/sdd-roadmap`:
  1. **Step 14 — Global UX Patterns, Workspace Shell, Role Dashboards & Barcode Label Printing (Blocks A, B, C, F)** including refactoring `ActiveWorkProviderPort` to structured `readonly ActiveWorkItem[]` with bin addresses/order numbers.
  2. **Step 15 — Operational Modules, Targeted Schema & RBAC Upgrades (Blocks D, E, G, H, I, J, K)** including paired SQL migrations, read-side confirmation pre-check flags, Ledger date-range filter + `inventory_auditor`-safe CSV export, and atomic Putaway Rule priority reordering.
  3. **Step 16 — Clean-Start Ukrainian Demo Warehouse Seed Redesign (Block L).**
- **Targeted PostgreSQL schema additions (`owner-accepted`, Q2):** Add 3 optional columns via paired `.up.sql` / `.down.sql` migrations: `tax_id` (EDRPOU / Tax ID) and `delivery_note` (delivery address / note) on `partners`, and `desired_ship_date` on `outbound_orders`.
- **Outbound order RBAC & Supervisor-only VIP (`owner-accepted`, Q3, Q6):** Grant `warehouse_manager` full outbound order preparation authority (`create`, `edit New`, `delete New`, `allocate`) alongside `wms_operator`; preserve the Supervisor-only VIP invariant so only `warehouse_manager` sees and uses the `★ VIP priority` toggle in the New Order modal and the `☆/★` toggle in the orders table.
- **Warehouse Settings permissions (`owner-accepted`, Q5):** Keep warehouse metadata editing (`name`, `address`) strictly `system_administrator`-only, while keeping account-level `+ Create warehouse` available in Warehouse Settings to any Account Holder within their account quota (`ownedCustomWarehouseCount < 1`).
- **New Sandbox Seed baseline (`owner-accepted`, Q4, Q7):**
  - Clean start: `0` pre-claimed `in_progress` tasks, empty user cart, and zero mutual bin lock collisions blocking the basic end-to-end flow.
  - Ready open queues for every operational role on independent bins with realistic varied multi-line documents across inbound ASNs, outbound orders, and cycle count campaigns (e.g., ~2, ~8, and ~15 lines per document, varied quantities).
  - Preserve a **3-month historical ledger** (90+ days under the hood so 30/60/90-day Dead Stock, ABC Classification, and flow trends remain populated, framed cleanly as "3-month history" rather than "95-day").
  - Universal realistic Ukrainian market brands and real electronics models (`Rozetka`, `Comfy`, `Allo`, `Foxtrot`, `ERC`, `MTI`, `Nova Poshta`; real laptops, smartphones, monitors, networking gear, accessories with valid barcodes, weights, dimensions, packaging, and batches — including `>= 2` `Base UoM` families such as `piece` + `gram`/`milliliter` electronics consumables so multi-UoM `ABC Classification` remains exercised), with locale-aware (`uk`/`en`) zone, category, and campaign names at creation/reset time.
- **Bilingual parity (`owner-reported`, §1):** All UI copy, statuses, placeholders, grammatical genders, numeral pluralization, and tooltips remain aligned across `uk` and `en`.

## 6. Risks

- **Weakest consequential assumption (`assumption`):** Even split into 3 sequential roadmap steps, Step 15 touches 7 operational modules (`topology`, `catalog`, `inventory`, `inbound`, `outbound`, `tasks`, `audit`) plus 3 new DB columns and new read-side pre-check / CSV-export endpoints; careful task decomposition and full Vitest + Playwright regression runs will be required per step to prevent cross-module drift.
- **Reversibility & operational ownership (`owner-accepted`):** All 3 new PostgreSQL columns (`partners.tax_id`, `partners.delivery_note`, `outbound_orders.desired_ship_date`) are nullable/optional and paired with `.down.sql` rollbacks; UI/UX, port refactors, and Sandbox Seed changes are fully reversible via Git. Nazarii Lesniak owns roadmap approval, migration execution, and bilingual copy sign-off.

**Evidence & independent critique ledger** (independent clean-context `devils-advocate` ran in `mode: interview` over this brief and the repository codebase on 2027-01-01, returning 3 source-verified findings — all 3 resolved with owner in Q5–Q7):

| Claim / Question | Class | Source / Origin | Finding / Limit |
| :--- | :--- | :--- | :--- |
| `partners` lacks Tax ID and delivery note columns; `outbound_orders` lacks desired ship date (while `asns.expected_arrival_date` exists) | `source-verified` | `src/shared/db/schema/catalog.ts:302-343`, `src/shared/db/schema/outbound.ts:20-75`, `src/shared/db/schema/inbound.ts:28` (inspected 2027-01-01) | Confirmed 3 new nullable columns require paired SQL migrations (accepted in Q2) |
| Restricting `+ Create warehouse` in Warehouse Settings to `system_administrator` locks out invited non-admin users and Demo Warehouse evaluators (default role `warehouse_manager`) | `source-verified` (independent `devils-advocate` #1) | `src/app/[locale]/onboarding/page.tsx:31-38`, `src/modules/warehouses/application/warehouse-lifecycle.ts:81-116`, `src/modules/warehouses/presentation/warehouse-settings-client.tsx:124-166`, `src/modules/sandbox/application/sandbox-use-cases.ts:51,74` (inspected 2027-01-01) | Resolved with owner (Q5): keep metadata editing `system_administrator`-only, but keep account-level `+ Create warehouse` available to any Account Holder within quota |
| Allowing `wms_operator` to set VIP at creation contradicts the Supervisor-only VIP invariant (`setOutboundOrderVip` returns `FORBIDDEN` for `wms_operator`) | `source-verified` (independent `devils-advocate` #2) | `src/modules/outbound/application/order-lifecycle.ts:158-315`, `src/modules/outbound/application/outbound-authz.integration.test.ts:106-114`, `CONTEXT.md` (inspected 2027-01-01) | Resolved with owner (Q6): grant `warehouse_manager` full order prep (`create`/`edit`/`delete`/`allocate`) and keep `★ VIP` strictly `warehouse_manager`-only at creation and in table toggle |
| Blocks A, B, and G require backend/port contracts beyond the 3 DB columns (`ActiveWorkProviderPort` array refactor, read-side blocker pre-checks, Ledger date-range + `inventory_auditor`-safe CSV export); Sandbox tests assert `>= 2` `Base UoM` families for `ABC Classification` | `source-verified` (independent `devils-advocate` #3) | `src/modules/warehouses/domain/active-work-port.ts:3-22`, `src/instrumentation.ts:207-249`, `src/modules/catalog/application/partners-use-cases.ts:183-205`, `src/modules/inventory/infrastructure/inventory-query-repository.ts:420-499`, `src/modules/sandbox/domain/baseline-builder.test.ts:116-118` (inspected 2027-01-01) | Resolved with owner (Q7): budgeted explicitly into Step 14 (`ActiveWorkProviderPort`), Step 15 (pre-checks, auditor-safe CSV export, priority reorder), and Step 16 (`>= 2` `Base UoM` families in electronics catalog) |

## 7. Recommendation

- **Chosen direction (`owner-accepted`, Q1–Q7):** Decompose Blocks A–L into **3 sequential roadmap steps** (Steps 14–16) in living `docs/roadmap.md` while keeping historical `docs/idea-brief.md` untouched:
  1. **Step 14 — Global UX Patterns, Workspace Shell, Role Dashboards & Barcode Label Printing (Blocks A, B, C, F):** Unified filter bars, `<select>` truncation, disabled fields, numeric inputs/textareas, edit-modal dirty states, modal geometry/scrollbars, compact icon-only action columns, local-browser-timezone `dd.mm.yyyy` timestamps (`UTC` tooltip only), Header/Sidebar height alignment & warehouse name relocation, refactored multi-role localized `ActiveWorkProviderPort` banner, `/settings` preservation on warehouse switch (`+ Create warehouse` by account quota, metadata edit `system_administrator`-only), upgraded 9-role dashboards with `9s` text removed, and 820px 2-column Barcode Label Printing with 0-selected state and quick print.
  2. **Step 15 — Operational Modules, Targeted Schema & RBAC Upgrades (Blocks D, E, G, H, I, J, K):** Paired SQL migrations adding `partners.tax_id`, `partners.delivery_note`, and `outbound_orders.desired_ship_date`; `warehouse_manager` full outbound order preparation with preserved Supervisor-only VIP; read-side confirmation modal pre-checks; Topology/Bin modals & detail page overhaul; SKU Catalog/Categories/Packaging/Partners overhaul with type-narrowing protection; persistent Tabs for Stock Balances/Ledger/Putaway Rules + Ledger date-range filter & `inventory_auditor`-safe CSV export + Putaway Rule priority reorder + FEFO/Manual Adjustment modal fixes; Inbound ASN & Dock Receiving polish; Outbound Orders, 3-step auto-focused Picking Terminal & Supervisor Exception Resolution polish; prioritized Task Queue; and persistent Tabs + enriched Cycle Counts views.
  3. **Step 16 — Clean-Start Ukrainian Demo Warehouse Seed Redesign (Block L):** Zero pre-claimed `in_progress` tasks, empty user cart, zero blocking bin collisions, independent open queues for every operational role with realistic varied multi-line documents (~2 / ~8 / ~15 lines), a 3-month historical ledger for Analytics, universal Ukrainian market brands & real electronics SKUs (spanning `>= 2` `Base UoM` families for `ABC Classification`), and locale-aware (`uk`/`en`) zone/category/campaign names.
- **Observable intended result:** Every workspace screen, modal, table, dashboard, and label print flow follows one consistent bilingual (`uk`/`en`) UX standard with local-timezone timestamps; `warehouse_manager` can prepare and VIP-prioritize outbound orders end-to-end while invited non-admins can still create their own Custom Warehouse; and launching or resetting the Demo Warehouse lands evaluators in a clean, unblocked, realistic Ukrainian electronics warehouse with ready multi-line queues for all 9 roles and populated 3-month Analytics.
- **Major tradeoff:** Splitting into 3 sequential roadmap steps adds 2 extra SDD spec/design/review cycles compared to a single monolithic feature, in exchange for isolated blast radius, cleaner PR reviews, explicit backend-contract staging, and decoupled Sandbox Seed verification.
- **Rejected credible alternatives:**
  1. *Single unified feature covering all 12 blocks A–L (`rejected by owner`, Q1):* Fewer SDD stage transitions, but excessive PR/regression blast radius across all 11 modules plus DB migrations and Sandbox Seed simultaneously.
  2. *Two-step split (UX A–K in one step + Sandbox Seed L separately) (`rejected by owner`, Q1, Q7):* Keeps Sandbox isolated, but leaves A–K as an oversized cross-cutting step mixing global shell/component refactors with 7 operational modules and DB migrations.
  3. *UI-only polish without PostgreSQL migrations (`rejected by owner`, Q2):* Avoids migrations, but drops requested Partner Tax ID / delivery note and Outbound Order shipping deadline functionality.
- **Outcome:** `ready-for-roadmap`
- **Next action:** Run `/sdd-roadmap` to add Steps 14–16 (with their dependency graph and wave boundaries) to `docs/roadmap.md`, then proceed to `/sdd-specify` for Step 14.

## 8. Open questions

None identified. All consequential scope, schema, RBAC, and Sandbox Seed decisions were confirmed by the owner in Q1–Q7; detailed screen-level acceptance criteria, exact SQL column constraints, and component APIs belong to `/sdd-specify` and `/sdd-design` for each roadmap step.
