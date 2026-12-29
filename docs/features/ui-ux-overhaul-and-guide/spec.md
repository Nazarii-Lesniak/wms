---
status: Draft
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-12-29"
feature_size: "L"
---

# Spec — ui-ux-overhaul-and-guide

> **Glossary:** [CONTEXT](../../../CONTEXT.md)
> **Reference module / docs / channels used:** [idea-brief.md](./idea-brief.md), [architecture-map.md](../../architecture-map.md), [design-system.md](../../design-system.md), [auth-warehouses-shell/spec.md](../auth-warehouses-shell/spec.md), [landing-pricing-brand/spec.md](../landing-pricing-brand/spec.md), [cycle-counts-audit/spec.md](../cycle-counts-audit/spec.md), `src/shared/ui/*`, `src/modules/{auth,warehouses,topology,inventory}/presentation/*`, `messages/{uk,en}/*`

## 1. Context

`RackLoop` has shipped its complete operational core—multi-tenant warehouses, nine fixed operational roles, five-level bin topology, SKU catalog, three-counter inventory ledger, inbound receiving, outbound fulfillment, blind cycle counts, resettable `Sandbox Warehouse`, management analytics, and bilingual (`uk` default, `en`) public product pages. However, hands-on visual inspection of the live application by the owner surfaced accumulated interface, layout, navigation, and onboarding friction affecting both `Public Visitor` evaluators and everyday warehouse operators (`System Administrator`, `Warehouse Manager / Supervisor`, `WMS Operator / Dispatcher`, and floor roles). Authentication screens lack a back-to-home affordance, feel oversized, ask for display-name fields upfront without password confirmation or input placeholders, and flash a full-page loading skeleton when switching languages. Public marketing bands duplicate registration actions, and the simulated paid-plan dialog forces an unnecessary two-step modal flow with misaligned alert icons and redundant cancel controls. Inside the workspace, Account Settings renders outside the main workspace shell in a standalone card style, the sidebar and main page scroll together instead of independently, theme/language/warehouse controls clutter the top header and rail, modal action footers and multi-column inputs misalign when labels wrap, dropdown menus truncate labels, Topology zone cards and row actions wrap awkwardly, Inventory toolbars crowd the heading, per-warehouse timezone configuration adds unused operational noise, and new evaluators have no in-app bilingual `WMS Glossary` or role-adapted `System Guide` to learn the complete system from scratch.

This overhaul runs immediately after the functional MVP, domain-scoped locale split (Step 11), and portfolio polish (Step 12) reached `shipped` status. Addressing every visual regression, ergonomics gap, and in-app self-onboarding barrier now—as Step 13 on the living roadmap—turns a functionally complete warehouse platform into a cohesive, self-explanatory product before broader evaluation and daily use.

The committed approach executes five coordinated product upgrades inside one unified feature (`ui-ux-overhaul-and-guide`, reusing the owner-confirmed decisions and independent failure-mode critique in [idea-brief.md](./idea-brief.md) `§5`–`§7`): (1) streamline authentication and public conversion surfaces with a back-to-home arrow with hover feedback, a ~20% more compact form footprint, three-field password registration (`Email`, `Password`, `Confirm Password`) with automatic unique username and display-name generation editable exclusively in Account Settings, localized placeholders, flicker-free language switching on authentication screens, deduplicated public calls-to-action following SaaS conventions, interactive hover and smooth transition polish, and a single-step simulated upgrade dialog with vertically centered alert iconography and a single full-width primary call-to-action; (2) retire per-warehouse timezone configuration completely across user interfaces, operational workflows, and persisted data (standardizing calendar-day analytics and batch-expiry stock-safety cutoffs to UTC and cleaning demo-reset copy), integrate Account Settings directly inside the workspace shell using structured sectioned cards with relocated theme and language switchers (retaining a standalone fallback with an onboarding return path strictly for zero-warehouse accounts), and align Warehouse Settings to the same sectioned card pattern while unconditionally exposing the relocated Warehouse Switcher card to all nine roles and scoping cancel-button removal strictly to Settings and `Danger Zone` confirmation dialogs; (3) upgrade workspace shell ergonomics with independent viewport scrolling for sidebar navigation and page content, a bottom-pinned user footer displaying the user's owner or role context badge beneath their name, a hidden native sidebar scrollbar paired with subtle top and bottom overflow fade cues, modern collapse/expand interactions (collapse icon opposite logo when expanded, expand icon on logo hover when collapsed, single-click resize-border collapse, click-on-empty-rail expand, icon-only collapsed Account Settings, default-collapsed persisted navigation groups, auto-closing collapsed rail popovers), a right-aligned header `Role Switcher`, `Online` / `Offline` polling indicators in both languages, and a viewport-centered command palette with automatic scroll-into-view keyboard navigation; (4) resolve cross-screen layout defects across modal bottom-pinned footers, multi-column wrapped-label input alignment, non-truncating dropdowns, alphabetical two-column equal-width clickable Topology zone cards with left-aligned table columns and icon-only row actions, and Inventory action placement plus non-wrapping filter controls; and (5) rename the recount queue labels to clearer bilingual wording (`Черга перерахунків` / `Контрольний перерахунок`, English `Recount Queue` / `Stock Recount`) while launching an in-app searchable two-column `WMS Glossary` under Administration (accessible to all nine roles) linked to an end-to-end A-to-Z `System Guide` dynamically scoped to the actor's active role.

