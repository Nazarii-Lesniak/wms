---
status: approved
feature_size: "L"
updated_at: "2026-12-29"
---

# UX flows — ui-ux-overhaul-and-guide

> User flows for every UI-touching §4 user story, produced by `ux-flows` (after `clarify`, before
> `design`) and read by `design` (evidence for the target-surface + UI-architecture decisions),
> `sequences` (UI-driven flows align on SCR ids), `screens` (details every inventory row) and
> `plan-tests` (the e2e-through-UI paths). **Always markdown + mermaid `flowchart`**, whatever the
> design tool — this artifact is flow-altitude, not visual design.

## Platform decisions

- **Posture:** `responsive-both` — per `docs/design-system.md` (100% functional parity across warehouse-floor mobile `< 768 px`, tablet `768–1023 px`, and desktop `>= 1024 px`; zero desktop-only or hover-only traps).
- **Navigation shape:** Public marketing and authentication routes use a top public bar or compact centered form with a direct back-to-home arrow; authenticated warehouse operations share a persistent workspace shell (desktop independent-scrolling collapsible sidebar + top header; mobile drawer) with Account Settings embedded inside the workspace shell and a standalone fallback strictly for zero-warehouse accounts.
- **Modality choices:** Pricing upgrade preview is a single-step modal dialog (second confirmation step removed); Settings and `Danger Zone` destructive confirmations omit the redundant `Cancel` action while preserving touch-safe close controls, whereas operational floor confirmation modals retain explicit `Cancel` actions; entity creation and edit workflows remain modal dialogs with bottom-pinned actions; `WMS Glossary` and `System Guide` are full workspace pages (with `System Guide` entered via `WMS Glossary` or the command palette rather than a separate sidebar link).
- **Design inputs flagged for `design`:** Deterministic warehouse resolution on `/account` entry, route-aware Google OAuth account-linking callbacks, browser-persistent sidebar state with active-route group auto-expansion, flicker-free authentication locale switching, UTC date-boundary unification across seven operational modules, and collision-retried automatic username generation prior to credential sign-up.
- **Backend-only user stories:** None — all seven user stories (`US-01`–`US-07`) in `spec.md` §4 are UI-touching.

## Screen inventory

