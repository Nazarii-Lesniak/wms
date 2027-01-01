---
status: Draft
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2027-01-01"
feature_size: "L"
---

# Spec — global-ux-shell-dashboards-labels

> **Glossary:** [CONTEXT](../../../CONTEXT.md)
> **Source brief:** [idea-brief](../ux-audit-and-sandbox-overhaul/idea-brief.md) (Blocks A, B, C, F)
> **Reference module / docs / channels used:** `src/shared/ui/*`, `src/shared/labels/label-print-dialog.tsx`, `src/modules/warehouses/domain/active-work-port.ts`, `src/modules/warehouses/presentation/warehouse-settings-client.tsx`, `src/modules/analytics/domain/types.ts`, `src/instrumentation.ts`, `docs/design-system.md`.

## 1. Context

A full screen-by-screen audit of the live bilingual (`uk`/`en`) warehouse workspace revealed recurring ergonomic friction across shared controls, navigation chrome, operational dashboards, and barcode label printing. Evaluators and warehouse floor teams currently encounter inconsistent filter bars, truncated dropdowns, misaligned numeric fields, edit dialogs that allow no-op saves, raw technical timestamps (`UTC` badges) and polling notices (`9s`), a single-item English-only cross-role unfinished-work banner exposing raw internal identifiers, management dashboards showing dense slash-separated counters instead of actionable funnels, floor-role dashboards lacking direct scan entry and queues, and a cramped single-column label-printing dialog with broken zero-selection and barcode-text rendering.

This feature is Step 14 (Wave 7) in the living roadmap, immediately following the completed MVP and Step 13 shell/glossary overhaul. Establishing consistent global UI ergonomics, the refactored multi-role active-work banner, role-adapted Overview dashboards, and the upgraded barcode label-printing dialog first creates the shared foundation that Step 15 (operational modules UX, schema & RBAC) and Step 16 (clean-start Ukrainian Demo Warehouse seed) depend on.

The committed approach is to standardize shared form, filter, confirmation, table-action, and local-timezone display behaviors across the workspace, upgrade the workspace header/sidebar alignment and multi-role `Active Task/Cart Banner`, enrich all nine role views on the Operational Overview while preserving `Inventory Auditor` secrecy, and rebuild Barcode Label Printing into a wide two-column layout with deterministic zero-selected handling and direct print support.

Traceability: grounded in owner-accepted decisions Q1–Q7 in [idea-brief.md](../ux-audit-and-sandbox-overhaul/idea-brief.md) (including independent `devils-advocate` resolutions keeping account-level `+ Create warehouse` quota-based in Warehouse Settings and budgeting multi-role active-work resolution in Step 14) and aligned with the Industrial Slate + Cobalt design canon in [design-system.md](../../design-system.md).

## 2. Goals

- Establish one consistent, bilingual (`uk`/`en`) interaction standard for filter bars, selects, disabled/numeric fields, edit dirty-state gating, destructive confirmation safeguards, compact table actions, and local-timezone timestamps across all workspace screens.
- Eliminate navigation and cross-role recovery friction through an aligned Header/Sidebar shell, Settings-preserving warehouse switching, quota-safe warehouse creation, and a localized multi-role `Active Task/Cart Banner`.
- Turn the Operational Overview and Barcode Label Printing into fast, action-ready floor tools tailored to all nine operational roles without leaking technical jargon or violating `Inventory Auditor` blind-count secrecy.

## 3. Non-goals

- **No database schema migrations or operational-module screen rewrites (Blocks D, E, G, H, I, J, K):** Those belong to Step 15 (`operational-modules-ux-schema-rbac`) so this step stays focused on shared primitives, workspace chrome, dashboards, and label printing.
- **No Demo Warehouse seed data overhaul (Block L):** Clean-start Ukrainian electronics seeding and multi-line document generation belong to Step 16 (`sandbox-ukrainian-clean-seed`).
- **No restoration of per-warehouse timezone storage:** Server and ledger storage stay in coordinated universal time; only client-side rendering formats timestamps into the browser's local timezone with the universal timestamp in a hover tooltip.
- **No changes to core ACID inventory invariants, Free-tier numeric quotas, or Danger Zone confirmation compactness:** Existing ledger integrity, quota ceilings, and Step 13's compact Settings/Danger Zone dialog remain intact.

## 4. User stories

### US-01: Standardize global form, filter, modal, and local-time ergonomics
**As an** Account Holder operating in any active role
**I want** consistent single-row filter bars, non-overlapping dropdowns, clean disabled/numeric inputs, dirty-state edit modals, compact table actions, and browser-local timestamps (`dd.mm.yyyy`) with exact universal time in hover tooltips
**So that** dense warehouse screens feel predictable, readable, and free of accidental no-op saves across both Ukrainian and English locales.

