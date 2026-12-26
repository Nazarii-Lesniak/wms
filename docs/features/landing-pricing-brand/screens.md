---
status: draft
feature_size: "M"
tool: "code"
updated_at: "2026-12-25"
---

# Screens — landing-pricing-brand

> The canonical **screen manifest** — every screen (`SCR-01`–`SCR-10` from [ux-flows.md](./ux-flows.md)) in every derived state — produced by `screens` and read by `tasks`, `implement`, and `review`. Downstream stages reference **only this manifest** — never raw design files.
>
> **Note on existing open questions (`spec.md §8`):** Final verbatim `uk`/`en` copy (D4) awaits owner sign-off before the UI copy task in `implement`. Footer external contact links default to the GitHub repository link + internal navigation links only (no fabricated emails or dead links) pending owner confirmation.

## Source

- **Tool:** `code` (from `docs/design-system.md` frontmatter — no MCP degradation)
- **File:** inline markdown wireframes below

## Screens

### SCR-01 — Public Landing Page

**Route:** `/[locale]` (`uk` default, `en`) when unauthenticated or carrying an expired/invalid session cookie (`AC-01`, `AC-02`, `AC-06`, `AC-07`, `AC-14`). Authenticated valid sessions redirect server-side to active warehouse or onboarding (`AC-05`).

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| default (desktop `>= 1024 px`, motion allowed) | Guest opens `/uk` or `/en` with `prefers-reduced-motion: no-preference` (`AC-01`, `AC-02`) | `LocaleLayout`, `BaseCursorSurface`, `NEW: PublicHeader`, `NEW: RackLoopLogo` (animated `200×200`), `Button`, `StatusBadge`, `NEW: PublicFooter` | wireframe `SCR-01 default` below |
| default-static (`< 1024 px` or reduced motion) | Mobile/tablet viewport or `prefers-reduced-motion: reduce` (`AC-02`) | `LocaleLayout`, `BaseCursorSurface`, `NEW: PublicHeader`, `NEW: RackLoopLogo` (static `160×160` mobile / `200×200` tablet), `Button`, `StatusBadge`, `NEW: PublicFooter` | wireframe `SCR-01 mobile` below |
| mobile-menu-open (`< 768 px`) | Visitor taps menu toggle on mobile header (`AC-01`) | `NEW: PublicHeader` (sheet/drawer with `min-h-11` targets: Overview, Pricing, Theme, Sign in, Start free), `NEW: RackLoopLogo` (static `32×32`), `Button` | wireframe `SCR-01 mobile-menu` below |
| expired-cookie-guest | Stale/invalid session cookie on `/uk` or `/en` (`AC-06`, `sad.md §6` Critical flow 1) | Same guest composition as `default`; zero error banner, zero redirect loop | wireframe `SCR-01 default` below |
| loading | `N/A: SSR Server Component renders full hero & sections on initial response with reserved logo square (CLS <= 0.1)` | — | — |
| empty | `N/A: Marketing landing copy is static bilingual catalog content (never empty)` | — | — |
| error | Unexpected runtime failure bubbles to `SCR-10` (`AC-12`) | See `SCR-10` | `SCR-10` |