| ID | Screen | Purpose | Entry | Exit |
|---|---|---|---|---|
| SCR-01 | Public Landing Page | Present RackLoop overview and deduplicated free-account or workspace entry actions | Direct URL, back-arrow from `SCR-04`/`SCR-05`, public brand link | `SCR-02`, `SCR-03`, `SCR-04`, `SCR-05`, `SCR-06`, `SCR-07` |
| SCR-02 | Public Features Overview | Walk through warehouse capabilities with deduplicated public header actions | `SCR-01` hero/header, `SCR-03` header, direct URL | `SCR-01`, `SCR-03`, `SCR-04`, `SCR-05`, `SCR-06`, `SCR-07` |
| SCR-03 | Public Pricing & Upgrade Preview | Compare Free vs paid concept tiers and host the single-step simulated upgrade dialog | `SCR-01`/`SCR-02` header/footer, direct URL | `SCR-01`, `SCR-02`, `SCR-04`, `SCR-05`, `SCR-06`, `SCR-07` |
| SCR-04 | Sign-In Screen | Authenticate via email or username + password or Google sign-in with back-to-home arrow and flicker-free locale switch | `SCR-01`/`SCR-02`/`SCR-03` header, `SCR-05` link, unauthenticated redirect | `SCR-01`, `SCR-05`, `SCR-06`, `SCR-07` |
| SCR-05 | Registration Screen | Create a credential account with 3 fields (email, password, confirm password) and automatic username/display name, or Google sign-in | `SCR-01`/`SCR-02`/`SCR-03` primary CTA, `SCR-04` link | `SCR-01`, `SCR-04`, `SCR-06` |
| SCR-06 | Warehouse Onboarding | Create a first `Custom Warehouse` (name + optional address, no timezone) or launch the solo `Sandbox Warehouse` | Post-registration from `SCR-05`, 0-warehouse routing from `SCR-03`/`SCR-04`/`SCR-09` | `SCR-07`, `SCR-09` |
| SCR-07 | Workspace Shell & Operational Home | Provide independent-scrolling sidebar, bottom user footer, header `Role Switcher`, `Online`/`Offline` badge, and command palette | `SCR-04`, `SCR-06`, `SCR-10`, public workspace entry | `SCR-08`, `SCR-10`, `SCR-11`, `SCR-12`, `SCR-13`, `SCR-14`, `SCR-15`, `SCR-04` |
| SCR-08 | Embedded Account Settings | Manage display name, username, password, Google sign-in linking, and relocated theme/language preferences inside the workspace shell | `SCR-07` sidebar footer, command palette, or `/account` redirect when user holds `>= 1` warehouse | `SCR-07`, Google linking round-trip returning to `SCR-08` |
| SCR-09 | Standalone Account Settings Fallback | Manage personal settings for authenticated `Account Holder`s with zero warehouses, preserving error notices and onboarding return | Direct `/account` navigation or Google linking return when user holds `0` warehouses | `SCR-06`, `SCR-04` |
| SCR-10 | Warehouse Settings & Warehouse Switcher | Switch warehouses for all 9 roles; edit name/address (`System Administrator`, no timezone); owner-only `Sandbox Reset` and `Danger Zone`; non-owner leave | `SCR-07` sidebar Administration or command palette | `SCR-07`, `SCR-06` |
| SCR-11 | Warehouse Topology | Browse alphabetical clickable `Zone` cards synced with zone filter, left-aligned `Bin` table with icon-only actions, and aligned create/edit modals | `SCR-07` sidebar or command palette | `SCR-07`, create/edit modals, operational confirm modals |
| SCR-12 | Inventory & Stock Balances | Inspect stock balances with action links below description, non-wrapping unplaced filter, UTC expiry indicator, and non-truncating dropdowns | `SCR-07` sidebar or command palette | `SCR-07`, ledger/putaway/allocation subviews, operational confirm modals |
| SCR-13 | Recount Queue & Audit | Execute renamed `Recount Queue` / `Stock Recount` workflows preserving blind-count secrecy and UTC expiry routing | `SCR-07` sidebar Audit group or command palette | `SCR-07`, recount execution / discrepancy review |
| SCR-14 | WMS Glossary | Search canonical bilingual WMS terms in a 2-column directory under Administration (all 9 roles) and navigate to `System Guide` | `SCR-07` sidebar Administration group or command palette | `SCR-15`, `SCR-07` |
| SCR-15 | Role-Scoped System Guide | Follow the bilingual A-to-Z operational manual dynamically filtered strictly by the active role in `Role Switcher` | `SCR-14` guide button or command palette | `SCR-14`, `SCR-07` |

## Flows

### Flow: US-01 — Register and Sign In Cleanly

```mermaid
flowchart TD
    A["SCR-01 Public Landing Page"] -->|Click Sign in| B["SCR-04 Sign-In Screen"]
    A -->|Click Start for free| C["SCR-05 Registration Screen"]
    B -->|Click back arrow next to logo| A
    C -->|Click back arrow next to logo| A
    B -->|Switch language uk/en| B1["SCR-04 Localized in place without skeleton flash"]
    C -->|Switch language uk/en| C1["SCR-05 Localized in place without skeleton flash"]
    C -->|Submit Email + Password + Confirm Password| D{"Validation & identity check"}
    D -->|Malformed email / short password / mismatch / duplicate email| C2["SCR-05 Inline localized field errors"]
    D -->|Email owned by Google sign-in account| C3["SCR-05 Identity-isolation error guiding to Google sign-in"]
    D -->|Valid new email| E{"Auto-username prefix collision?"}
    E -->|Prefix available| F["Create credential account with normalized username & display name"]
    E -->|Prefix taken| G["Append deterministic numeric suffix & create credential account"]
    F --> H["SCR-06 Warehouse Onboarding"]
    G --> H
    B -->|Submit Email or Username + Password| I{"Credentials valid?"}
    I -->|Invalid credentials| B2["SCR-04 Localized auth error without raw codes"]
    I -->|Valid — password-only or linked Google+password account| J{"Has >= 1 active warehouse?"}
    B -->|Click Google sign-in| K{"Email has unlinked unverified password account?"}
    K -->|Yes — silent merge blocked| B3["SCR-04 Guidance: sign in with password and link Google in SCR-08"]
    K -->|No — new Google user, Google-only, or linked Google+password account| J
    J -->|Yes| L["SCR-07 Workspace Shell & Operational Home"]
    J -->|No| H
```