Traceability: reuses owner-accepted decisions (`Q1`–`Q7`), verbatim scope, and source-verified findings from [idea-brief.md](./idea-brief.md) (`§1`–`§7`), respects responsive-both mobile/desktop parity, touch-target minimums, WCAG 2.1 AA contrast, and component reuse rules in [design-system.md](../../design-system.md), preserves core authentication identity-isolation, multi-tenant role boundaries, blind-count secrecy, and simulated-upgrade honesty invariants from [auth-warehouses-shell/spec.md](../auth-warehouses-shell/spec.md), [landing-pricing-brand/spec.md](../landing-pricing-brand/spec.md), and [cycle-counts-audit/spec.md](../cycle-counts-audit/spec.md), and defers all concrete architectural, migration, and styling implementations to downstream `design`, `data-model`, and `screens` stages.

## 2. Goals

- Deliver frictionless, cohesive public, authentication, and workspace navigation ergonomics in both Ukrainian (`uk`, default) and English (`en`), eliminating duplicate calls-to-action, language-switch flicker on authentication screens, coupled sidebar/page scrolling, cramped headers, and awkward modal or table wrapping.
- Unify Account Settings and Warehouse Settings into an integrated, sectioned card experience inside the workspace shell while removing unused per-warehouse timezone configuration cleanly across every operational workflow and storage layer.
- Enable any authenticated `Account Holder` evaluator or warehouse team member to understand every domain concept and run the entire warehouse workflow from zero to task completion directly inside the application through a searchable bilingual `WMS Glossary` and role-filtered `System Guide`.

## 3. Non-goals

- Changing core inventory ledger reconciliation invariants, concurrency locking rules, Free-tier numeric quotas (`1` owned `Custom Warehouse`, `5` `Seat`s, `100` active `Bin`s, `200` `SKU`s), or the zero-cost hosting envelope — excluded because this initiative addresses interface polish, settings simplification, and in-app guidance rather than core accounting or billing capacity (`idea-brief.md` `§5`).
- Introducing real payment checkout, billing forms, or a second confirmation step inside the simulated pricing dialog — excluded because paid upgrades remain a non-mutating concept preview and the owner explicitly cut the second modal step (`idea-brief.md` `§5`, `Q3`).
- Preserving per-warehouse timezone storage or dual local/UTC date handling behind a hidden setting — excluded because the owner explicitly chose full timezone removal with uniform UTC semantics across all seven consuming workflows to eliminate dead configuration baggage (`idea-brief.md` `§5`, `Q4`, `Q7`).
- Removing the `Cancel` button from operational floor or mobile confirmation dialogs across inbound, outbound, topology, catalog, inventory, or sandbox workflows — excluded to protect high-stakes floor and mobile touch-sheet safety; cancel-button removal applies strictly to the pricing upgrade preview modal and Settings / `Danger Zone` confirmation dialogs (`idea-brief.md` `§5`, `Q7`).
- Building an external CMS, user-editable wiki, or video tutorial platform for documentation — excluded so the `WMS Glossary` and `System Guide` stay tightly synchronized with live application behavior, bilingual locale parity, and zero additional infrastructure cost.

## 4. User stories

### US-01: Register and Sign In Cleanly

**As a** Public Visitor
**I want** to register with strictly three fields (email, password, and password confirmation) with localized placeholders, a compact form footprint, automatic unique username and display-name generation, a hover-responsive back-to-home arrow next to the logo, and flicker-free language switching on authentication screens, or sign in using email or username and password or Google sign-in
**So that** creating an account or signing in feels fast, clean, and free of distracting reload flashes or premature profile fields.

### US-02: Evaluate Public Pages and Upgrade Preview

