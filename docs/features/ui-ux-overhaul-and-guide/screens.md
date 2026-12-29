---
status: approved
feature_size: "L"
tool: "code"
updated_at: "2026-12-29"
---

# Screens — ui-ux-overhaul-and-guide

> The canonical **screen manifest** — every screen (`SCR-01`–`SCR-15` from `ux-flows.md`) in every
> derived state — produced by `screens` and read by `tasks`, `implement`, and `review`. Every
> non-default state traces to `spec.md` §5 ACs, `sad.md` §6 branches, or `contracts/openapi.yaml`
> error responses. All screens follow `docs/design-system.md` (`posture: responsive-both`, Light +
> Dark themes, WCAG 2.1 AA contrast, `0 px` horizontal overflow, touch targets `>= 44 × 44 px` on
> mobile and modal close controls, `>= 32 × 32 px` on compact desktop row/chrome icon actions).

## Source

- **Tool:** `code` (from `docs/design-system.md`)
- **File:** inline markdown wireframes below

## Screens

### SCR-01 — Public Landing Page

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| default (guest) | Unauthenticated `Public Visitor` visits `/{locale}` (`AC-04`) | `PublicHeader` (`Sign in` + `Start for free`, theme, language), `RackLoopLogo`, `Button` (hero: `Start for free` + `Explore features`; bottom band: single `Start for free`), `PublicFooter` | wireframe below |
| default (signed-in) | Authenticated `Account Holder` visits `/{locale}` (`AC-04`, `getPublicEntryContext`) | `PublicHeader` (single workspace entry CTA, no guest signup links), `RackLoopLogo`, `Button`, `PublicFooter` | wireframe below |
| loading | `N/A: static/SSR public marketing page without loading.tsx skeleton to prevent CLS > 0.1 (ADR-0002)` | — | — |
| empty | `N/A: static marketing content always present` | — | — |
| error | `N/A: optional session lookup degrades gracefully to guest state (US-02)` | — | — |

```text
+------------------------------------------------------------------------+
| [RackLoopLogo]  Features  Pricing        [Theme] [UK|EN] [Sign in] [Start for free] |
+------------------------------------------------------------------------+
|  HERO (desktop 2-col / mobile 1-col)                                   |
|  Headline + concise operational value prop        [Animated/Static     |
|  [Start for free]  [Explore features]              RackLoopLogo]       |
+------------------------------------------------------------------------+
|  Feature cards (hover transitions, prefers-reduced-motion safe)        |
+------------------------------------------------------------------------+
|  BOTTOM BAND: Single centered [Start for free] CTA                     |
+------------------------------------------------------------------------+
|  PublicFooter (Features, Pricing, Sign in, GitHub)                     |
+------------------------------------------------------------------------+
```

### SCR-02 — Public Features Overview

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| default (guest / signed-in) | Visitor or signed-in `Account Holder` visits `/{locale}/features` (`AC-04`) | `PublicHeader` (deduplicated guest vs signed-in CTA), `Button`, `StatusBadge`, `PublicFooter` | wireframe below |
| loading | `N/A: public page omits loading.tsx skeleton` | — | — |
| empty | `N/A: static product overview content always present` | — | — |
| error | `N/A: optional session read degrades gracefully to guest posture` | — | — |

```text
+------------------------------------------------------------------------+
| PublicHeader (guest: Sign in + Start for free | auth: Workspace entry) |
+------------------------------------------------------------------------+
| Features Overview heading + capability cards (hover + smooth transition)|
| (2-col >=768px / 1-col <768px, 0px horizontal overflow)                |
+------------------------------------------------------------------------+
| PublicFooter                                                           |
+------------------------------------------------------------------------+
```

### SCR-03 — Public Pricing & Upgrade Preview

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| default | Visitor or signed-in `Account Holder` compares Free vs paid concept tiers on `/{locale}/pricing` (`AC-04`) | `PublicHeader`, `Button`, `StatusBadge`, `PublicFooter` | wireframe below |
| modal-open (1-step preview) | Actor clicks paid-tier preview CTA (`AC-04`, `US-02`): single-step dialog, step 2 & `Cancel` removed, vertically centered info icon, `>= 44 px` `X` close, full-width primary CTA routing guest -> `SCR-05`, member -> `SCR-07`, 0-warehouse -> `SCR-06` | `SimulatedUpgradeDialog` (1-step), `ErrorAlert` (centered `info` icon), `Button` (`w-full`) | wireframe below |
| loading | `N/A: public page omits loading.tsx skeleton` | — | — |
| empty | `N/A: static pricing tiers always rendered` | — | — |
| error | `N/A: simulated preview performs zero mutations and cannot fail server-side` | — | — |