A `Public Visitor` enters `SCR-04` (Sign-In) or `SCR-05` (Registration) from `SCR-01` (Public Landing Page). On either screen, clicking the left back-arrow next to the logo returns directly to `SCR-01`, and switching between Ukrainian and English updates the screen cleanly in place without flashing an unaligned loading skeleton (unsaved typed inputs may reset). On `SCR-05`, submitting the three fields (email, password, and password confirmation) validates input format and password match inline, blocks fresh password registration on an email already owned by a Google sign-in account with clear guidance (to sign in via Google and optionally set a password in `SCR-08`), and otherwise generates a collision-free lowercase username (appending a deterministic numeric suffix if the email prefix is taken) plus an initial display name before routing the new credential account to `SCR-06` (Warehouse Onboarding). On `SCR-04`, an account that has both password and Google linked (via `SCR-08` Account Settings) can sign in using **either** email+password **or** Google with the same email; only silent auto-merge onto an unlinked, unverified password account is blocked with guidance to sign in with password and link Google in `SCR-08`. Valid sign-ins route accounts with at least one active warehouse to `SCR-07` (Workspace Shell) and zero-warehouse accounts to `SCR-06` (Warehouse Onboarding).

### Flow: US-02 — Evaluate Public Pages and Upgrade Preview

```mermaid
flowchart TD
    A["SCR-01 Public Landing Page"] -->|Click Explore features| B["SCR-02 Public Features Overview"]
    A -->|Click Pricing in header or footer| C["SCR-03 Public Pricing & Upgrade Preview"]
    B -->|Click Pricing| C
    A -->|Guest clicks Sign in in header| D["SCR-04 Sign-In Screen"]
    A -->|Guest clicks Start for free in header, hero, or bottom band| E["SCR-05 Registration Screen"]
    A -->|Signed-in Account Holder clicks single workspace entry| F{"Has >= 1 active warehouse?"}
    B -->|Guest clicks Sign in / Start for free| D
    C -->|Click View upgrade terms on paid tier| G["SCR-03 Single-step simulated upgrade modal — centered info icon, no Cancel, full-width CTA"]
    G -->|Click X close button or backdrop| C
    G -->|Click full-width primary CTA| H{"Actor signed in?"}
    H -->|Guest| E
    H -->|Signed-in Account Holder| F
    F -->|Yes| I["SCR-07 Workspace Shell & Operational Home"]
    F -->|No — 0 warehouses| J["SCR-06 Warehouse Onboarding"]
```

A `Public Visitor` or signed-in `Account Holder` browses `SCR-01` (Public Landing Page), `SCR-02` (Public Features Overview), and `SCR-03` (Public Pricing & Upgrade Preview) with deduplicated calls-to-action (`Sign in` + `Start for free` in the public header for guests; a single workspace entry for signed-in `Account Holder`s; `Start for free` + `Explore features` in the landing hero; and a single `Start for free` in the bottom band). On `SCR-03`, opening the simulated paid-plan upgrade preview shows a single-step modal dialog (with the previous second confirmation step and redundant `Cancel` button removed, a vertically centered alert icon, a close button, and one full-width primary action) that honestly discloses the no-charge portfolio preview without mutating Free-tier quotas. Closing via `X` or backdrop returns to `SCR-03`; clicking the full-width primary CTA routes guests to `SCR-05` (Registration), signed-in `Account Holder`s with at least one warehouse to `SCR-07` (Workspace Shell), and signed-in `Account Holder`s with zero warehouses to `SCR-06` (Warehouse Onboarding).