### US-02: Safeguard destructive confirmations with pre-checks and clear consequences
**As a** System Administrator, Warehouse Manager / Supervisor, or WMS Operator / Dispatcher
**I want** operational deactivation and permanent-deletion confirmation dialogs to state the entity identifier, consequences, and safe alternative, focus Cancel on permanent delete, and immediately block destructive submission when a pre-check blocker exists
**So that** accidental or invalid deletions are prevented before any mutation is attempted.

### US-03: Align workspace header, sidebar navigation, and active-section state
**As an** Account Holder operating in any active role
**I want** the sidebar logo area to match the header height, the current warehouse name positioned at the left of the header with a wider centered Command Palette and right-aligned Role Switcher, and clear accent highlighting on the active sidebar section (including nested pages)
**So that** I always know which warehouse, section, and role I am operating in without visual clutter.

### US-04: Recover unfinished work across multiple roles via a localized banner
**As a** Picker / Storekeeper or Inventory Auditor switching operational roles
**I want** the Active Task/Cart Banner to display localized descriptions with human-readable bin addresses or order numbers for every role that has unfinished work (both in-progress tasks and non-empty virtual carts)
**So that** I can switch directly back to any unfinished task or cart in one click without decoding raw internal identifiers.

### US-05: Switch warehouses within Settings and create warehouses by account quota
**As an** Account Holder or System Administrator in Warehouse Settings
**I want** switching warehouses from Warehouse Settings to keep me on the selected warehouse's Settings screen, warehouse name/address editing restricted to System Administrator, and creating a new Custom Warehouse available within my account quota
**So that** multi-warehouse management stays seamless while invited non-administrators and Demo Warehouse evaluators are never locked out of creating their own Free-tier warehouse.

### US-06: Monitor shift operations via management funnels, activity summary, and KPI links
**As a** System Administrator or Warehouse Manager / Supervisor on the Operational Overview
**I want** a clean warehouse context header with live relative refresh status (free of technical nine-second polling notes), clickable Inbound and Outbound stage funnels, threshold-highlighted exception indicators, a shift activity summary, and six clickable KPI cards (including occupied bin ratio and percentage)
**So that** I can spot bottlenecks at a glance and drill directly into the relevant filtered worklists.

### US-07: Start floor execution directly from role-adapted Overview dashboards
**As a** WMS Operator / Dispatcher, Receiver, Picker / Storekeeper, Checker, Packer, Loader / Shipper, or Inventory Auditor
**I want** my Operational Overview tailored to my floor role—single primary CTA for operator and picker, symmetric four-column picker metrics, instant scan entry plus next-five orders queue for checker/packer/loader, and clickable recount counters with strict blind-count secrecy for Inventory Auditor
**So that** I can start my next floor action immediately from the home screen without exposing restricted audit data.

### US-08: Print accurate barcode labels in a two-column dialog with safe zero-selection
**As a** Receiver, WMS Operator / Dispatcher, Packer, or System Administrator
**I want** a wide two-column Barcode Label Printing dialog without double scrolling, deterministic pre-selection vs zero-selected empty state, full readable entity code and name plus human-readable barcode text in both preview and PDF, and adjacent PDF download and direct print actions
**So that** every printed label scans reliably and is immediately readable on the warehouse floor.

## 5. Acceptance criteria

### AC-01 (US-01) — happy path
**Given** an Account Holder views any workspace list, form, or edit modal in Ukrainian or English
**When** the Account Holder uses the filter bar, dropdown selectors, numeric/text inputs, or timestamp columns
**Then** the filter bar renders search and selectors on one row and reveals the reset control only when a filter or query is active, dropdown text truncates with ellipsis without overlapping its chevron, disabled inputs and selects share one muted non-interactive style with no active chevron (or a lock indicator), numeric fields hide browser spinners and display inline unit suffixes (`kg`, `cm`, `pcs`), modal textareas disable manual resizing, edit modal titles include the entity code, table action columns use compact icon-only controls with tooltips (showing `View →` or `—` on closed, cancelled, or completed rows), and timestamps display in the browser's local timezone across two lines (`dd.mm.yyyy` above `HH:mm`) with the exact coordinated universal timestamp in a hover tooltip and no `UTC` header badge.

### AC-02 (US-01) — error
**Given** an Account Holder opens an edit modal for an existing entity
**When** no field values have changed from the initial state or a required field marked with `*` is empty
**Then** the Save action remains disabled (and any invalid submission is blocked with a plain-language localized validation message) so empty or unchanged updates are never submitted.