```text
+--------------------------------------------------+
| Upgrade Preview (1-step modal)             [ X ] |  <- >=44x44px touch target
+--------------------------------------------------+
| +----------------------------------------------+ |
| | (i)  Honest no-charge portfolio disclosure   | |  <- ErrorAlert icon vertically centered
| |      Free-tier quotas remain unchanged.      | |
| +----------------------------------------------+ |
| [        Create free account / Open workspace  ] |  <- full-width primary Button (no Cancel)
+--------------------------------------------------+
```

### SCR-04 — Sign-In Screen

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| default | `Public Visitor` visits `/{locale}/sign-in`: ~20% more compact desktop `AuthCard`, left back-arrow next to logo with hover effect -> `SCR-01`, localized placeholders, email-or-username + password + Google sign-in (`AC-01`) | `AuthCard` (compact + back-arrow), `RackLoopLogo`, `TextField` (placeholders), `Button` (password + Google) | wireframe below |
| locale-switching | Actor clicks `UK`/`EN` switch on `SCR-04`: `loading.tsx` removed so screen updates cleanly without top-aligned skeleton flash (`CLS <= 0.1`, `AC-01`) | `AuthCard` | wireframe below |
| submitting | Sign-in form submission in flight (`signInWithCredentials`) | `Button` (`pending`, double-submit guarded) | — |
| validation | Missing/malformed input (`400 VALIDATION_ERROR`, `AC-02`) | `TextField` (`aria-invalid` + localized inline error) | — |
| error (invalid creds / OAuth isolation / rate limit) | `401 UNAUTHORIZED`, `409 CONFLICT` (unlinked unverified password email on Google sign-in, `AC-03`), or `429 RATE_LIMITED` without raw internal codes (`AC-02`) | `ErrorAlert` (centered icon, plain-language guidance) | wireframe below |
| empty | `N/A: authentication form has no list/empty dataset` | — | — |

```text
+------------------------------------------+  <- ~20% tighter desktop max-width & padding
| [<-] [RackLoopLogo]              [UK|EN] |  <- back-arrow w/ hover -> SCR-01
+------------------------------------------+
| Sign in                                  |
| [ErrorAlert: centered icon (when error)] |
| Email or username                        |
| [ example.manager@gmail.com / username ] |  <- localized placeholder
| Password                                 |
| [ ••••••••                        (eye)] |
| [              Sign in                 ] |
| ----------- or ------------------------- |
| [        Continue with Google          ] |
| No account? Start for free -> SCR-05     |
+------------------------------------------+
```

### SCR-05 — Registration Screen

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| default | `Public Visitor` visits `/{locale}/sign-up`: ~20% more compact desktop `AuthCard`, back-arrow -> `SCR-01`, strictly **3 fields** (`Email`, `Password`, `Confirm Password`) with localized placeholders + Google sign-in (`AC-01`) | `AuthCard` (compact + back-arrow), `RackLoopLogo`, `TextField` (3 fields + placeholders), `Button` | wireframe below |
| locale-switching | Actor switches `uk`/`en` without skeleton flash (`loading.tsx` removed, `CLS <= 0.1`, `AC-01`) | `AuthCard` | — |
| submitting | Credential registration in flight (`signUpWithPassword` auto-generating collision-free username + display name) | `Button` (`pending`) | — |
| validation | Malformed email, password `< 8` chars, or `Confirm Password` mismatch (`400 VALIDATION_ERROR`, `AC-02`) | `TextField` (inline localized error beneath offending field(s)) | — |
| error (duplicate / Google-owned email / rate limit) | `409 CONFLICT` (`auth.google_email_collision` guiding to Google sign-in, `AC-03`) or `429 RATE_LIMITED` (`AC-02`) | `ErrorAlert` (centered icon, plain-language guidance) | wireframe below |
| empty | `N/A: registration form has no list/empty dataset` | — | — |