### Flow: US-03 — Manage Account and Warehouse Settings

```mermaid
flowchart TD
    A["SCR-07 Workspace Shell & Operational Home"] -->|Click Account Settings in sidebar footer or palette| B["SCR-08 Embedded Account Settings"]
    A0["Direct /account entry or OAuth return"] --> R{"Resolve target warehouse: last active -> owned Custom -> first Seat -> Sandbox"}
    R -->|Found active warehouse| B
    R -->|Zero warehouses| C["SCR-09 Standalone Account Settings Fallback"]
    C -->|Click Back to onboarding| D["SCR-06 Warehouse Onboarding — Name & optional Address, no timezone"]
    C -->|Preserves OAuth/error notice| C1["SCR-09 Error banner retained without redirect loop"]
    B -->|Save display name, username, password, or theme/language| B1["SCR-08 Sectioned card saved & sidebar footer name refreshed"]
    B -->|Link Google sign-in| B2["External Google OAuth callback returning to SCR-08 with status or error"]
    A -->|Click Warehouse Settings in Administration — all 9 roles| E["SCR-10 Warehouse Settings & Warehouse Switcher"]
    E -->|Use Warehouse Switcher card — all 9 roles| E1{"Switch existing, launch Sandbox, or create Custom?"}
    E1 -->|Switch or open Sandbox| A
    E1 -->|Create Custom Warehouse| D
    E -->|Inspect Name & optional Address — zero timezone fields| E2{"Active role is System Administrator?"}
    E2 -->|Yes| E3["SCR-10 Edit & save sectioned Name/Address cards"]
    E2 -->|No| E4["SCR-10 Read-only Name/Address display"]
    E -->|Sandbox Reset or Danger Zone Delete| E5{"Caller is Warehouse Owner?"}
    E5 -->|No — hidden for non-owners| E6["SCR-10 Owner-only sections hidden, non-owner Leave Warehouse available"]
    E5 -->|Yes| E7["SCR-10 Settings/Danger confirm modal — centered warning icon, no Cancel, >=44px pending-safe X"]
    E7 -->|Confirm Sandbox Reset| A
    E7 -->|Confirm Danger Zone Delete or Leave last warehouse| D
    E -->|View expiry/daily analytics across operational modules| F["SCR-12 UTC calendar-day & expiry indicator, operational confirm modals retain Cancel"]
```

An authenticated `Account Holder` opens Account Settings either from the `SCR-07` sidebar footer (landing directly in `SCR-08` Embedded Account Settings inside the workspace shell with no redundant go-to-workspace button) or via the standalone `/account` address, which deterministically resolves the target warehouse (`last active -> owned Custom Warehouse -> first active Seat -> Sandbox Warehouse`) and renders `SCR-08`, falling back to `SCR-09` (Standalone Account Settings) strictly when the actor holds zero warehouses—preserving any OAuth error notice without redirect loops and linking back to `SCR-06` (Warehouse Onboarding, which collects Name and optional Address with zero timezone fields). Inside `SCR-08`, sectioned cards manage display name, username, password, Google linking (returning cleanly to `SCR-08`), and the relocated theme and language switchers, immediately refreshing the sidebar footer name upon save. Any of the nine operational roles can open `SCR-10` (Warehouse Settings) from Administration to use the unconditionally visible Warehouse Switcher card (switching warehouses, opening/launching `Sandbox Warehouse`, or creating a `Custom Warehouse`) and view Warehouse Name and optional Address with zero timezone controls (`System Administrator` edits; non-admins view read-only). `Sandbox Reset` (with updated copy omitting "95-day" and "timezone") and `Danger Zone` deletion are visible and executable strictly by the respective `Warehouse Owner` using Settings/Danger confirmation modals (vertically centered alert icon, no `Cancel` button, `>= 44 px` close `X` disabled while pending), while non-owners see only Leave Warehouse. Across operational views (`SCR-12` and sibling modules), daily analytics and batch-expiry cutoffs run deterministically in UTC with a clear UTC indicator, and operational floor confirmation modals outside Settings/`Danger Zone` retain their explicit `Cancel` button.