```text
SCR-01 default (desktop >= 1024 px)
+-------------------------------------------------------------------------+
| [Logo 32x32 RackLoop]  Overview  Pricing   [uk|en] [Theme] [Sign in] [Start free] |
+-------------------------------------------------------------------------+
|                                                                         |
|  H1: RackLoop (Manrope)                    +-------------------------+  |
|  Bilingual value prop (Inter)              |  RackLoopLogo 200x200   |  |
|  [Start free]  [Try Sandbox]               |  (3D box-loop animated) |  |
|                                            +-------------------------+  |
|  [Honest portfolio / $0 ceiling pill]                                   |
+-------------------------------------------------------------------------+
|  Alternating Workflow Loop & Operational Value Sections                 |
|  1. Receiving -> Putaway -> Picking -> Packing -> Shipping              |
|  2. Blind Cycle Counts & Zero-Sum 3-Counter Stock Ledger                |
|  3. 9 Fixed Operational Roles & Resettable Solo Sandbox Warehouse       |
|  CTA band: [Explore features]  [View pricing]  [Start free]             |
+-------------------------------------------------------------------------+
|  RackLoop (static 32x32) | Product (Overview, Pricing) | Links (GitHub) |
+-------------------------------------------------------------------------+

SCR-01 mobile (< 768 px) & mobile-menu-open
+----------------------------------+    +----------------------------------+
| [Logo 32x32] [uk|en] [≡ Menu]    |    | [Logo 32x32] [uk|en] [✕ Close]   |
+----------------------------------+    +----------------------------------+
|  +--------------------+          |    |  Product overview  (>= 44 px)    |
|  | RackLoopLogo       |          |    |  Pricing           (>= 44 px)    |
|  | 160x160 (static)   |          |    |  Theme: Light/Dark (>= 44 px)    |
|  +--------------------+          |    |  [Sign in]         (>= 44 px)    |
|  H1: RackLoop                    |    |  [Start free]      (>= 44 px)    |
|  Value prop                      |    +----------------------------------+
|  [Start free]      (>= 44 px)    |
|  [Try Sandbox]     (>= 44 px)    |
|  Stacked workflow sections       |
|  Stacked uncluttered footer      |
+----------------------------------+
```

---

### SCR-02 — Public Product Overview Page

**Route:** `/[locale]/features` (`uk`, `en`) — open to both `Public Visitor` and `Account Holder` (`AC-03b`, `AC-05`, `AC-06`, `AC-07`, `AC-14`). Header `RackLoopLogo` links to `/[locale]/features` for signed-in users so clicking it never unexpectedly bounces them out (`AC-05`).

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| default (guest) | Unauthenticated visitor or expired cookie opens `/[locale]/features` (`AC-03b`, `AC-06`) | `LocaleLayout`, `BaseCursorSurface`, `NEW: PublicHeader` (Sign in + Start free; logo → `SCR-01`), `NEW: RackLoopLogo` (static `32×32`), `StatusBadge`, `Button`, `NEW: PublicFooter` | wireframe `SCR-02 default` below |
| default (signed-in) | Active session visits `/[locale]/features` (`AC-05`) | Same layout; `NEW: PublicHeader` + bottom CTA band switch primary action to `Return to workspace` and logo links to `SCR-02` | wireframe `SCR-02 default` below |
| loading | `N/A: SSR Server Component reads session once and renders static pillar catalog immediately (CLS <= 0.1)` | — | — |
| empty | `N/A: Five product pillars and exclusion list are static bilingual catalog content` | — | — |
| error | Unexpected runtime failure bubbles to `SCR-10` (`AC-12`) | See `SCR-10` | `SCR-10` |

```text
SCR-02 default (desktop / responsive stack on mobile)
+-------------------------------------------------------------------------+
| [Logo 32x32 RackLoop] Overview Pricing  [uk|en] [Theme]                 |
|   guest: [Sign in] [Start free]   |   signed-in: [Return to workspace]  |
+-------------------------------------------------------------------------+
|  Concise intro (no hero duplicate) — Manrope H1 + Inter lead            |
+-------------------------------------------------------------------------+
|  5 Core Product Pillars (1-col mobile, 2-col tablet/desktop grid)       |
|  [1. Topology & Catalog]        [2. Zero-Sum 3-Counter Stock Ledger]    |
|  [3. Inbound & Outbound Loop]   [4. Blind Cycle Counts & Analytics]     |
|  [5. Solo Sandbox Warehouse & 9 Fixed Operational Roles]                |
+-------------------------------------------------------------------------+
|  Honest MVP Exclusions (StatusBadge neutral + bullet list)              |
|  No live billing · No wave picking · No nested LPNs · No EDI            |
+-------------------------------------------------------------------------+
|  Dual CTAs: [View pricing -> SCR-03]                                    |
|             guest: [Create free account -> SCR-05]                      |
|             signed-in: [Return to workspace -> SCR-07]                  |
+-------------------------------------------------------------------------+
|  NEW: PublicFooter                                                      |
+-------------------------------------------------------------------------+
```

---

### SCR-03 — Public Pricing Page