**As a** Public Visitor or Account Holder
**I want** uncluttered public landing, product overview, and pricing pages with deduplicated calls-to-action, consistent hover effects and smooth transitions on interactive elements, and a single-step simulated upgrade dialog (with a vertically centered alert icon, no redundant cancel button, and one full-width primary action)
**So that** exploring product capabilities, comparing plans, and starting a free account feels clear, honest, and aligned with modern SaaS conventions.

### US-03: Manage Account and Warehouse Settings

**As an** Account Holder, Warehouse Owner, System Administrator, Warehouse Manager / Supervisor, WMS Operator / Dispatcher, Receiver, Picker / Storekeeper, Checker, Packer, Loader / Shipper, or Inventory Auditor
**I want** Account Settings embedded inside the workspace shell using structured sectioned cards (holding display name, username, password management, Google sign-in linking, and relocated theme and language switchers without a redundant go-to-workspace button, while zero-warehouse accounts keep a standalone fallback with a return link to onboarding), Warehouse Settings styled in matching sectioned cards for warehouse name and optional address with per-warehouse timezone removed completely (standardizing operational date cutoffs to UTC and cleaning demo-reset copy), the relocated Warehouse Switcher card visible unconditionally to all nine roles, and clean Settings and `Danger Zone` confirmation dialogs with vertically centered alert icons and touch-safe close buttons
**So that** personal preferences, warehouse switching, and warehouse administration live in uniform, predictable screens with zero unused timezone configuration.

### US-04: Navigate Workspace Shell and Command Palette

**As a** Warehouse Owner, System Administrator, Warehouse Manager / Supervisor, WMS Operator / Dispatcher, Receiver, Picker / Storekeeper, Checker, Packer, Loader / Shipper, or Inventory Auditor
**I want** independent viewport scrolling for the sidebar navigation and main page content, a bottom-pinned user footer showing my owner or role context badge beneath my name, a hidden native sidebar scrollbar paired with subtle top and bottom overflow fade indicators, ergonomic sidebar collapse and expand controls (collapse button opposite the logo when expanded, expand icon on logo hover when collapsed, single-click resize-border collapse, empty-rail click expand, icon-only collapsed Account Settings, default-collapsed persisted navigation groups, and auto-closing rail popovers on selection), a right-aligned header `Role Switcher`, `Online` / `Offline` polling indicators in both languages, and a viewport-centered command palette whose arrow-key navigation scrolls off-screen items into view
**So that** daily warehouse operations stay comfortable on desktop and mobile without scroll interference, stuck popovers, or cramped headers.

### US-05: Use Aligned Modals, Dropdowns, Topology, and Inventory

**As a** System Administrator, Warehouse Manager / Supervisor, WMS Operator / Dispatcher, Receiver, Picker / Storekeeper, Checker, Packer, Loader / Shipper, or Inventory Auditor
**I want** entity creation and edit modals with bottom-pinned action footers and vertically aligned multi-column inputs even when labels wrap, dropdown controls that never truncate text prematurely, Topology `Zone` cards arranged alphabetically in two equal-width clickable columns that filter the `Bin` table alongside left-aligned table columns and icon-only row actions, and Inventory action buttons positioned beneath the page description alongside a non-wrapping unplaced-stock filter
**So that** dense forms and operational tables remain legible, aligned, and reliable in both Ukrainian and English.

### US-06: Look Up WMS Terms in Glossary

**As a** Warehouse Owner, System Administrator, Warehouse Manager / Supervisor, WMS Operator / Dispatcher, Receiver, Picker / Storekeeper, Checker, Packer, Loader / Shipper, or Inventory Auditor
**I want** clearer bilingual recount-queue terminology (`Черга перерахунків` / `Контрольний перерахунок`, English `Recount Queue` / `Stock Recount`) and a searchable two-column `WMS Glossary` screen (`Довідник` / `Glossary`) under Administration accessible to all nine operational roles, featuring a direct button to open the `System Guide`
**So that** I can instantly look up any warehouse term or operational rule without leaving the workspace.

### US-07: Follow Role-Scoped End-to-End System Guide

**As a** Warehouse Owner, System Administrator, Warehouse Manager / Supervisor, WMS Operator / Dispatcher, Receiver, Picker / Storekeeper, Checker, Packer, Loader / Shipper, or Inventory Auditor
**I want** an in-app bilingual `System Guide` (`Посібник` / `Guide`) linked from the `WMS Glossary` that walks through the complete operational flow grounded strictly in live system behavior—creating a warehouse, `Zone`, `Bin`, `SKU`, `ASN`, `Outbound Order`, role-specific tasks, and full task execution from start to finish—filtered dynamically strictly by my active operational role so floor roles see only their own responsibilities while active `System Administrator`, `Warehouse Manager / Supervisor`, and `WMS Operator / Dispatcher` sessions view the full guide (which a `Warehouse Owner` can always switch to via the `Role Switcher`)
**So that** evaluators and warehouse team members can master the system independently from scratch without irrelevant clutter.