### AC-03 (US-02) — domain invariant
**Given** a System Administrator, Warehouse Manager / Supervisor, or WMS Operator / Dispatcher opens an operational deactivation or permanent-deletion confirmation dialog
**When** the dialog renders—including when a pre-check reports a domain blocker such as remaining stock, active tasks, or operational history
**Then** the dialog title names the action and entity identifier, the body explains consequences and the safe deactivation alternative, permanent-delete dialogs focus Cancel initially (while preserving the compact Settings Danger Zone dialog without a duplicate Cancel button), and any active blocker immediately displays a warning banner, disables the destructive confirmation button, and offers deactivation instead where applicable.

### AC-04 (US-03) — happy path
**Given** an Account Holder is signed into any workspace screen (including Cycle Counts or nested detail pages)
**When** the workspace shell renders on desktop
**Then** the sidebar logo container matches the header height, the current warehouse name appears at the left of the header (`Warehouse: <Name>`), the Command Palette trigger is wider and centered, the Role Switcher sits on the right, and the active navigation item in the sidebar is highlighted with the accent style.

### AC-05 (US-04) — cross-context
**Given** an Account Holder holds an in-progress floor task in one operational role (such as a Blind Recount Task as Inventory Auditor) and/or stock in their virtual cart in another operational role (such as Picker / Storekeeper)
**When** the Account Holder switches to a different active role in the same warehouse
**Then** the system displays a localized Active Task/Cart Banner naming each affected role and its human-readable bin address or order identifier (never raw system identifiers or untranslated English strings), and when two or more roles hold unfinished work it lists every affected role as a direct one-click switch-and-resume control.

### AC-06 (US-05) — authorization
**Given** an Account Holder opens Warehouse Settings in a warehouse they can access
**When** the Account Holder switches to another accessible warehouse, attempts to edit warehouse metadata, or attempts to create a new Custom Warehouse
**Then** switching warehouses keeps the Account Holder on Warehouse Settings for the newly selected warehouse, editing warehouse name and address is permitted only while the active role is System Administrator (blocked for all other roles), and creating a new Custom Warehouse remains available to any Account Holder whose owned Custom Warehouse count is below their plan quota while blocking creation with a plain-language quota message once the quota is reached.

### AC-07 (US-06) — happy path
**Given** an Account Holder with active role System Administrator or Warehouse Manager / Supervisor opens the Operational Overview
**When** the overview data loads or refreshes
**Then** the header displays the warehouse context without a duplicate role badge beneath the role selector and shows a compact live status (`Online` with relative update time) plus a manual refresh icon with zero mentions of a nine-second polling interval anywhere in either locale; Inbound and Outbound document progress render as clickable stage funnels instead of slash-separated counts; exception indicators highlight in amber or red only when above zero; the active tasks panel summarizes shift activity (active floor workers, active carts, active tasks); and all six KPI cards (with Occupied Bins showing filled over total and percentage) act as clickable links to the corresponding filtered lists.

### AC-08 (US-07) — happy path
**Given** an Account Holder switches to a floor operational role on the Operational Overview
**When** the overview renders for that role
**Then** WMS Operator / Dispatcher and Picker / Storekeeper each see a single primary action button with secondary neighbors (and four symmetrical metric cards in one desktop row for Picker / Storekeeper); Checker, Packer, and Loader / Shipper each see an instant scan input that navigates directly to the matched order's verification, packing, or shipping screen plus a queue table of the next five eligible orders (or an empty state with completed-today count); and Inventory Auditor sees clickable recount counters, a primary button to open the recount queue, and active task context without an orphan heading.

### AC-09 (US-07) — error
**Given** an Account Holder with active role Checker, Packer, or Loader / Shipper is on the Operational Overview
**When** they scan or submit an unrecognized barcode or an order identifier that is not eligible for their current operational stage
**Then** the system keeps the actor on the Operational Overview and displays a clear localized plain-language error message beneath the instant scan input.

### AC-10 (US-07) — authorization
**Given** an Account Holder switches their active role to Inventory Auditor
**When** the Operational Overview loads or refreshes
**Then** the system enforces blind-count secrecy by redacting expected stock quantities, expected SKU lists, pending Discrepancy Adjustment counts, and Short-Pick variance hints across every card, counter, and assigned-bin display.

### AC-11 (US-08) — happy path
**Given** an authorized Receiver, WMS Operator / Dispatcher, Packer, or System Administrator opens Barcode Label Printing from a specific SKU, Bin, or table row
**When** the dialog renders and the actor previews, downloads, or prints labels
**Then** the dialog renders in a wide two-column layout without double scrollbars with that item pre-selected (`Selected: 1`), the left column shows clean filters, `Expiry date` (`dd.mm.yyyy`), 8–10 unclipped rows, `Select all`, and `Selected: X / 50`, the right column displays printer/copy controls and a live preview showing bold entity code, full name in 1–2 lines, barcode graphic, human-readable barcode text below, and optional batch/expiry details matching the generated PDF, and both the high-contrast `Download PDF (selected: N)` button and adjacent direct `Print` button are enabled.