**Route:** `/[locale]/pricing` (`uk`, `en`) — open to `Public Visitor` and `Account Holder` (`AC-03`, `AC-04`, `AC-05`, `AC-06`, `AC-07`, `AC-14`). Entry from `SCR-01`, `SCR-02`, footer, `SCR-06` (`"View plans"` — no `"coming soon"`), or `SCR-08`.

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| default (guest) | Guest or expired cookie views `/[locale]/pricing` (`AC-03`, `AC-06`) | `LocaleLayout`, `BaseCursorSurface`, `NEW: PublicHeader` (logo → `SCR-01`), `StatusBadge` (`Concept / Coming Soon` on Paid), `Button` (Free → `SCR-05`; Paid → opens `SCR-04`), `NEW: PublicFooter` | wireframe `SCR-03 default` below |
| default (signed-in) | Active session views `/[locale]/pricing` (`AC-03`, `AC-05`) | Same matrix; header logo → `SCR-02`, primary CTA → `Return to workspace` (`SCR-07`), Free card shows `Current plan` neutral note | wireframe `SCR-03 default` below |
| mobile-matrix (`< 768 px`) | Mobile viewport renders accessible horizontal/stacked 10-row comparison (`>= 44 px` CTAs, `tabular-nums`) | Semantic `<table>` with `<th>` row/col headers inside scrollable wrapper, icon + text labels (never icon-only) | wireframe `SCR-03 mobile` below |
| loading | `N/A: SSR Server Component reads live quota constants and optional session check immediately` | — | — |
| empty | `N/A: Fixed 2-tier, 10-row comparison matrix always renders` | — | — |
| error | Unexpected runtime failure bubbles to `SCR-10` (`AC-12`) | See `SCR-10` | `SCR-10` |

```text
SCR-03 default (desktop >= 768 px)
+-------------------------------------------------------------------------+
| [NEW: PublicHeader]                                                     |
+-------------------------------------------------------------------------+
|  Pricing — transparent portfolio comparison                             |
|  +---------------------------+  +------------------------------------+  |
|  | Free — $0 / month         |  | Paid — $19.99 / month              |  |
|  | Real enforced quotas      |  | [StatusBadge: Concept / Simulated] |  |
|  | guest: [Start free]       |  | No real charges · No card required |  |
|  | signed-in: [Current plan] |  | [Preview Paid plan -> SCR-04]      |  |
|  +---------------------------+  +------------------------------------+  |
|                                                                         |
|  Semantic <table> — 10-Row Matrix (tabular-nums, icon + text labels)    |
|  Capability                      | Free ($0)         | Paid ($19.99*)   |
|  1. Owned Custom Warehouses      | 1                 | Up to 10*        |
|  2. Solo Sandbox Warehouse       | 1 (1-click reset) | 1 (1-click reset)|
|  3. Seats                        | Up to 5           | Up to 50*        |
|  4. Active Bins                  | Up to 100         | Up to 2,000*     |
|  5. SKUs                         | Up to 200         | Up to 5,000*     |
|  6. 9 Roles + Role Switcher      | Included          | Included         |
|  7. uk/en + Light/Dark           | Included          | Included         |
|  8. 3-way Scan + Simulate Scan   | Included          | Included         |
|  9. Label printing               | Standard          | Branded*         |
| 10. Analytics & support          | Core + self-serve | Exports + prio.* |
|  * Concept simulation targets only — Free quotas remain enforced.       |
+-------------------------------------------------------------------------+
| [NEW: PublicFooter]                                                     |
+-------------------------------------------------------------------------+

SCR-03 mobile (< 768 px): stacked tier cards (>= 44 px CTAs) above
horizontally scrollable semantic 10-row <table> with sticky first column.
```

---

### SCR-04 — Simulated Upgrade Dialog