```text
+------------------------------------------+  <- ~20% tighter desktop max-width & padding
| [<-] [RackLoopLogo]              [UK|EN] |  <- back-arrow w/ hover -> SCR-01
+------------------------------------------+
| Create free account                      |
| [ErrorAlert: centered icon (when error)] |
| Email                                    |
| [ example.manager@gmail.com            ] |  <- localized placeholder
| Password                                 |
| [ Minimum 8 characters            (eye)] |
| Confirm password                         |
| [ Re-enter password               (eye)] |
| [        Create free account           ] |
| ----------- or ------------------------- |
| [        Continue with Google          ] |
| Already have an account? Sign in ->SCR-04|
+------------------------------------------+
```

### SCR-06 — Warehouse Onboarding

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| default | Authenticated `Account Holder` with `0` warehouses (or creating a `Custom Warehouse` from Switcher) opens `/{locale}/onboarding`: Name + optional Address (**zero timezone field**, `AC-07`), plus 1-click `Sandbox Warehouse` launch | `AuthCard`, `RackLoopLogo`, `TextField` (Name, optional Address), `Button` (Create Custom / Launch Demo), link to `SCR-09` | wireframe below |
| submitting | Warehouse creation (`createCustomWarehouse`) or sandbox seed in flight | `Button` (`pending`) | — |
| validation | Name `< 2` or `> 80` chars, or Address `> 255` chars (`400 VALIDATION_ERROR`) | `TextField` (inline Zod error) | — |
| error (quota / rate limit) | `403 QUOTA_EXCEEDED` (1 owned `Custom Warehouse` cap) or `429 RATE_LIMITED` | `ErrorAlert` (centered icon) | — |
| loading | Initial server page load | `PageSkeleton` (`card`) | — |
| empty | `N/A: onboarding action form has no list dataset` | — | — |

```text
+--------------------------------------------------+
| [RackLoopLogo]              [Account Settings]   |
+--------------------------------------------------+
| Create your first Custom Warehouse               |
| Warehouse Name * [ Central Depot               ] |
| Address (opt.)   [ 10 Logistics Ave, Kyiv      ] |  <- NO timezone field
| [         Create Custom Warehouse              ] |
| ----------- or try solo demo ------------------- |
| [         Launch Demo Warehouse                ] |
+--------------------------------------------------+
```

### SCR-07 — Workspace Shell & Operational Home

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| default (desktop expanded) | Authenticated member in `/{locale}/w/{warehouseId}/*` (`>= 1024 px`): viewport-locked `h-screen` layout, independent sidebar vs main scrolling, hidden native sidebar scrollbar + top/bottom overflow fade cues, collapse icon opposite `RackLoopLogo`, drag-resize border with single-click collapse, default-collapsed persisted nav groups + active-route auto-expand, bottom-pinned user footer (name + Owner or active-role badge directly beneath, Account Settings, Sign out), header with right-aligned `Role Switcher` and `Online`/`Offline` polling badge (`AC-10`) | `WorkspaceShell`, `RackLoopLogo`, `StatusBadge` (`Online`/`Offline`), `ActiveCartBanner`, `Button`, `MetricCard` | wireframe below |
| collapsed icon-rail (desktop) | User collapses sidebar: icon-only Account Settings, logo hover reveals expand icon, clicking empty rail space expands (item clicks stay interactive), clicking a group icon opens rail Popover that auto-closes immediately on route selection (`AC-10`) | `WorkspaceShell`, `RackLoopLogo`, `Button` (icon-only `>= 32 px`) | wireframe below |
| mobile drawer (`< 768 px`) | Mobile viewport: full functional parity inside slide-over Drawer with `>= 44 × 44 px` touch targets and `0 px` horizontal overflow (`AC-10`) | `WorkspaceShell`, `Button` (`min-h-11`) | — |
| command-palette-open | `Cmd/Ctrl+K` or header search trigger: viewport-centered `CommandPalette` with Up/Down `scrollIntoView`, role-filtered indexing of `SCR-13`/`SCR-14`/`SCR-15`, scanner-input safety & `Inventory Auditor` secrecy (`AC-11`) | `CommandPalette` | wireframe below |
| offline-polling | Polling paused (idle `> 90 s` or hidden tab / offline): badge switches to `Offline` in both `uk` and `en` (`AC-10`) | `StatusBadge` (`neutral` — `Offline`) | — |
| loading | Route transition inside workspace shell | `PageSkeleton` (`shell`) | — |
| error (non-member `404`) | `Account Holder` requests non-member warehouse (`AC-16`): hides warehouse existence completely | `EmptyState` / `not-found` | — |
| empty | `N/A: operational home always renders role-adapted metrics/queues; empty queues render per-widget EmptyState` | — | — |