### Flow: US-04 — Navigate Workspace Shell and Command Palette

```mermaid
flowchart TD
    A["SCR-07 Workspace Shell & Operational Home"] -->|Fresh profile or reload| B["Restore persisted sidebar width, collapse state, and group states — default all groups collapsed"]
    B -->|Direct route inside collapsed group| B1["Auto-expand parent navigation group for active route"]
    A -->|Scroll sidebar nav vs main page on desktop| C["Independent viewport scrolling — bottom user footer stays pinned, hidden scrollbar with top/bottom overflow fade"]
    A -->|Inspect sidebar user footer| C1["Display user name + badge below: Warehouse Owner for owner, active role for non-owner"]
    A -->|Click collapse icon opposite logo or single-click resize border| D["SCR-07 Collapsed Icon-Rail Mode — icon-only Account Settings"]
    A -->|Drag resize border| A1["Persist resized sidebar width"]
    D -->|Hover logo & click expand OR click empty rail space| A
    D -->|Click collapsed group icon| D1["Open rail popover menu"]
    D1 -->|Select destination route| D2["Close rail popover immediately & navigate to target screen"]
    D2 --> E["SCR-08 / SCR-10 / SCR-13 / SCR-14 target workspace screen"]
    A -->|Inspect top header| F["Right-aligned Role Switcher + Online / Offline polling badge in both locales"]
    A -->|Press Cmd/Ctrl+K or click search trigger| G["SCR-07 Viewport-centered Command Palette"]
    G -->|Type query or press Up/Down arrows| G1["Role-filtered results including SCR-13, SCR-14, SCR-15 with automatic scroll-into-view"]
    G1 -->|Press Enter or click result| E
    G -->|Press Esc or click backdrop| A
```

Inside `SCR-07` (Workspace Shell), a fresh browser profile starts with all sidebar navigation groups collapsed and persists group open/closed states, collapsed rail mode, and resized width across reloads and restarts, automatically expanding the parent group whenever the user navigates directly to a nested route. On desktop, the sidebar navigation region (with hidden native scrollbar plus subtle top/bottom overflow fade cues) and main page content scroll independently while the user profile block stays pinned at the bottom showing the user's name and context badge directly beneath (`Warehouse Owner` for the warehouse owner even while previewing another role, and active role for non-owners). Users collapse the expanded sidebar via the collapse icon opposite the logo or a single click on the resize border (dragging still resizes width), and expand the collapsed icon rail (where Account Settings renders as an icon-only button) via the expand icon revealed on logo hover or by clicking empty rail space between or outside items; selecting any destination inside a collapsed rail popover closes the popover immediately and navigates to the target screen (`SCR-08`, `SCR-10`, `SCR-13`, `SCR-14`, etc.). The top header places `Role Switcher` on the right edge alongside the `Online` / `Offline` polling indicator in both locales, and opening the viewport-centered Command Palette supports Up/Down arrow navigation that automatically scrolls off-screen items into view while indexing `WMS Glossary` (`SCR-14`), `System Guide` (`SCR-15`), and renamed recount screens (`SCR-13`) strictly for the active role.

### Flow: US-05 — Use Aligned Modals, Dropdowns, Topology, and Inventory