**Trigger:** Clicking Paid simulation CTA on `SCR-03` (`AC-04`, `sad.md §6` `US-02`). Ephemeral client-only two-step modal (`0` network/DB calls, `0` payment inputs, `0` quota mutations).

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| default (step 1 — disclose) | User clicks Paid CTA on `SCR-03` (`AC-04`) | `NEW: SimulatedUpgradeDialog` (Radix Dialog), `StatusBadge` (`Concept simulation`), `ErrorAlert` (info tone: zero real charges / zero card fields), `Button` (`Cancel`, `Confirm demo upgrade`) | wireframe `SCR-04 step-1` below |
| success (step 2 — confirmed) | User clicks `Confirm demo upgrade` (`AC-04`) | `NEW: SimulatedUpgradeDialog`, `StatusBadge` (success: simulation confirmed), contextual `Button` (`Create free account` for guest / `Return to workspace` for signed-in), `Button` (`Close`) | wireframe `SCR-04 step-2` below |
| cancelled | User clicks `Cancel`, backdrop, or presses `Escape` (`AC-04`) | Dialog closes cleanly; `SCR-03` stays interactive and repeatable | `SCR-03` |
| loading | `N/A: Zero backend/billing requests; step transition is immediate in memory` | — | — |
| empty | `N/A: Static two-step disclosure dialog` | — | — |
| error | `N/A: No external call or validation failure possible (zero input fields)` | — | — |

```text
SCR-04 step-1 (disclose)                 SCR-04 step-2 (confirmed)
+------------------------------------+   +------------------------------------+
| [Concept simulation]          [✕]  |   | [Simulation confirmed]        [✕]  |
| Preview Paid plan ($19.99/mo)      |   | Demo upgrade preview complete      |
|                                    |   |                                    |
| [i] Portfolio concept simulation.  |   | Real Free-tier quotas remain       |
|     No real charges, no invoice,   |   | enforced (1 warehouse, 5 Seats,    |
|     no credit card or billing      |   | 100 Bins, 200 SKUs). Account plan  |
|     information is requested.      |   | label does NOT change.             |
|                                    |   |                                    |
| [Cancel]  [Confirm demo upgrade]   |   | [Close]  [Create free account /    |
|                                    |   |           Return to workspace]     |
+------------------------------------+   +------------------------------------+
```

---

### SCR-05 — Auth & Onboarding Entry (Brand Rollout)

**Routes:** `/[locale]/sign-in`, `/[locale]/sign-up`, `/[locale]/onboarding` (existing screens — `AC-05`, `AC-07`, `AC-13` `PRIVATE_ROBOTS` + `X-Robots-Tag`). Layout/behavior unchanged beyond brand tokens, fonts, and replacing hardcoded `"WMS"` in `AuthCard` with static `RackLoopLogo`.

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| default | Guest opens sign-in/sign-up, or signed-in user without warehouse opens onboarding (`AC-07`) | `LocaleLayout`, `BaseCursorSurface`, `AuthCard` (updated: static `RackLoopLogo` `32×32` + `RackLoop` wordmark), `TextField`, `Button`, `ErrorAlert` | wireframe `SCR-05 default` below |
| validation / error | Existing form validation & auth errors (`auth-warehouses-shell`) | `TextField` (invalid), `ErrorAlert` (existing `uk`/`en` messages, WCAG Dark/Light contrast) | unchanged existing states |
| loading | Existing pending submit state | `Button` (pending/disabled) | unchanged existing states |
| empty | `N/A: Form-driven entry screens (onboarding offers Create Warehouse + 1-click Sandbox launch)` | — | — |
| authenticated-redirect | Valid session hits `/sign-in` or `/sign-up` (`AC-05`) | Server redirect to `SCR-07` or `/onboarding` (no form flash) | `sad.md §6` Critical flow 1 |

```text
SCR-05 default (AuthCard branded update)
+-----------------------------------------+
|         [Logo 32x32 RackLoop]           |
|      (replaces hardcoded "WMS")         |
|  Manrope Heading + Inter helper copy    |
|  [existing Sign-in / Sign-up /          |
|   Onboarding form & Sandbox launch CTA] |
+-----------------------------------------+
```

---

### SCR-06 — Account Settings (Brand Rollout + Honest Plans Link)

**Route:** `/[locale]/account` (existing screen — `AC-03`, `AC-04`, `AC-07`, `AC-13` `PRIVATE_ROBOTS`). Preserves `a[href="/en/pricing"]` contract (`tests/e2e/auth-warehouses-shell.spec.ts:102`).

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| default | Signed-in user opens account settings (`AC-03`, `AC-07`) | `LocaleLayout`, `BaseCursorSurface`, `NEW: RackLoopLogo` (static `32×32` in header), `StatusBadge` (`Free` plan — never flipped by `SCR-04`), `Button`, `TextField` | wireframe `SCR-06 default` below |
| loading / error | Existing profile load & save feedback | `PageSkeleton`, `ErrorAlert`, `Toast` | unchanged existing states |
| empty | `N/A: Authenticated account always has user record & Free plan quota summary` | — | — |