## 5. Acceptance criteria

### AC-01 (US-01) — happy

**Given** a `Public Visitor` opens the sign-in or registration screen in Ukrainian (`uk`) or English (`en`)
**When** the visitor views the form, switches interface language, clicks the back-to-home arrow, or registers with email, password, and matching password confirmation
**Then** a left-arrow icon sits to the left of the `RackLoop` logo with a clear hover effect and returns the visitor to the public landing page, the form container renders approximately 20% more compactly in width and vertical padding on desktop than the prior full-width card (while remaining full-width with comfortable padding on mobile viewports), every input displays a localized sample placeholder appropriate to the active language, registration collects strictly three fields (email, password, and password confirmation) and automatically generates a unique username (normalized from the email prefix to lowercase letters, digits, and underscores within 3–30 characters, falling back to `user` when empty, with a numeric suffix on collision) and an initial display name from that sanitized prefix up to 32 characters (both editable exclusively inside Account Settings), sign-in continues accepting email or username case-insensitively alongside Google sign-in, and switching between Ukrainian and English on the sign-in or registration screen updates the screen cleanly without flashing an unaligned loading skeleton or breaking layout continuity (unsaved typed inputs may reset on locale navigation).

### AC-02 (US-01) — error

**Given** a `Public Visitor` is on the registration or sign-in screen in Ukrainian or English
**When** the visitor submits a malformed email address, a password shorter than 8 characters, a password confirmation that does not match the password, an already-registered email, or invalid sign-in credentials
**Then** the system blocks the request without creating a session or account and explains clearly beneath the offending input(s) in plain localized language what must be corrected, without exposing raw internal error codes or technical details.

### AC-03 (US-01) — domain invariant

**Given** an existing `Account Holder` already owns an automatically generated username matching a given email prefix, OR an email address is already registered under either an unverified password account or a Google sign-in account
**When** a second `Public Visitor` completes three-field password registration using a different email address that shares the same prefix, or attempts to mix Google sign-in and password registration on an existing email
**Then** the system guarantees a distinct, collision-free automatic username for the new password registration and records the account strictly as a credential password account (never misclassifying it as a Google sign-in account), while continuing to enforce bidirectional unverified-email identity isolation so Google sign-in never silently merges into an unverified password account and password registration is blocked on a Google-owned email with clear guidance to sign in via Google.

### AC-04 (US-02) — happy

**Given** a `Public Visitor` or `Account Holder` visits the public landing page, public product overview page, or public pricing page in Ukrainian or English
**When** the actor inspects navigation actions, hovers interactive elements, or opens the simulated paid-plan upgrade dialog on the pricing page
**Then** the public header retains `Sign in` and `Start for free` for guests (and shows a single workspace entry action for already-signed-in `Account Holder`s without repeating guest registration links), the landing page hero pairs `Start for free` with `Explore features` instead of repeating a second registration button, the bottom conversion band on the landing page displays a single primary `Start for free` call-to-action, interactive buttons, links, cards, and controls across public screens display clear hover feedback and smooth transitions (honoring reduced-motion preferences), and the pricing upgrade preview opens a single-step dialog (with the second confirmation step and redundant `Cancel` button removed) featuring a vertically centered information alert icon, a close button, and a full-width primary action navigating guests to free account creation (or signed-in `Account Holder`s to their active workspace, or to onboarding if they hold zero warehouses) while preserving the honest no-charge preview disclosure and never mutating enforced Free-tier quotas.

### AC-05 (US-03) — happy

**Given** an authenticated `Account Holder` holds an active `Seat` in at least one warehouse
**When** the `Account Holder` opens Account Settings from the sidebar footer or navigates to the standalone Account Settings address, updates their display name or username, changes or sets a password, links Google sign-in, or changes interface theme or language
**Then** the system renders Account Settings inside the active workspace shell (resolving the target warehouse deterministically when entered without warehouse context in order: last active warehouse -> owned `Custom Warehouse` -> first active `Seat` -> `Sandbox Warehouse` -> standalone fallback) using the same visual framing as operational dashboards and catalogs—removing the now-redundant go-to-workspace button—organized into structured sectioned cards (section heading, short description, input control, footer guidance, and right-aligned Save button) that include the relocated theme and language switchers (removed from the workspace top header while remaining in the public header on landing, product overview, and pricing pages), immediately refreshes the displayed user name in the sidebar footer after saving profile edits, and returns Google account-linking callbacks cleanly to the embedded workspace Account Settings screen while preserving any failure message across redirects.