```mermaid
flowchart TD
    A["SCR-07 Workspace Shell & Operational Home"] -->|Open Topology| B["SCR-11 Warehouse Topology"]
    A -->|Open Inventory| C["SCR-12 Inventory & Stock Balances"]
    B -->|View alphabetical Zone cards — 2 equal columns >=768px, 1 column <768px| B1{"Click a Zone card?"}
    B1 -->|Click unselected Zone card| B2["SCR-11 Filter Bin table to single Zone & sync Zone dropdown"]
    B1 -->|Click active Zone card or Reset| B3["SCR-11 Clear Zone filter & show all Bins"]
    B -->|Use filter dropdowns| B4["SCR-11 Full option text visible on desktop, clean clamp/wrap on mobile"]
    B -->|Inspect Bin table| B5["SCR-11 Left-aligned headers & cells + icon-only Actions with tooltips/aria-labels"]
    B -->|Click Create/Edit Zone, Bin, or SKU modal| D["Entity Create/Edit Modal — bottom-pinned actions & horizontally aligned multi-column inputs"]
    D -->|Submit valid form| B
    D -->|Cancel or Close X| B
    C -->|View action links below page description| C1["Navigate to Stock Movement Ledger, Putaway Rules, or FEFO / FIFO Allocation Preview"]
    C -->|Toggle Unplaced only filter| C2["SCR-12 Single-line non-wrapping filter updates stock list cleanly"]
    C -->|Use filter dropdowns| C3["SCR-12 Full option text visible on desktop, 0px horizontal overflow on mobile"]
```

From `SCR-07` (Workspace Shell), an authorized user opens `SCR-11` (Warehouse Topology) or `SCR-12` (Inventory & Stock Balances). On `SCR-11`, `Zone` cards are sorted alphabetically by `Zone` code in two equal-width columns on `>= 768 px` (single column on `< 768 px`); clicking an unselected `Zone` card filters the `Bin` table to that single `Zone` and syncs the Zone dropdown, while clicking the active `Zone` card again or resetting clears the filter. Filter dropdowns expand cleanly on desktop without premature text truncation and clamp/wrap on mobile with zero horizontal overflow; the `Bin` table aligns all headers and cells to the left with icon-only action buttons carrying accessible labels and tooltips; and opening any entity creation/edit modal (Zone, Bin, SKU, etc.) presents horizontally aligned multi-column inputs regardless of label wrapping with action buttons pinned to the bottom footer. On `SCR-12`, the `Stock Movement Ledger`, `Putaway Rules`, and `FEFO / FIFO Allocation` preview actions sit beneath the page description, and the `Unplaced only` (`Лише нерозміщені`) filter renders without broken multi-line wrapping alongside non-truncating dropdowns.

### Flow: US-06 — Look Up WMS Terms in Glossary

```mermaid
flowchart TD
    A["SCR-07 Workspace Shell & Operational Home"] -->|Open Audit / Recounts or search in Command Palette| B["SCR-13 Recount Queue & Audit — renamed Recount Queue / Stock Recount preserving blind-count secrecy"]
    A -->|Open Glossary under Administration — all 9 roles — or via Command Palette| C{"Caller has active Seat in warehouse?"}
    C -->|No — non-member| D["Hide warehouse existence completely"]
    C -->|Yes — any of 9 roles| E["SCR-14 WMS Glossary — 2-col >=768px / 1-col <768px with top search & Guide CTA"]
    E -->|Type query matching title, definition, or acronym ASN/FEFO/FIFO/SKU| F{"Matching terms > 0?"}
    F -->|Yes| E1["SCR-14 Instant client-side filtered term-definition rows with 0 extra network queries"]
    F -->|No| E2["SCR-14 Localized empty state with 1-click Reset search"]
    E2 -->|Click Reset search| E
    E -->|Click Open System Guide button| G["SCR-15 Role-Scoped System Guide"]
```

From `SCR-07` (Workspace Shell), any member inspecting Audit or searching the Command Palette sees the clearer bilingual recount terminology (`Черга перерахунків` / `Контрольний перерахунок`, English `Recount Queue` / `Stock Recount`) on `SCR-13` while preserving the hidden-expected-balance rule (explained plainly inside the glossary). Opening `WMS Glossary` under Administration (or via Command Palette) enforces active warehouse membership (hiding warehouse existence for non-members) and renders `SCR-14` for all nine operational roles in a two-column layout on `>= 768 px` (single-column cards on `< 768 px`, term on the left, operational definition on the right). Typing in the top search box instantaneously filters case-insensitively across term titles, definitions, and canonical English acronyms (`ASN`, `FEFO`, `FIFO`, `SKU`) in both locales with zero extra network queries; zero matches display a localized empty state with a one-click reset action, and the prominent Guide button navigates directly to `SCR-15` (Role-Scoped System Guide).