```text
SCR-06 default (header brand + honest link)
+-------------------------------------------------------------------------+
| [Logo 32x32 RackLoop] Account Settings             [Return to workspace]|
+-------------------------------------------------------------------------+
|  Plan: [StatusBadge: Free ($0/mo)]                                      |
|  Link: "View plans" -> /[locale]/pricing  (no "coming soon" text)       |
|  [Existing profile, password, Google link & owned warehouse quota form] |
+-------------------------------------------------------------------------+
```

---

### SCR-07 — Workspace Shell & Screens (Brand Rollout + Palette Trigger)

**Routes:** `/[locale]/w/[warehouseId]/**` (all 9 roles — `AC-07`, `AC-08`, `AC-09`, `AC-10`, `AC-11`, `AC-13` `PRIVATE_ROBOTS`). Upgrades tokens (`--color-nav-active-surface`, `--color-nav-active-ink`, `--color-accent-text`), fonts (`Manrope` + `Inter`), static `RackLoopLogo`, and adds persistent `CommandPalette` trigger.

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| default (desktop expanded / collapsed rail) | Authenticated member works in warehouse (`AC-07`, `AC-08`) | `WorkspaceShell`, `NEW: RackLoopLogo` (static `32×32` + wordmark / icon rail mark), `ActiveCartBanner`, `Button` (visible palette trigger `Ctrl+K`/`⌘K`), `DataTable`, `MetricCard`, `StatusBadge` | wireframe `SCR-07 desktop` below |
| mobile-drawer-open (`< 768 px`) | Mobile operator opens navigation drawer (`AC-11`) | `WorkspaceShell` drawer with `NEW: RackLoopLogo`, role-filtered nav items, `CommandPalette` trigger button (closes drawer first before opening `SCR-08`) | wireframe `SCR-07 mobile` below |
| restricted-url-denied / redacted | Direct URL probe outside `activeRole` (`AC-09`, `sad.md §6` `US-05` guard) | `ErrorAlert` (hard page-level denial for `quarantine`/`analytics`/`staff`) or shipped redacted view for `inventory_auditor`; `ActiveCartBanner` stays visible | `sad.md §6` `US-05` |
| role-switch-error | Ungranted role or store failure during switch (`AC-10`, `sad.md §6` `US-05` guard) | `ErrorAlert` / `Toast` with retry guidance; previous `activeRole`, `ActiveCartBanner`, and Auditor redaction retained | `sad.md §6` `US-05` |
| empty / loading | Existing Suspense & empty views per module | `PageSkeleton`, `EmptyState` | unchanged existing states |

```text
SCR-07 desktop (>= 1024 px)
+---------------------+---------------------------------------------------+
| [Logo 32x32]        | [Warehouse Switcher]  [🔍 Search (Ctrl+K / ⌘K)]   |
|  RackLoop           |         [Role Switcher] [uk|en] [Theme] [Account] |
+---------------------+---------------------------------------------------+
|  Workspace          | [ActiveCartBanner — warning slot if active work]  |
|  > Overview (active |---------------------------------------------------|
|    WCAG nav tokens) |                                                   |
|  Operations         |  Existing module screen                           |
|  Inventory          |  (Manrope headings, Inter body, tabular-nums)     |
|  Administration     |                                                   |
|    Settings (all    |                                                   |
|    roles: Leave WH) |                                                   |
+---------------------+---------------------------------------------------+

SCR-07 mobile (< 768 px)
+----------------------------------+
| [≡ Menu] [Logo 32x32] [🔍] [Role]|   <- tapping [🔍] opens SCR-08 directly
+----------------------------------+      tapping [🔍] inside drawer closes
| [ActiveCartBanner if active]     |      drawer FIRST -> single focus trap
|  Existing module screen          |
+----------------------------------+
```

---

### SCR-08 — Workspace Navigation Command Palette