```text
DESKTOP EXPANDED (h-screen, independent scroll panes):
+-------------------------|-----------------------------------------------------+
| [RackLoopLogo]     [|<] | [Search Cmd+K]         [Online] [Role Switcher v]   | <- topBar (no Theme/Lang/Warehouse)
+-------------------------+-----------------------------------------------------+
|  ~~~ top fade cue ~~~   |  ActiveCartBanner (when active task in other role)  |
| > Workspace             |                                                     |
| v Administration        |  MAIN CONTENT (scrolls independently)               |
|   - Staff               |  [Operational Home / active workspace screen]       |
|   - Settings            |                                                     |
|   - Glossary (SCR-14)   |     +-----------------------------------------+     |
|  ~~~ bottom fade ~~~    |     | CommandPalette (viewport-centered)      |     |
+-------------------------+     | [ Search routes...                    ] |     |
| Nazarii Lesniak         |     | > Glossary (SCR-14)  <- scrollIntoView  |     |
| [Warehouse Owner]       |     |   System Guide (SCR-15)                 |     |
| [Account]   [Sign out]  |     +-----------------------------------------+     |
+-------------------------|-----------------------------------------------------+
  ^ bottom-pinned footer    ^ resize border (drag = resize, 1-click = collapse)
```

### SCR-08 — Embedded Account Settings

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| default | Authenticated `Account Holder` with `>= 1` warehouse opens `/{locale}/w/{warehouseId}/account` (or redirected from `/{locale}/account` via deterministic resolver `resolveAccountSettingsRoute`): renders inside `WorkspaceShell` (no redundant `Go to workspace` button) with structured sectioned cards for Display Name, Username, Password, Google Sign-In linking, and relocated Theme + Language switchers (`AC-05`) | `WorkspaceShell`, `NEW: SettingsSectionCard`, `TextField`, `SelectField`, `Button`, `StatusBadge` | wireframe below |
| success | Profile/username/password save completes (`updateAccountProfile`): shows `Toast` and immediately refreshes sidebar footer display name (`AC-05`) | `Toast` (`success`), `WorkspaceShell` | — |
| validation | Invalid display name, username regex mismatch, or weak password (`400 VALIDATION_ERROR`) | `TextField` (inline error) | — |
| error (username conflict / OAuth callback error / rate limit) | `409 CONFLICT` (`auth.username_taken` or `auth.social_account_conflict`), `429 RATE_LIMITED`, or allowlisted `?error=` returned from Google linking callback (`AC-05`) | `ErrorAlert` (centered icon, preserved across redirect) | — |
| loading | Initial workspace Account Settings load | `PageSkeleton` (`card`) | — |
| empty | `N/A: authenticated user always has a profile record` | — | — |

```text
+-----------------------------------------------------------------------+
| WorkspaceShell -> Account Settings (SCR-08)  [NO Go-to-workspace btn] |
+-----------------------------------------------------------------------+
| +-------------------------------------------------------------------+ |
| | Display Name                       (SettingsSectionCard)          | |
| | Short description of how your name appears in the sidebar footer. | |
| | [ Test Manager                                                  ] | |
| |-------------------------------------------------------------------| |
| | Max 80 characters.                                       [ Save ] | |
| +-------------------------------------------------------------------+ |
| +-------------------------------------------------------------------+ |
| | Username (@handle)                 (SettingsSectionCard)          | |
| | [ test_manager                                                  ] | |
| |-------------------------------------------------------------------| |
| | 3-30 letters, digits, underscores, or hyphens.           [ Save ] | |
| +-------------------------------------------------------------------+ |
| +-------------------------------------------------------------------+ |
| | Appearance & Language (relocated from header) (SettingsSectionCard)| |
| | Theme: [Light | Dark | System]     Language: [Українська | English]| |
| +-------------------------------------------------------------------+ |
| +-------------------------------------------------------------------+ |
| | Password & Google Sign-In Linking  (SettingsSectionCard)          | |
| | Password inputs / [Link Google account -> callback to SCR-08]     | |
| +-------------------------------------------------------------------+ |
+-----------------------------------------------------------------------+
```