### Flow: US-07 — Follow Role-Scoped End-to-End System Guide

```mermaid
flowchart TD
    A["SCR-14 WMS Glossary"] -->|Click Open System Guide button| C{"Caller has active Seat in warehouse?"}
    B["SCR-07 Workspace Shell Command Palette"] -->|Select System Guide — no separate sidebar link| C
    C -->|No — non-member| D["Hide warehouse existence completely"]
    C -->|Yes| E{"Active role in Role Switcher?"}
    E -->|System Administrator, Warehouse Manager / Supervisor, or WMS Operator / Dispatcher| F["SCR-15 Full A-to-Z Guide — Warehouse -> Zone -> Bin -> SKU -> Packaging -> Partner -> Putaway Rule -> ASN -> Outbound Order -> Cycle Count -> Full Task Execution"]
    E -->|Floor role — Receiver, Picker, Checker, Packer, Loader, or Inventory Auditor| G["SCR-15 Role-Specific Guide — exclusively that active role's chapters & task flows, preserving blind-count secrecy"]
    F -->|Switch active role in header Role Switcher| E
    G -->|Switch active role in header Role Switcher| E
    F -->|Click Back to Glossary| A
    G -->|Click Back to Glossary| A
    F -->|Navigate to referenced operational screens| H["SCR-07 / SCR-10 / SCR-11 / SCR-12 / SCR-13 operational workspace screens"]
    G -->|Navigate to own role's operational screens| H
```