**Trigger:** Physical `event.code === "KeyK"` + `Ctrl`/`Cmd` (works on `uk`/`en` layouts; toggles closed if already open; ignored inside inputs, `BarcodeScanInput`, textareas, selects, comboboxes, `contenteditable`, or another open dialog) OR clicking the visible header/mobile trigger (`AC-08`–`AC-11`, `sad.md §6` Critical flow 2).

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| default (empty query) | Palette opens with zero typed text (`AC-08`, `AC-09`) | `NEW: CommandPalette` (Radix Dialog, trapped focus), `TextField` (search input, auto-focused), `StatusBadge` (active role indicator), grouped buttons (`>= 44 px` mobile) strictly for `activeRole` (Navigation incl. sub-pages + `Settings` for `Leave Warehouse`, Quick Actions: `uk`/`en` keeping path, Light/Dark, `SCR-02`, `SCR-03`, Allowed Role Switches) | wireframe `SCR-08 default` below |
| filtered | User types `uk`/`en` label or bilingual alias keyword (`<= 50 ms`, `0` network/DB calls, `AC-08`) | `NEW: CommandPalette` displaying matching grouped items (zero entity names, zero SKUs, zero stock totals) | wireframe `SCR-08 default` below |
| empty | Query matches zero permitted items for `activeRole` (`AC-08`) | `NEW: CommandPalette`, `EmptyState` (concise no-match message + note that restricted pages require switching role) | wireframe `SCR-08 empty` below |
| switching-role | User selects an allowed role switch (`AC-10`) | Palette closes; calls `switchActiveRoleAction` + `queryClient.clear()`; retains `ActiveCartBanner` and `Inventory Auditor` redaction | `SCR-07` |
| dismissed | `Escape`, repeat `KeyK`, or backdrop tap (`AC-11`) | Palette closes and restores focus to persistent header trigger (or mobile menu button if triggered from closed drawer) | `SCR-07` |
| loading | `N/A: 100% in-memory filter over WORKSPACE_NAVIGATION_GROUPS (0 network/DB calls)` | — | — |
| error | Role-switch server failure returns to `SCR-07` with `ErrorAlert`/`Toast` (`sad.md §6` `US-05`) | See `SCR-07` (`role-switch-error`) | `SCR-07` |

```text
SCR-08 default (modal overlay)             SCR-08 empty
+--------------------------------------+   +--------------------------------------+
| [🔍 Type page, action or role... ]   |   | [🔍 zzz-no-match                   ] |
|  Active role: [Picker / Storekeeper] |   +--------------------------------------+
+--------------------------------------+   |                                      |
|  NAVIGATION (activeRole only)        |   |  No matching commands for this role. |
|  > Overview                          |   |  Restricted pages require switching  |
|  > Inbound / Tasks / Outbound        |   |  your active role first.             |
|  > Inventory ledger / Putaway rules  |   |                                      |
|  > Settings (Leave Warehouse)        |   +--------------------------------------+
|  QUICK ACTIONS                       |   | Esc to close · ↑↓ to move · ↵ open   |
|  > Switch language (uk <-> en)       |   +--------------------------------------+
|  > Light theme / Dark theme          |
|  > Product overview / Pricing        |
|  SWITCH ROLE (granted roles only)    |
|  > Switch to: ...                    |
+--------------------------------------+
| Esc to close · ↑↓ to move · ↵ open   |
+--------------------------------------+
```

---

### SCR-09 — Localized Not-Found Recovery Page

**Routes:** `src/app/[locale]/not-found.tsx` (matched via `src/app/[locale]/[...rest]/page.tsx` for unknown paths inside `uk`/`en`) AND standalone `src/app/not-found.tsx` (Ukrainian fallback for invalid locale prefixes with **no** redirect chain first — `AC-12`, `ADR-0003`).

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| default (`uk`/`en` inside locale) | Unknown route under `/uk/*` or `/en/*` (`AC-12`) | `LocaleLayout`, `BaseCursorSurface`, `NEW: RackLoopLogo` (static `32×32`), `StatusBadge` (`404`), `Button` (`Return home` → `/`) | wireframe `SCR-09 default` below |
| default-root-standalone (`uk` only) | Invalid locale prefix (e.g. `/fr/pricing`) bypassing redirect (`AC-12`, `ADR-0003`) | Standalone `<html><body>` importing `globals.css`, `NEW: RackLoopLogo` (static `32×32`), `StatusBadge` (`404`), `Button` (`Повернутися на головну` → `/`) | wireframe `SCR-09 default` below |
| loading | `N/A: Immediate static recovery view with zero session/DB queries` | — | — |
| empty | `N/A: Fixed recovery message and return action` | — | — |
| error | `N/A: Recovery surface itself — leaks zero raw paths, IDs, or stack traces` | — | — |