### SCR-09 — Standalone Account Settings Fallback

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| default | Authenticated `Account Holder` holds **zero** warehouse memberships and opens `/{locale}/account` (`resolveAccountSettingsRoute` returns `mode: "standalone_fallback"`, `AC-06`): renders cleanly outside workspace shell with no redirect loop and prominent `Back to onboarding` (`SCR-06`) link | `RackLoopLogo`, `NEW: SettingsSectionCard`, `TextField`, `SelectField`, `Button` (`Back to onboarding -> SCR-06`) | wireframe below |
| error (preserved OAuth error / validation / conflict) | External Google linking returns with canonical `?error=` notice (`AC-06`), or profile/password save fails (`400`/`409`/`429`) | `ErrorAlert` (centered icon, preserved without redirect loop) | — |
| success | Profile or preference saved | `Toast` (`success`) | — |
| loading | Initial load | `PageSkeleton` (`card`) | — |
| empty | `N/A: authenticated user always has a profile record` | — | — |

```text
+-----------------------------------------------------------------------+
| [RackLoopLogo]                             [<- Back to onboarding]    | <- -> SCR-06
+-----------------------------------------------------------------------+
| [ErrorAlert: centered icon (preserved OAuth error when present)]      |
| SettingsSectionCard: Display Name / Username / Theme & Language /     |
|                      Password & Google Linking                        |
+-----------------------------------------------------------------------+
```

### SCR-10 — Warehouse Settings & Warehouse Switcher

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| default (System Administrator & Warehouse Owner) | Active `System Administrator` + `Warehouse Owner` opens `/{locale}/w/{warehouseId}/settings` (`AC-07`, `AC-09`): shows relocated **Warehouse Switcher** card, editable sectioned **Warehouse Name** & **Address (optional)** cards (**zero timezone field**), owner-only **Sandbox Reset** (for `Sandbox Warehouse`, cleaned copy without "95-day"/"timezone") or **Danger Zone** (for `Custom Warehouse`) | `WorkspaceShell`, `NEW: SettingsSectionCard`, `TextField`, `Button`, `ErrorAlert` (centered icon), `StatusBadge` | wireframe below |
| default (non-admin / floor role / Sandbox Manager) | Any of the other 8 operational roles opens `SCR-10` (`AC-09`): **Warehouse Switcher** card renders unconditionally & works; Name/Address render read-only; owner-only `Sandbox Reset` & `Danger Zone` are hidden for non-owners; non-owner invited members see **Leave Warehouse** | `WorkspaceShell`, `NEW: SettingsSectionCard`, `Button`, `StatusBadge` | wireframe below |
| confirm-modal (Settings / Danger Zone / Sandbox Reset) | Owner opens `Sandbox Reset` or `Danger Zone` delete modal (`AC-07`): vertically centered warning icon, `hideCancel={true}` (no `Cancel` button), touch-safe `>= 44 × 44 px` `X` close button disabled while `pending` | `ConfirmDialog` (`hideCancel`), `ErrorAlert` (centered warning icon), `TextField` (verbatim name for delete), `Button` (`danger`) | wireframe below |
| validation / error (`400` / `403` / `404` / `429`) | Invalid name/address, non-admin/non-owner mutation denied server-side (`403 FORBIDDEN`), non-member warehouse hidden (`404 NOT_FOUND`), or `Sandbox Reset` cooldown (`429 RATE_LIMITED`) | `ErrorAlert` (centered icon), `TextField` | — |
| success | Name/Address saved, warehouse switched, or `Sandbox Reset` completed | `Toast` (`success`) | — |
| loading | Initial settings load | `PageSkeleton` (`card`) | — |
| empty | `N/A: active warehouse always has a warehouse record and >= 1 accessible warehouse` | — | — |