An authenticated member enters `SCR-15` (Role-Scoped System Guide) either via the prominent button inside `SCR-14` (WMS Glossary) or via the `SCR-07` Command Palette (with no separate sidebar entry under Administration). Access enforces active warehouse membership (hiding warehouse existence completely for non-members) and evaluates the caller's live active operational role in `Role Switcher`: active `System Administrator`, `Warehouse Manager / Supervisor`, and `WMS Operator / Dispatcher` sessions view the full A-to-Z operational manual (covering initial warehouse creation, `Zone`, `Bin`, `SKU`, `SKU Packaging`, `Partner`, `Putaway Rule`, `ASN`, `Outbound Order`, `Cycle Count Campaign`, role-specific task creation, and end-to-end execution grounded strictly in live system behavior), whereas active floor roles (`Receiver`, `Picker / Storekeeper`, `Checker`, `Packer`, `Loader / Shipper`, `Inventory Auditor`) see exclusively their own role's chapters and task execution flows (hiding administrative setup and unrelated roles' sections while preserving `Inventory Auditor` blind-count secrecy). Switching active role in the header `Role Switcher` updates `SCR-15` immediately, and users can return to `SCR-14` or jump straight into operational workspace screens (`SCR-07`, `SCR-10`–`SCR-13`).

## AC coverage

| AC | Shown by | Notes |
|---|---|---|
| AC-01 | Flow US-01 → `SCR-01` ↔ `SCR-04`/`SCR-05`, `B1`/`C1`, `D` → `E` → `F`/`G` → `SCR-06` | Back-arrow to landing, compact 3-field signup, auto-generated username/display name, flicker-free locale switch |
| AC-02 | Flow US-01 → `D` → `C2`, `I` → `B2` | Inline localized validation and sign-in error states without raw internal codes |
| AC-03 | Flow US-01 → `D` → `C3`, `E` → `G`, `K` → `B3` / `J` | Collision-retried auto-username for credential accounts, bidirectional unverified-email isolation, and dual email+Google sign-in for linked accounts |
| AC-04 | Flow US-02 → `SCR-01`/`SCR-02`/`SCR-03`, `G` → `H` → `E`/`F` | Deduplicated public CTAs (guest vs signed-in), hover/transition polish, 1-step pricing modal with no Cancel and full-width CTA routing guests/users/0-warehouse users |
| AC-05 | Flow US-03 → `A`/`A0` → `R` → `SCR-08` (`B1`/`B2`) | Embedded workspace Account Settings, deterministic warehouse resolution, sectioned cards, relocated theme/language switchers, OAuth callback return, sidebar name refresh |
| AC-06 | Flow US-03 → `A0` → `R` → `SCR-09` (`C1`) → `SCR-06` | Standalone Account Settings fallback strictly for 0-warehouse accounts preserving OAuth/error notices and onboarding return link |
| AC-07 | Flow US-03 → `SCR-06`, `SCR-10` (`E1`, `E3`, `E7`) | Complete timezone removal across onboarding and settings, sectioned Warehouse Settings cards, relocated Warehouse Switcher, updated Sandbox Reset copy, centered Danger Zone icon, no Cancel in Settings/Danger modals with `>= 44 px` pending-safe `X` |
| AC-08 | Flow US-03 → `SCR-12` (`F`) | Deterministic UTC calendar-day/expiry cutoffs with UTC indicator across operational modules; operational floor confirmation modals retain `Cancel` |
| AC-09 | Flow US-03 → `SCR-10` (`E1`, `E2` → `E3`/`E4`, `E5` → `E6`/`E7`) | All 9 roles access Warehouse Settings & Warehouse Switcher; Name/Address editable only by `System Administrator`; `Sandbox Reset` & `Danger Zone` visible/restricted strictly to `Warehouse Owner`; non-owners retain Leave Warehouse |
| AC-10 | Flow US-04 → `SCR-07` (`B`/`B1`, `C`/`C1`, `D`/`D1`/`D2`, `A1`, `F`) | Independent desktop scrolling, bottom-pinned user footer with owner/role badge, hidden scrollbar + fade cues, collapse/expand controls, default-collapsed persisted groups + active-route auto-expand, auto-closing rail popovers, right-aligned `Role Switcher`, `Online`/`Offline` badge |
| AC-11 | Flow US-04 → `SCR-07` (`G` → `G1` → `E`) | Viewport-centered Command Palette with Up/Down arrow `scrollIntoView` and role-filtered indexing of `SCR-13`, `SCR-14`, `SCR-15` |
| AC-12 | Flow US-05 → `SCR-11` (`B1`–`B5`, `D`), `SCR-12` (`C1`–`C3`) | Bottom-pinned aligned create/edit modals, non-truncating desktop / zero-overflow mobile dropdowns, alphabetical 2-col clickable Topology `Zone` cards, left-aligned `Bin` table with icon-only actions, Inventory actions below description & non-wrapping `Unplaced only` filter |
| AC-13 | Flow US-06 → `SCR-13`, `SCR-14` (`C` → `E` → `F` → `E1`, `G`) | Renamed recount labels preserving blind-count secrecy; searchable 2-col `WMS Glossary` under Administration for all 9 roles with case-insensitive title/definition/acronym filtering and Guide CTA |
| AC-14 | Flow US-06 → `SCR-14` (`F` → `E2` → `E`) | Localized zero-match empty state with 1-click reset; bilingual `uk`/`en` parity enforced in automated checks |
| AC-15 | Flow US-07 → `SCR-14`/`SCR-07` → `C` → `E` → `SCR-15` (`F`) | Full A-to-Z bilingual operational manual for active `System Administrator`, `Warehouse Manager / Supervisor`, and `WMS Operator / Dispatcher` sessions via Glossary button or Command Palette |
| AC-16 | Flow US-07 → `C` → `D`, `E` → `SCR-15` (`G`) ↔ `E` | Role-scoped chapters exclusively for active floor roles updating live on `Role Switcher` change (preserving `Inventory Auditor` secrecy); non-member warehouse existence hidden |