### AC-06 (US-03) — cross-context

**Given** an authenticated `Account Holder` currently holds zero warehouse memberships (neither an owned `Custom Warehouse`, an invited `Seat`, nor a `Sandbox Warehouse`)
**When** the `Account Holder` opens Account Settings or returns from an external Google-linking attempt with an error notice
**Then** the system renders the standalone Account Settings screen cleanly (without redirecting into an infinite loop), preserves any error notice, and displays a clear return action back to the onboarding screen so the actor can create a `Custom Warehouse` or launch the `Sandbox Warehouse`.

### AC-07 (US-03) — happy

**Given** an authenticated `Account Holder`, `Warehouse Owner`, or `System Administrator` creates a warehouse during onboarding or manages an existing warehouse inside Warehouse Settings in Ukrainian or English
**When** the actor inspects onboarding, Warehouse Settings, `Sandbox Reset`, or the `Danger Zone` confirmation dialog
**Then** no per-warehouse timezone input, selector, label, or persisted setting appears anywhere in onboarding or Warehouse Settings, Warehouse Settings presents warehouse name and optional address in the same structured sectioned card layout as Account Settings, renders the relocated Warehouse Switcher card (switching active warehouses, launching or opening the `Sandbox Warehouse`, and initiating `Custom Warehouse` creation) directly inside Warehouse Settings, displays updated `Sandbox Reset` descriptions in both Ukrainian and English without referencing a 95-day window or a timezone, vertically centers the warning icon in `Danger Zone` alerts and modals using the same alignment pattern as the pricing dialog, and omits the redundant `Cancel` button strictly in Settings and `Danger Zone` confirmation dialogs while keeping a touch-safe (`>= 44 px`) close button that disables while a destructive submission is pending.

### AC-08 (US-03) — cross-context