```text
+-----------------------------------------------------------------------+
| WorkspaceShell -> Warehouse Settings (SCR-10)   [NO timezone field]   |
+-----------------------------------------------------------------------+
| +-------------------------------------------------------------------+ |
| | Warehouse Switcher (UNCONDITIONAL — all 9 roles) (SettingsSection)| |
| | [Central Depot (Active)] [Demo Warehouse -> Open/Launch]          | |
| |                                      [+ Create Custom Warehouse]  | |
| +-------------------------------------------------------------------+ |
| +-------------------------------------------------------------------+ |
| | Warehouse Name (editable: System Admin only; read-only otherwise) | |
| | [ Central Depot                                                 ] | |
| |-------------------------------------------------------------------| |
| | 2-80 characters.                                         [ Save ] | |
| +-------------------------------------------------------------------+ |
| +-------------------------------------------------------------------+ |
| | Address (optional)                                                | |
| | [ 10 Logistics Ave, Kyiv                                        ] | |
| |-------------------------------------------------------------------| |
| | Optional physical address.                               [ Save ] | |
| +-------------------------------------------------------------------+ |
| +-------------------------------------------------------------------+ |
| | Sandbox Reset (Owner of Sandbox) OR Danger Zone (Owner of Custom) | |
| | [ErrorAlert: centered warning icon]        [Reset / Delete -> Modal]|
| |   Modal: centered warning icon, NO Cancel, >=44px pending-safe X  | |
| +-------------------------------------------------------------------+ |
+-----------------------------------------------------------------------+
```

### SCR-11 — Warehouse Topology

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| default | Authorized member opens `/{locale}/w/{warehouseId}/topology` (`AC-12`): `Zone` cards sorted alphabetically by `Zone` code in **2 equal-width columns** on `>= 768 px` (1 column on `< 768 px`), clicking a `Zone` card filters the `Bin` table synced with the non-truncating Zone dropdown (clicking active card again clears filter), all `Bin` table headers & cells left-aligned with icon-only action buttons (`>= 32 × 32 px` desktop, `>= 44 × 44 px` mobile, `aria-label` + tooltip) | `WorkspaceShell`, `FilterBar`, `SelectField` (non-truncating desktop / zero-overflow mobile), `DataTable` (left-aligned + icon-only actions), `StatusBadge`, `Button` | wireframe below |
| modal-open (Create/Edit Zone or Bin) | Actor opens create/edit modal (`AC-12`): bottom-pinned action footer, horizontally aligned multi-column inputs even when labels wrap across lines | `FormDialog` (pinned bottom footer + aligned multi-col grid), `TextField`, `SelectField`, `Button` | wireframe below |
| confirm-modal (Operational Deactivate / Freeze) | Actor deactivates or freezes a `Bin` (`AC-08`): operational modal **retains explicit `Cancel` button** (`hideCancel={false}` default) + `>= 44 px` `X` | `ConfirmDialog` (default with `Cancel`), `Button` | — |
| empty | Zero zones or zero bins match active zone/search filter | `EmptyState` (with Reset filter or Create CTA) | — |
| loading | Initial load or filter refresh | `PageSkeleton` (`table`) | — |
| error (`400` / `403` / `404` / `409`) | Validation error inside modal, frozen-bin guard, or non-member `404` | `ErrorAlert` (centered icon), `TextField` | — |

```text
+-----------------------------------------------------------------------+
| WorkspaceShell -> Warehouse Topology (SCR-11)   [+ Zone] [+ Bin]      |
+-----------------------------------------------------------------------+
| ZONES (alphabetical by code, 2 equal cols >=768px / 1 col <768px):    |
| +-------------------------------+  +-------------------------------+  |
| | [A1] Main Storage (Active) *  |  | [B1] Bulk Reserve             |  | <- click filters Bins
| +-------------------------------+  +-------------------------------+  |
| +-------------------------------+  +-------------------------------+  |
| | [Q1] Quarantine               |  | [R1] Receiving Dock           |  |
| +-------------------------------+  +-------------------------------+  |
+-----------------------------------------------------------------------+
| FilterBar: [Search...] [Zone: A1 - Main Storage (no truncation) v]    |
+-----------------------------------------------------------------------+
| Bin Table (ALL headers & cells left-aligned; icon-only Actions):      |
| Address       | Zone | Seq | Status   | Actions                       |
| A1-01-01-1-A  | A1   | 10  | [Active] | [Eye] [Pencil] [Lock] [Trash] | <- aria-label + tooltip
+-----------------------------------------------------------------------+
| Entity FormDialog: aligned 2-col inputs (wrapped labels)              |
|                    [bottom-pinned footer: Cancel | Save]              |
+-----------------------------------------------------------------------+
```