### AC-12 (US-08) — domain invariant
**Given** an authorized actor opens Barcode Label Printing as a general list tool or unchecks all selected items
**When** zero items are selected (or when the actor attempts to exceed the 50-label sheet maximum)
**Then** at zero selected items the preview displays a localized prompt instructing the actor to check SKUs or bins and both PDF download and direct print buttons remain disabled, and any request exceeding 50 labels is blocked with a plain-language localized message explaining the limit.

## 6. Non-functional requirements

| Aspect | Target | Measurement |
|---|---|---|
| Latency p95 Operational Overview load | ≤ 300 ms | Integration benchmark / server timing |
| Latency p95 Overview instant-scan lookup | ≤ 250 ms | Integration test / server timing |
| Latency p95 multi-role Active Task/Cart resolution | ≤ 150 ms | Workspace layout server timing |
| Client-side PDF generation (up to 50 labels) | ≤ 800 ms | Unit/browser timing test |
| Layout stability & responsive accessibility | CLS ≤ 0.1; touch targets ≥ 44 px; WCAG 2.1 AA contrast (`≥ 4.5:1` text / `≥ 3:1` UI) | Automated contrast test & Playwright desktop/mobile E2E |
| Idle & visibility polling safety | 90 s idle pause + hidden-tab pause preserved (0 background requests while idle/hidden) | Polling unit tests |

## 6.1 Security / privacy

- **Data classification:** Internal — operational warehouse metadata, task/order references, and shift activity counts (no payment card data or government personal identifiers).
- **Personal data touched:** None added — displays existing authenticated member display names and active roles strictly within warehouses where the caller holds an active membership.
- **AuthZ/AuthN impact:** Active warehouse membership and active operational role are enforced server-side on every Operational Overview read, instant-scan lookup, multi-role active-work lookup, and Warehouse Settings mutation; `Inventory Auditor` blind-count secrecy redaction is enforced server-side on all overview payloads; warehouse metadata edits remain restricted to `System Administrator`; `+ Create warehouse` enforces the `Account Holder`'s Free-tier owned-warehouse cap (`< 1`).
- **Abuse cases:**
  - *Cross-tenant instant-scan or active-work probe:* All lookups are scoped strictly to the authenticated `Account Holder`'s active warehouse; identifiers from other warehouses are hidden as not found.
  - *Blind-count secrecy leak on Overview:* When the active role is `Inventory Auditor`, expected stock balances, SKU lists, pending Discrepancy Adjustment counts, and Short-Pick variance hints are redacted server-side before returning the overview payload.
  - *Unauthorized metadata edit or warehouse quota bypass:* Non-administrators attempting to edit warehouse name or address are denied; Account Holders at their owned-warehouse limit attempting to create another Custom Warehouse are blocked with a plain-language quota message.
  - *Label-printing resource exhaustion:* PDF generation runs strictly client-side and enforces the hard 50-label-per-sheet cap, preventing server CPU abuse.
- **Security review:** Required — touches cross-module `ActiveWorkProviderPort`, `Inventory Auditor` secrecy redaction on expanded Overview projections, and Warehouse Settings role/quota boundaries (verified during `design` and `review`).

## 7. Metrics / KPIs

- **Elimination of legacy polling notices, `UTC` header badges, and raw system IDs in UI** — baseline: `9s` polling copy, `UTC` header badges, and raw English/UUID active-work strings present across workspace screens; target: `0` occurrences across `uk` and `en` locales and automated UI tests at Step 14 ship.
- **Role-adapted Operational Overview actionability** — baseline: `0` clickable stage funnels, `0` clickable KPI drill-downs, and `0` inline scan inputs on Checker/Packer/Loader dashboards; target: `100%` of management funnels and 6 KPI cards clickable and `100%` of Checker, Packer, and Loader dashboards supporting instant scan + top-5 queue at Step 14 ship.
- **Barcode label scannability and zero-selected safety** — baseline: single-column scrolling dialog with missing human-readable barcode text and ambiguous 0-selected state; target: `100%` of Code128/QR previews and generated PDFs rendering bold code, unwrapped 1–2 line name, and human-readable barcode text, with `100%` disabled download/print actions at 0 selected in automated tests at Step 14 ship.

## 8. Open questions

<!-- N/A: All consequential scope, RBAC, instant-scan, and confirmation-dialog decisions for Step 14 were resolved with the owner in docs/features/ux-audit-and-sandbox-overhaul/idea-brief.md (Q1–Q7) and during /sdd-specify validation. -->