**Given** per-warehouse timezone configuration has been retired across the platform while operational workflows continue processing expiry-tracked stock, analytics, and floor confirmations
**When** inbound receiving, inventory `FEFO / FIFO Allocation`, outbound picking, checking, packing, and shipping, cycle-count discrepancy expiry routing, analytical daily flow trends, or `Sandbox Warehouse` seeding evaluate calendar-day or batch-expiry cutoffs, OR when a floor worker opens an operational confirmation dialog outside Settings and `Danger Zone` (such as outbound, topology, catalog, inventory, or sandbox operational modals)
**Then** all seven operational modules evaluate calendar-day boundaries and batch-expiry stock-safety cutoffs deterministically in UTC with zero reliance on a per-warehouse timezone setting (displaying a clear UTC indicator on daily analytics and expiry views while keeping general operational event timestamps formatted in the user's browser-local time), and all operational floor confirmation dialogs outside Settings and `Danger Zone` retain their explicit `Cancel` button alongside the close button for mobile bottom-sheet safety.

### AC-09 (US-03) — authorization

**Given** an authenticated member works inside a `Sandbox Warehouse` (defaulting to `Warehouse Manager / Supervisor`) or holds any of the nine operational roles inside a `Custom Warehouse`
**When** the member opens Warehouse Settings and attempts to switch warehouses, edit warehouse name or optional address, trigger `Sandbox Reset`, or permanently delete the warehouse in the `Danger Zone`
**Then** Warehouse Settings is accessible from workspace navigation for all nine operational roles and the relocated Warehouse Switcher card renders unconditionally and works for all nine operational roles (showing all `Custom Warehouse`s where the actor holds an active `Seat`, plus opening an existing or launching a new solo `Sandbox Warehouse` and eligible `Custom Warehouse` creation), whereas warehouse name and optional address are editable strictly by `System Administrator` (rendered read-only for non-admin roles), `Sandbox Reset` is restricted strictly to and visible only for the `Sandbox Warehouse`'s `Warehouse Owner` (hidden for non-owners), permanent `Danger Zone` deletion is restricted strictly to and visible only for a `Custom Warehouse`'s `Warehouse Owner` (hidden for non-owners), and non-owner invited members retain access to leave a `Custom Warehouse`.

### AC-10 (US-04) — happy

**Given** an authenticated warehouse member works inside the workspace shell on desktop or mobile in Ukrainian or English
**When** the member scrolls long sidebar navigation or main page content, collapses or expands the desktop sidebar, interacts with navigation groups or collapsed icon-rail popovers, or inspects the header and sidebar footer
**Then** on desktop the sidebar navigation region and main page content scroll independently within the viewport without scrolling each other, the user profile block (showing the user's name, their context badge directly beneath the name—always `Warehouse Owner` for the warehouse's owner even when previewing another role via the `Role Switcher`, and the currently active role for non-owner members—Account Settings, and sign-out) stays pinned to the bottom of the sidebar while only the navigation region scrolls, the sidebar navigation list hides the native scrollbar and shows subtle top and bottom overflow fade indicators when items overflow, the expanded sidebar shows a collapse icon opposite the `RackLoop` logo and collapses on a single click of the resize border (while dragging still resizes width), the collapsed sidebar renders Account Settings as an icon-only button, reveals the expand-sidebar icon when hovering the logo, expands when clicking empty rail space between or outside items (while keeping item clicks interactive), and automatically closes any opened collapsed rail popover immediately upon selecting a navigation destination; all sidebar navigation groups start collapsed by default for a fresh browser profile, persist the user's open/closed group choices alongside collapsed and width state in browser-persistent storage across reloads and restarts, and automatically expand the parent group containing the currently active page upon direct navigation; in the top header, the `Role Switcher` aligns to the right edge and the live polling status indicator displays `Online` and `Offline` in both Ukrainian and English; and interactive navigation items, buttons, cards, and controls across workspace screens provide clear hover feedback and smooth transitions honoring reduced-motion preferences.

### AC-11 (US-04) — happy

**Given** an authenticated warehouse member opens the workspace command palette on desktop or mobile
**When** the dialog opens and the member navigates a scrollable list of entries using the Up and Down arrow keys or searches for the `WMS Glossary`, `System Guide`, or updated recount queue labels in Ukrainian or English
**Then** the command palette renders centered on the viewport, moving the active selection with the Up and Down arrow keys automatically scrolls any off-screen highlighted entry into view within the results container, and the palette lists the `WMS Glossary`, `System Guide`, and updated recount destinations strictly filtered for the currently active role while preserving scanner-input safety and `Inventory Auditor` blind-count secrecy.

### AC-12 (US-05) — happy

**Given** an authorized warehouse member opens entity creation or edit modals (such as `SKU`, `Bin`, or `Zone` dialogs), interacts with dropdown filter or form selectors, views the Topology screen, or views the Inventory screen in Ukrainian or English
**When** form labels wrap across lines, dropdown options contain long localized names, or the actor browses `Zone`s, `Bin`s, and stock balances
**Then** modal action buttons stay pinned to the bottom footer of the modal without floating mid-dialog, paired multi-column modal form inputs align horizontally regardless of label line wrapping, dropdown selectors display their selected value and options cleanly without premature text truncation on desktop (expanding to fit full option labels while clamping or wrapping cleanly within mobile viewports with zero horizontal overflow), Topology displays `Zone` cards sorted alphabetically by `Zone` code in two equal-width columns on tablet and desktop viewports (`>= 768 px`, stacking cleanly into a single column on mobile viewports `< 768 px`) where clicking a `Zone` card filters the `Bin` table to that single selected `Zone` synced with the zone filter selector (clicking another `Zone` card switches the active filter, and clicking the active `Zone` card again or resetting clears the filter), all Topology `Bin` table headers and cell values align to the left edge with icon-only action buttons carrying accessible labels and tooltips, Inventory displays `Stock Movement Ledger`, `Putaway Rules`, and `FEFO / FIFO Allocation` preview actions beneath the page description, and the unplaced-stock filter control (`Лише нерозміщені` / `Unplaced only`) renders cleanly without broken multi-line text wrapping.

### AC-13 (US-06) — happy

**Given** an authenticated warehouse member holding any of the nine operational roles navigates the workspace in Ukrainian or English
**When** the member views audit navigation, recount screens, command-palette items, or opens the `WMS Glossary` (`Довідник` / `Glossary`) under Administration and types a search query
**Then** all user-facing labels previously referring to blind recount queues display the clearer canonical wording («Черга перерахунків» / «Контрольний перерахунок» in Ukrainian and «Recount Queue» / «Stock Recount» in English) while preserving the underlying hidden-expected-balance rule and explaining it plainly in the glossary, and the `WMS Glossary` renders for all nine roles with a top search input that instantaneously filters case-insensitively across term titles, definitions, and canonical English acronyms (`ASN`, `FEFO`, `FIFO`, `SKU`) in both locales in a two-column reference layout on tablet and desktop viewports (`>= 768 px`, stacking cleanly into single-column cards on mobile viewports `< 768 px`, with term on the left and plain-language operational definition on the right covering all project WMS domain concepts in both languages) alongside a prominent button linking directly to the `System Guide`.

### AC-14 (US-06) — error

**Given** an authenticated warehouse member searches inside the `WMS Glossary`, OR bilingual localization verification runs during automated quality checks
**When** the member enters a search term matching zero glossary entries, OR any Ukrainian and English translation key, interpolation placeholder, glossary term, or guide section is missing or mismatched
**Then** the `WMS Glossary` displays a clear localized empty state explaining that no terms matched with a one-click reset action, and automated localization parity verification fails immediately while naming the exact mismatched domain and key so asymmetric copy cannot ship.

### AC-15 (US-07) — happy

**Given** an authenticated warehouse member whose currently active operational role in the `Role Switcher` is `System Administrator`, `Warehouse Manager / Supervisor`, or `WMS Operator / Dispatcher` opens the `System Guide` (`Посібник` / `Guide`) via the button inside the `WMS Glossary` or the command palette (without adding a separate sidebar item under Administration) in Ukrainian or English
**When** the page renders
**Then** the system displays the complete, structured, step-by-step A-to-Z operational manual grounded strictly in live application behavior—covering initial warehouse setup from scratch (creating a warehouse, `Zone`, `Bin`, `SKU`, `SKU Packaging`, `Partner`, `Putaway Rule`, `ASN`, `Outbound Order`, and `Cycle Count Campaign`), creating and assigning role-specific tasks, and executing every operational workflow end-to-end across all roles—so an evaluator or team lead can run the entire warehouse loop independently without external instructions.

### AC-16 (US-07) — authorization

**Given** an authenticated member operates inside an active warehouse under a floor role (`Receiver`, `Picker / Storekeeper`, `Checker`, `Packer`, `Loader / Shipper`, or `Inventory Auditor`), OR an `Account Holder` attempts to open the `WMS Glossary` or `System Guide` for a warehouse where they hold no active `Seat`
**When** the actor opens the `System Guide` or switches their active role via the `Role Switcher`, or requests a non-member warehouse's documentation screen
**Then** for any active floor role, the `System Guide` dynamically displays exclusively the chapters and step-by-step task execution flows belonging to that active role (hiding administrative configuration and unrelated roles' sections, updating immediately upon switching active role, and never leaking expected stock balances or secrets to `Inventory Auditor`), and for any non-member warehouse the system hides warehouse existence completely.

## 6. Non-functional requirements

| Aspect | Target | Measurement |
|---|---|---|
| Cumulative Layout Shift (CLS) across auth language switch, workspace shell, settings, Topology, and Inventory | `<= 0.1` on desktop (`1280 × 800`) and mobile (`390 × 844`) viewports | Playwright layout-shift check / Lighthouse verification |
| Client-side filter latency (`WMS Glossary` search and command palette filtering / arrow-key scroll-into-view) | `<= 50 ms` per keystroke with `0` extra network or database queries on open or filter | Unit timing assertion + Playwright network listener verifying zero extra requests |
| Workspace settings save and operational page read latency (p95) | `<= 300 ms` write p95 for profile and warehouse updates; `<= 250 ms` read p95 for settings, Topology, Inventory, `WMS Glossary`, and `System Guide` | Integration and E2E response timing checks in CI |
| Touch-target ergonomics & accessibility contrast (Light and Dark themes) | Mobile/touch interactive buttons and modal close controls (all viewports) `>= 44 × 44 px`; compact desktop table row icon actions and chrome icon controls `>= 32 × 32 px`; WCAG 2.1 AA contrast `>= 4.5:1` for normal text and `>= 3:1` for large text and interactive boundaries | Automated contrast test suite + Playwright bounding-box and keyboard accessibility checks |
| Bilingual localization & schema migration reliability | `100%` key and interpolation placeholder parity across Ukrainian and English catalogs; `100%` transactional up -> down -> up migration round-trip pass rate with `0` orphaned timezone references | Automated locale-parity test suite + CI migration round-trip and integration suite |
| Mobile & desktop horizontal overflow safety | `0 px` unintended horizontal viewport overflow across authentication, pricing, Account Settings, Warehouse Settings, workspace shell, Topology, Inventory, `WMS Glossary`, and `System Guide` on desktop and mobile viewports | Playwright desktop and mobile viewport overflow assertions |

## 6.1 Security / privacy

- **Data classification:** `internal` — workspace settings, warehouse metadata, role grants, and bilingual operational documentation belong to authenticated tenant workspaces; authentication credentials and email addresses remain `confidential` personal data governed by existing authentication safeguards.
- **Personal data touched:** No new personal data categories are introduced. Existing `Account Holder` fields (email, auto-generated username, auto-generated display name, and optional Google sign-in link) remain governed by existing account controls; password confirmation is validated transiently during registration and never stored. Per-warehouse timezone metadata is removed completely.
- **AuthZ/AuthN impact:** Three-field credential registration always generates a unique automatic username before account creation so credential sign-ups are never misclassified as Google sign-in accounts, preserving bidirectional unverified-email identity isolation. Embedded workspace Account Settings and the zero-warehouse standalone fallback both require an authenticated session; Google account linking validates same-origin callback targets and preserves failure notices without leaking external tokens. Inside Warehouse Settings, the relocated Warehouse Switcher card filters strictly to `Custom Warehouse`s where the caller holds an active `Seat` plus their owned `Sandbox Warehouse` (never exposing non-member warehouses), while warehouse name and optional address edits stay restricted to `System Administrator`, `Sandbox Reset` stays restricted to the `Sandbox Warehouse`'s `Warehouse Owner`, and permanent `Danger Zone` deletion stays restricted to a `Custom Warehouse`'s `Warehouse Owner`. Both `WMS Glossary` and `System Guide` require active warehouse membership, render static bilingual documentation with zero live stock data, and dynamically filter `System Guide` content by the caller's live active operational role (preserving `Inventory Auditor` blind-count secrecy).
- **Abuse cases:**
  - *Cross-tenant settings or documentation access:* Attempting to open embedded Account Settings, Warehouse Settings, `WMS Glossary`, or `System Guide` for a warehouse where the caller holds no active `Seat` hides warehouse existence completely.
  - *Credential vs. external sign-in collision / account takeover:* Submitting password registration on an email owned by a Google sign-in account, or signing in via Google on an unverified password email, is blocked with plain-language guidance rather than silently merging accounts; concurrent registrations sharing the same email prefix retry automatic username generation cleanly without collision or overwrite.
  - *Privilege escalation inside Warehouse Settings:* Non-admin roles (or a non-owner `System Administrator` attempting `Sandbox Reset` or `Danger Zone` permanent deletion) are denied server-side even though the relocated Warehouse Switcher card is visible to all nine operational roles.
  - *Open-redirect or error-parameter tampering on Account Settings return:* External-linking callback targets and redirected error notices accept only validated in-app paths and canonical error identifiers, rejecting external URLs or arbitrary script payloads.
  - *Registration and settings mutation bursts:* Existing per-actor and per-client fixed-window rate limits on authentication and account mutations remain enforced, blocking bursts with plain-language wait guidance.
- **Security review:** Required — size `L` feature modifying the credential registration flow, relocating Account Settings and external-linking return callbacks, removing a persisted warehouse column across seven operational modules, and adding role-filtered workspace documentation screens.

## 7. Metrics / KPIs

- **Audited overhaul acceptance-criteria & defect closure:** baseline: `0/16` acceptance criteria (`AC-01`–`AC-16`, covering all five overhaul blocks from [idea-brief.md](./idea-brief.md) `§1`) verified implemented -> target: `16/16` acceptance criteria passing and `0` unresolved layout, alignment, truncation, or navigation defects across desktop and mobile E2E suites in both `uk` and `en` upon feature ship.
- **Per-warehouse timezone retirement & UTC consistency:** baseline: `1` persisted warehouse timezone field and `7` operational modules reading per-warehouse timezone -> target: `0` UI, domain, or schema timezone references remaining and `100%` of the seven modules passing UTC calendar-day and batch-expiry tests at ship.
- **In-app onboarding documentation coverage (`WMS Glossary` & `System Guide`):** baseline: `0` searchable in-app glossary terms and `0` role-scoped guide workflows -> target: `100%` of canonical WMS user-facing domain concepts searchable in both `uk` and `en` inside `WMS Glossary` and `9/9` operational roles covered in `System Guide` (full A-to-Z workflow for the 3 management/operator roles and role-specific workflows for all 6 floor roles) upon ship.
- **Automated quality & localization parity health:** baseline: green CI baseline prior to Step 13 -> target: `100%` pass rate across typecheck, lint, unit tests, `up -> down -> up` migration round-trip, integration tests, production build, and desktop + mobile E2E suites with `100%` `uk`/`en` key and placeholder parity upon feature ship.

## 8. Open questions

<!-- N/A: all specification decisions resolved with owner (Nazarii Lesniak, 2026-12-29); sidebar collapse/hover transitions default to standard reduced-motion-safe animations matching AC-10, and production timezone removal proceeds directly to UTC with no external tenant notice required. -->