### SCR-12 — Inventory & Stock Balances

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| default | Authorized member opens `/{locale}/w/{warehouseId}/inventory` (`AC-08`, `AC-12`): `Stock Movement Ledger`, `Putaway Rules`, and `FEFO / FIFO Allocation` preview actions positioned **beneath the page description** (not crowding heading), `Unplaced only` (`Лише нерозміщені`) filter renders on a single non-wrapping line, non-truncating dropdowns (`0 px` mobile overflow), and explicit **UTC** expiry cutoff indicator | `WorkspaceShell`, `Button` (action bar beneath subtitle), `FilterBar`, `SelectField`, `CheckboxField` (non-wrapping `Unplaced only`), `StatusBadge` (`UTC`), `DataTable` | wireframe below |
| confirm-modal (Operational adjustment / move) | Actor opens operational confirmation modal (`AC-08`): **retains explicit `Cancel` button** (`hideCancel={false}`) | `ConfirmDialog` (default with `Cancel`), `FormDialog` | — |
| empty | No stock balances match active filters | `EmptyState` (Reset filters CTA) | — |
| loading | Initial load or filter update | `PageSkeleton` (`table`) | — |
| error (`403` / `404`) | Unauthorized mutation or non-member warehouse hidden (`404`) | `ErrorAlert` (centered icon) | — |

```text
+-----------------------------------------------------------------------+
| WorkspaceShell -> Inventory & Stock Balances (SCR-12)      [UTC]      |
| Concise page description...                                           |
| [Stock Movement Ledger] [Putaway Rules] [FEFO / FIFO Allocation]      | <- moved BELOW description
+-----------------------------------------------------------------------+
| FilterBar: [Search SKU...] [Zone v (no trunc)] [x] Unplaced only      | <- single-line non-wrapping
+-----------------------------------------------------------------------+
| DataTable (Stock Balances, tabular-nums, UTC expiry badge)            |
+-----------------------------------------------------------------------+
```

### SCR-13 — Recount Queue & Audit

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| default | Authorized member opens Audit / `Recount Queue` (`Черга перерахунків` / `Контрольний перерахунок`, EN `Recount Queue` / `Stock Recount`, `AC-13`): displays clearer canonical bilingual labels across nav, headings, task types, and command palette while preserving `Inventory Auditor` hidden-expected-balance secrecy and UTC expiry routing (`AC-08`) | `WorkspaceShell`, `DataTable`, `StatusBadge` (`UTC`), `Button`, `BarcodeScanInput` | wireframe below |
| empty | No open or in-progress recount tasks | `EmptyState` | — |
| loading | Initial load | `PageSkeleton` (`table`) | — |
| error (`403` / `404` / `409`) | Task already claimed or non-member warehouse hidden | `ErrorAlert` (centered icon) | — |

```text
+-----------------------------------------------------------------------+
| WorkspaceShell -> Recount Queue / Черга перерахунків (SCR-13)         |
| (Blind-count secrecy preserved: zero expected balances shown)         |
| DataTable / Task cards: Stock Recount / Контрольний перерахунок       |
+-----------------------------------------------------------------------+
```

### SCR-14 — WMS Glossary

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| default | Any of the **9 operational roles** opens `/{locale}/w/{warehouseId}/glossary` under Administration (`AC-13`): top search input + prominent `Open System Guide` (`SCR-15`) button + **2-column reference table/grid** on `>= 768 px` (left = canonical WMS term + acronyms, right = plain-language operational definition in `uk` or `en`; stacks to 1-column cards on `< 768 px` with `0 px` horizontal overflow), zero live stock data | `WorkspaceShell`, `TextField` (top search input), `Button` (`Open System Guide -> SCR-15`), `StatusBadge` (acronyms) | wireframe below |
| filtered | Actor types a query: instantaneous (`<= 50 ms`, `0` extra network/DB queries) case-insensitive match across term titles, definitions, and English acronyms (`ASN`, `FEFO`, `FIFO`, `SKU`, `Recount Queue`) in both locales (`AC-13`) | `TextField`, filtered 2-col list | — |
| empty (zero matches) | Search query matches `0` glossary entries (`AC-14`): localized empty state + 1-click `Reset search` button | `EmptyState` (with 1-click Reset `Button`) | wireframe below |
| loading | Initial server page load | `PageSkeleton` (`card`) | — |
| error (`404` non-member) | `Account Holder` without active `Seat` requests glossary (`AC-16`): hides warehouse existence completely | `not-found` | — |