```text
SCR-09 default (centered card, mobile/desktop)
+-----------------------------------------+
|         [Logo 32x32 RackLoop]           |
|           [StatusBadge: 404]            |
|  Page not found / Сторінку не знайдено  |
|  Concise plain-language guidance.       |
|  (Zero raw URLs, IDs, or internals.)    |
|                                         |
|         [Return home -> /]              |
+-----------------------------------------+
```

---

### SCR-10 — Localized Error Recovery Page

**Routes:** `src/app/[locale]/error.tsx` (`uk`/`en` inside `LocaleLayout`) AND standalone `src/app/global-error.tsx` (Ukrainian root-shell fallback — `AC-12`, `sad.md §6` `US-06`). Never renders `error.message`, stack traces, SQL, or UUIDs.

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| default (with optional opaque digest) | Unhandled runtime error inside locale layout (`AC-12`) | `LocaleLayout`, `BaseCursorSurface`, `NEW: RackLoopLogo` (static `32×32`), `ErrorAlert` (danger tone, generic message + optional opaque `error.digest` ref code), `Button` (`Retry` → `reset()`), `Button` (`Return home` → `/`) | wireframe `SCR-10 default` below |
| default-root-standalone (`uk` only) | Root-shell failure before `LocaleLayout` loads (`AC-12`) | Standalone `<html><body>` importing `globals.css`, `NEW: RackLoopLogo` (static `32×32`), `ErrorAlert` (danger tone, Ukrainian copy + optional opaque `error.digest`), `Button` (`Спробувати ще раз`), `Button` (`Повернутися на головну` → `/`) | wireframe `SCR-10 default` below |
| loading | `N/A: Immediate error boundary render (zero session/DB queries)` | — | — |
| empty | `N/A: Always displays plain-language message + Retry + Return home` | — | — |
| error | `error.digest` omitted cleanly when absent (no `"undefined"` label) | Same as `default` without ref-code line | wireframe `SCR-10 default` below |

```text
SCR-10 default (centered card, mobile/desktop)
+-----------------------------------------+
|         [Logo 32x32 RackLoop]           |
|  [ErrorAlert: Something went wrong.     |
|   Try again or return to the home page. |
|   Reference: <opaque digest if any>]    |
|  (Never error.message, stack, or SQL.)  |
|                                         |
|    [Retry]        [Return home -> /]    |
+-----------------------------------------+
```

## New components

Every `NEW:` primitive introduced above (`implement` registers each back into `docs/design-system.md §Component inventory` with its `file:line` anchor once materialized):

| Component | Why no existing primitive fits | Registered in design-system |
|---|---|---|
| `RackLoopLogo` | No shared brand mark primitive exists; requires pure SVG + Motion 15 3-box isometric loop (`>= 1024 px` desktop hero animated, static elsewhere inside fixed breakpoint boxes, `reducedMotion="user"`). | pending |
| `PublicHeader` | `WorkspaceShell` is authenticated multi-tenant chrome; public marketing pages need a sticky top bar with guest/signed-in CTAs, locale/theme switches, and a `< 768 px` mobile menu drawer. | pending |
| `PublicFooter` | No footer primitive exists in inventory; needed for uncluttered bilingual navigation, pricing, and links across `SCR-01`–`SCR-03`. | pending |
| `SimulatedUpgradeDialog` | `ConfirmDialog` is a single-step confirm/cancel prompt; `SCR-04` needs an in-place two-step flow (disclose zero charges/cards → confirmed notice with contextual next step and repeatable Close). | pending |
| `CommandPalette` | No keyboard-driven command palette exists; requires physical `KeyK` listener ignoring inputs/scanners/dialogs, in-memory bilingual alias search (`<= 50 ms`, `0` network calls), grouped role-filtered items, focus trap, and trigger focus restore. | pending |