```text
+-----------------------------------------------------------------------+
| WorkspaceShell -> Glossary / Довідник (SCR-14)    [Open System Guide] | <- -> SCR-15
+-----------------------------------------------------------------------+
| [ Search terms, definitions, or acronyms (ASN, FEFO, FIFO, SKU)...  ] | <- <=50ms, 0 queries
+-----------------------------------------------------------------------+
| 2-COLUMN DIRECTORY (>=768px; stacked 1-col cards <768px):             |
| Term (left)               | Operational Definition (right)            |
|---------------------------|-------------------------------------------|
| Recount Queue             | Claimable Stock Recount tasks verifying   |
| (Stock Recount)           | bins without revealing expected stock...  |
| FEFO / FIFO Allocation    | Earliest expiry first (UTC)...            |
+-----------------------------------------------------------------------+
| ZERO-MATCH STATE: EmptyState ("No matching terms") + [Reset search]   |
+-----------------------------------------------------------------------+
```

### SCR-15 — Role-Scoped System Guide

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| default (Full A-to-Z — Admin / Manager / Dispatcher) | Active `System Administrator`, `Warehouse Manager / Supervisor`, or `WMS Operator / Dispatcher` opens `/{locale}/w/{warehouseId}/glossary/guide` via `SCR-14` button or `CommandPalette` (no separate sidebar link, `AC-15`): displays complete step-by-step A-to-Z operational manual (Warehouse -> Zone -> Bin -> SKU -> Packaging -> Partner -> Putaway Rule -> ASN -> Outbound Order -> Cycle Count -> full role task execution) with `Back to Glossary` (`SCR-14`) and direct links to workspace screens | `WorkspaceShell`, `Button` (`<- Back to Glossary`), `StatusBadge` (active role scope badge) | wireframe below |
| default (Role-Specific — Floor Roles) | Active `Receiver`, `Picker / Storekeeper`, `Checker`, `Packer`, `Loader / Shipper`, or `Inventory Auditor` opens `SCR-15` (`AC-16`): dynamically displays **exclusively** chapters & task flows for the live `activeRole` (hiding admin setup and unrelated roles; preserving `Inventory Auditor` blind-count secrecy; updates immediately on `Role Switcher` change) | `WorkspaceShell`, `Button` (`<- Back to Glossary`), `StatusBadge` (active role scope badge) | wireframe below |
| loading | Initial server page load or `Role Switcher` re-render | `PageSkeleton` (`card`) | — |
| error (`404` non-member) | `Account Holder` without active `Seat` requests guide (`AC-16`): hides warehouse existence completely | `not-found` | — |
| empty | `N/A: every one of the 9 canonical operational roles has >= 1 static guide chapter in guide.json` | — | — |

```text
+-----------------------------------------------------------------------+
| WorkspaceShell -> System Guide / Посібник (SCR-15) [<- Back Glossary] |
| Active scope: [Warehouse Manager — Full A-to-Z] OR [Receiver — Role]  |
+-----------------------------------------------------------------------+
| Chapter 1: Initial Warehouse Setup (hidden for floor roles)           |
|   1. Create Custom Warehouse -> 2. Create Zones -> 3. Generate Bins   |
| Chapter N: Role Task Execution (live-filtered strictly by activeRole) |
|   Step-by-step workflow grounded in live app + [Open Screen] links    |
+-----------------------------------------------------------------------+
```

## New components

| Component | Why no existing primitive fits | Registered in design-system |
|---|---|---|
| `SettingsSectionCard` | Structured 3-band settings card (section heading + short description, input body, footer guidance + right-aligned Save action) reused across `SCR-08`, `SCR-09`, and `SCR-10`; existing `AuthCard` is centered auth-only and `MetricCard` is KPI-only. | pending (`/sdd:implement`) |
