---
status: approved
feature_size: "M"
updated_at: "2026-12-25"
---

# UX flows — landing-pricing-brand

> User flows for every UI-touching §4 user story, produced by `ux-flows` (after `clarify`, before
> `design`) and read by `design` (evidence for the target-surface + UI-architecture decisions),
> `sequences` (UI-driven flows align on SCR ids), `screens` (details every inventory row) and
> `plan-tests` (the e2e-through-UI paths). **Always markdown + mermaid `flowchart`**, whatever the
> design tool — this artifact is flow-altitude, not visual design.

## Platform decisions

- **Posture:** responsive-both — per `docs/design-system.md` (100% functional parity across mobile `< 768px`, tablet `768px–1023px`, and desktop `>= 1024px`).
- **Navigation shape:** Public marketing header sticks to the top on desktop (`>= 768px`) and collapses navigation, theme, sign-in, and start-free controls into a touch-safe mobile menu below `768px`; authenticated workspace keeps the existing adaptive sidebar/mobile drawer shell plus a persistent command-palette trigger.
- **Motion posture:** Continuous 3D isometric box-loop motion runs only on the desktop landing hero (`>= 1024px`) when reduced motion is not requested; mobile, tablet, compact headers, sidebar, and reduced-motion views display a static mark inside the same reserved square per breakpoint.
- **Modality choices:** Simulated Paid (`$19.99/month`) upgrade uses an in-place two-step modal dialog (confirm simulation → in-dialog confirmation) rather than a separate checkout route; workspace navigation shortcut uses a single-layer modal command palette (closing the mobile navigation drawer before opening so only one focus trap is active).
- **Non-UI / excluded user stories:** `US-07` (`AC-13`, automated crawler indexing, sitemap, robots directives, and OpenGraph tags) has no human-facing interactive screen flow and is deferred to `design` / `api` / `plan-tests`.

## Screen inventory

| ID | Screen | Purpose | Entry | Exit |
|---|---|---|---|---|
| SCR-01 | Public Landing Page | Present `RackLoop` hero, workflow loop, value sections, Sandbox CTA, and uncluttered footer in `uk`/`en` | Site root for `Public Visitor` (or expired session), footer links, logo click for guest | `SCR-02`, `SCR-03`, `SCR-05`, `SCR-09` |
| SCR-02 | Public Product Overview Page | Present the five core product pillars, honest MVP exclusions, and dual CTAs without duplicating the landing hero | Header/footer link from `SCR-01`/`SCR-03`, command palette `SCR-08` | `SCR-01` (guest logo), `SCR-03`, `SCR-05` (guest CTA / onboarding logo), `SCR-07` (signed-in logo / return), `SCR-09` |
| SCR-03 | Public Pricing Page | Display accessible 10-row Free (`$0/month`) vs. Paid (`$19.99/month` concept simulation) comparison matrix | Header/footer from `SCR-01`/`SCR-02`, `SCR-06` plans link, command palette `SCR-08` | `SCR-04`, `SCR-01`/`SCR-02`, `SCR-05` (guest CTA), `SCR-07` (signed-in return) |
| SCR-04 | Simulated Upgrade Dialog | Two-step honest simulation dialog (disclose zero charges / no card fields → confirm notice + contextual next step) | Paid CTA on `SCR-03` | `SCR-03` (cancel/close, repeatable), `SCR-05` (guest sign-up), `SCR-07` (signed-in return) |
| SCR-05 | Auth & Onboarding Entry | Existing sign-in, sign-up, and onboarding screens updated with `RackLoop` brand mark and tokens | Start-free / Sign-in / Sandbox CTAs from `SCR-01`–`SCR-04` | `SCR-07` (after auth / Sandbox launch), `SCR-01`/`SCR-03` |
| SCR-06 | Account Settings | Existing account profile/quotas screen updated with `RackLoop` brand and honest `"View plans"` link | User/settings menu in `SCR-07` | `SCR-03`, `SCR-07` |
| SCR-07 | Workspace Shell & Screens | Existing 9-role warehouse workspace updated with `RackLoop` brand, WCAG contrast, fonts, and palette trigger | Authenticated redirect from root/`SCR-05`, return action from `SCR-02`–`SCR-04`, `SCR-08` selection | `SCR-08`, `SCR-06`, `SCR-02`, `SCR-03`, `SCR-09`, `SCR-10` |
| SCR-08 | Workspace Navigation Command Palette | Instant role-filtered navigation, quick actions, bilingual alias search, and allowed role switches | Shortcut key (`KeyK` + modifier) or header/mobile trigger on `SCR-07` | `SCR-07` (route/role/close/Escape), `SCR-02`, `SCR-03` |
| SCR-09 | Localized Not-Found Recovery Page | Plain-language missing-page screen (including direct handling of invalid locale prefixes in Ukrainian) | Unknown route or invalid locale from any surface | `SCR-01` (guest via root) or `SCR-07` (signed-in via root redirect) |
| SCR-10 | Localized Error Recovery Page | Plain-language runtime-failure recovery screen (plus standalone Ukrainian root fallback) with retry and opaque code | Unhandled failure inside `SCR-07` or public pages | Retry active screen, or root (`SCR-01` / `SCR-07`) |

## Flows

### Flow: US-01 — Explore RackLoop as a Public Visitor

```mermaid
flowchart TD
    A["SCR-01 Public Landing Page"] --> B{"Viewport & motion preference"}
    B -->|"Desktop >= 1024 px, motion allowed"| C["SCR-01 Animated 3D box-loop hero"]
    B -->|"Mobile / tablet < 1024 px or reduced motion"| D["SCR-01 Static mark in reserved box"]
    C --> E{"Visitor action"}
    D --> E
    E -->|"Switch uk / en or Light / Dark"| A
    E -->|"Open mobile menu (< 768 px)"| F["SCR-01 Collapsed navigation menu"]
    F --> E
    E -->|"Inspect product overview"| G["SCR-02 Public Product Overview Page"]
    G -->|"View pricing"| H["SCR-03 Public Pricing Page"]
    G -->|"Start free"| I["SCR-05 Auth & Onboarding Entry"]
    E -->|"View pricing"| H
    E -->|"Start free / Sign in / Try Sandbox"| I
    I -->|"Existing 1-click Sandbox launch"| J["SCR-07 Workspace Shell & Screens"]
    E -->|"Missing route"| K["SCR-09 Localized Not-Found Recovery Page"]
    K -->|"Return home"| A
```

An unauthenticated `Public Visitor` arrives at `SCR-01` (Ukrainian default). On desktop (`>= 1024 px`) with motion enabled, the hero animates the 3D isometric box-loop mark inside a fixed box; on mobile/tablet or when reduced motion is active, the static mark renders in its reserved breakpoint box. From the sticky header (or the touch-safe mobile menu below `768 px`) and uncluttered footer, the visitor can toggle language or theme, navigate to `SCR-02` to inspect the five core pillars and honest MVP exclusions, open `SCR-03` to compare plans, or follow the Start Free / Sign In / Sandbox CTAs into `SCR-05` (standard registration leading to the existing one-click Sandbox launch on onboarding and then `SCR-07`). Unknown addresses lead directly to `SCR-09` with a return-home action.

### Flow: US-02 — Compare Plans and Test Simulated Paid Upgrade

```mermaid
flowchart TD
    A{"Entry point"} -->|"From landing / overview footer or header"| B["SCR-03 Public Pricing Page"]
    A -->|"From account settings View plans link"| C["SCR-06 Account Settings"]
    C --> B
    B --> D{"Actor selects Paid CTA?"}
    D -->|"No — inspect 10-row matrix or toggle uk / en"| B
    D -->|"Yes — open simulated upgrade"| E["SCR-04 Simulated Upgrade Dialog (Disclose)"]
    E -->|"Cancel or dismiss"| B
    E -->|"Confirm simulation"| F["SCR-04 Simulated Upgrade Dialog (Confirmed)"]
    F -->|"Close (repeatable demo, Free quotas unchanged)"| B
    F -->|"Guest: Create free account"| G["SCR-05 Auth & Onboarding Entry"]
    F -->|"Signed-in: Return to workspace"| H["SCR-07 Workspace Shell & Screens"]
```

A `Public Visitor` or `Account Holder` reaches `SCR-03` from `SCR-01`/`SCR-02` or via the updated `"View plans"` link on `SCR-06` (no longer labeled "coming soon"). `SCR-03` presents the accessible 10-row comparison of real `$0/month` Free quotas versus `$19.99/month` Paid concept targets. Selecting the Paid CTA opens `SCR-04` step 1, disclosing zero real charges and zero payment inputs; cancelling returns cleanly to `SCR-03`. Confirming transitions `SCR-04` in place to step 2 explaining that real Free-tier quotas remain enforced, with a contextual next action (sign up via `SCR-05` for a guest, return to `SCR-07` for an `Account Holder`) and a close action returning to `SCR-03` so the demo remains repeatable without flipping the real Free-tier badge on `SCR-06`.

### Flow: US-03 — Navigate Consistently as an Account Holder

```mermaid
flowchart TD
    A{"Session state on navigation"} -->|"Valid active session -> root / sign-in / sign-up"| B["SCR-07 Workspace Shell & Screens"]
    A -->|"Valid active session -> pricing or overview"| C["SCR-02 Public Product Overview Page / SCR-03 Public Pricing Page"]
    C -->|"Click RackLoop logo or Return to workspace"| B
    A -->|"Expired or invalid cookie -> public page"| E["SCR-01 / SCR-02 / SCR-03 (Guest mode)"]
    E -->|"No error, no redirect loop"| F["SCR-05 Auth & Onboarding Entry"]
```

An `Account Holder` with a valid active session who hits the site root, sign-in, or sign-up routes is redirected straight to their active warehouse (`SCR-07`) or onboarding (`SCR-05`) without seeing guest marketing or login forms. Visiting `SCR-02` or `SCR-03` directly renders the public page with a primary `"Return to workspace"` action, and clicking the `RackLoop` logo in `PublicHeader` or `WorkspaceShell` navigates directly to the active warehouse overview (`SCR-07`, or `SCR-05` onboarding if none exists)—smoothly scrolling to top when already on that target page and scrolled down. A visitor carrying an expired or invalid session cookie is treated cleanly as a guest on `SCR-01`, `SCR-02`, and `SCR-03` with zero errors and zero redirect loops.

### Flow: US-04 — Experience Unified RackLoop Brand Across Workspace

```mermaid
flowchart TD
    A{"Surface opened"} -->|"Public pages"| B["SCR-01 / SCR-02 / SCR-03"]
    A -->|"Auth & onboarding"| C["SCR-05 Auth & Onboarding Entry"]
    A -->|"Account settings"| D["SCR-06 Account Settings"]
    A -->|"Any of 9 roles inside warehouse"| E["SCR-07 Workspace Shell & Screens"]
    B --> F{"Toggle locale (uk / en) or theme (Light / Dark)"}
    C --> F
    D --> F
    E --> F
    F -->|"Verify brand mark, fonts & contrast"| G["Unified RackLoop surface (static mark in shell/auth/account, readable WCAG contrast, tabular numbers)"]
```

Across every surface—public pages (`SCR-01`–`SCR-03`), authentication and onboarding (`SCR-05`), account settings (`SCR-06`), and all nine-role warehouse views (`SCR-07`)—switching between `uk`/`en` and Light/Dark preserves the `RackLoop` wordmark, lightweight static logo mark inside headers and sidebar, matching full-Cyrillic display and body typography, tabular numeric alignment, and WCAG-compliant contrast on elevated and active-navigation surfaces.

### Flow: US-05 — Jump Quickly via Role-Aware Command Palette

```mermaid
flowchart TD
    A["SCR-07 Workspace Shell & Screens"] --> B{"Trigger source"}
    B -->|"Shortcut pressed while focus inside input / scanner / combobox / other dialog"| C["SCR-07 Shortcut ignored (scan safe)"]
    B -->|"Mobile menu drawer open -> tap palette trigger"| D["Close drawer first -> single focus trap"]
    D --> E["SCR-08 Workspace Navigation Command Palette"]
    B -->|"Header trigger or physical KeyK shortcut (uk / en layout)"| E
    E --> F{"User input"}
    F -->|"Empty query"| G["Grouped items for current activeRole only"]
    F -->|"Type uk/en query or alias"| H{"Matches found?"}
    H -->|"No"| I["SCR-08 Empty state"]
    H -->|"Yes"| J["SCR-08 Filtered permitted items (0 entity data)"]
    G --> K{"Selection or dismiss"}
    J --> K
    K -->|"Escape / repeat shortcut / backdrop tap"| L["SCR-07 Focus restored to header/menu trigger"]
    K -->|"Select permitted route or sub-page"| M["SCR-07 Target route (or SCR-02 / SCR-03)"]
    K -->|"Quick action: switch language (preserve path) / Light / Dark"| L
    K -->|"Select allowed role switch"| N["Clear client cache + preserve Active Task/Cart Banner + enforce Inventory Auditor redaction"]
    N --> L
```

Inside `SCR-07`, pressing the physical `KeyK` modifier shortcut works identically on Ukrainian and English keyboard layouts (and toggles the palette closed if already open), but is strictly ignored whenever focus sits inside a barcode scan input, text field, dropdown, combobox, editable area, or another open dialog so scanners never cause accidental navigation. On mobile, tapping the trigger inside the drawer closes the drawer first before opening `SCR-08` so only one focus trap exists. `SCR-08` displays grouped navigation destinations filtered strictly to the currently active role (including `settings` for `Leave Warehouse`, omitting restricted destinations even for multi-role holders until switched), quick actions (language switch preserving path, Light/Dark toggles, `SCR-02`, `SCR-03`), and allowed role switches—with zero entity names or stock totals. Selecting a role switch reuses the existing role-switch path (clearing cached queries, preserving `Active Task/Cart Banner`, enforcing `Inventory Auditor` redaction). Dismissing restores focus to the persistent visible header or mobile menu trigger.

### Flow: US-06 — Recover Safely From Missing Pages and Unexpected Errors

```mermaid
flowchart TD
    A{"Failure type"} -->|"Unknown route or invalid locale prefix"| B["SCR-09 Localized Not-Found Recovery Page (direct, no redirect)"]
    A -->|"Runtime failure inside locale layout"| C["SCR-10 Localized Error Recovery Page (uk or en)"]
    A -->|"Root-shell failure outside locale layout"| D["SCR-10 Standalone Ukrainian root recovery"]
    B -->|"No raw internals shown; Return home"| E{"Active session?"}
    C -->|"Optional opaque ref code; Retry"| F["Retry active route"]
    C -->|"Return home"| E
    D -->|"Retry / Return home"| E
    E -->|"No"| G["SCR-01 Public Landing Page"]
    E -->|"Yes (existing root redirect)"| H["SCR-07 Workspace Shell & Screens"]
```

When a `Public Visitor` or `Account Holder` hits a missing address or invalid locale prefix, `SCR-09` responds directly with localized Ukrainian or English guidance (defaulting to Ukrainian without redirecting first). Unexpected failures inside a locale render `SCR-10` with plain-language guidance, an optional short opaque support reference code, and retry/return-home actions; root-shell failures render standalone Ukrainian recovery. Return-home always points to the site root so authenticated users automatically re-enter `SCR-07` with zero extra session queries on the error page, and raw error details or stack traces never appear.

## AC coverage

| AC | Shown by | Notes |
|---|---|---|
| AC-01 | Flow US-01 → `SCR-01` → menu/overview/pricing/CTA/footer | Sticky header, mobile menu `< 768px`, workflow sections, standard sign-up Sandbox handoff, uncluttered footer |
| AC-02 | Flow US-01 → `SCR-01` viewport/motion decision | Animated `>= 1024px` without reduced motion; static on `< 1024px` / reduced motion inside fixed boxes |
| AC-03 | Flow US-02 → `SCR-06` → `SCR-03` | Accessible 10-row Free vs. Paid (concept) comparison matrix; honest `"View plans"` link from `SCR-06` |
| AC-03b | Flow US-01 → `SCR-02` | Public product overview: 5 core pillars, honest MVP exclusions, dual CTAs |
| AC-04 | Flow US-02 → `SCR-03` → `SCR-04` (Disclose → Confirmed) | Zero charges/cards, in-dialog confirmation, contextual next step, repeatable demo, Free quotas unchanged |
| AC-05 | Flow US-03 → valid-session branches | Root/auth redirect to `SCR-07`; `SCR-02`/`SCR-03` stay open with workspace return CTA & logo → `SCR-02` |
| AC-06 | Flow US-03 → expired/invalid cookie branch | Degrades cleanly to guest view on `SCR-01`–`SCR-03` with zero redirect loops |
| AC-07 | Flow US-04 → `SCR-01`–`SCR-03`, `SCR-05`–`SCR-07` | Unified `RackLoop` wordmark, static mark in shell/auth/account, Cyrillic fonts, WCAG contrast, tabular figures |
| AC-08 | Flow US-05 → `SCR-07` → `SCR-08` (grouped/filtered/quick actions) | Bilingual alias search, empty state, path-preserving language switch, Light/Dark toggles, single focus trap |
| AC-09 | Flow US-05 → `SCR-08` `activeRole` filtering | Omits unauthorized destinations even for multi-role holders until switched; server guards remain authoritative |
| AC-10 | Flow US-05 → `SCR-08` role-switch branch | Clears client cache, preserves `Active Task/Cart Banner`, keeps `Inventory Auditor` redaction, zero entity data |
| AC-11 | Flow US-05 → scanner/input ignore + drawer close + focus restore | Physical `KeyK` on `uk`/`en` layouts, toggle close, ignores inputs/scanners/dialogs, restores trigger focus |
| AC-12 | Flow US-06 → `SCR-09` & `SCR-10` | Direct non-redirecting missing-page screen, standalone `uk` root fallback, opaque ref code, zero leaked internals |
| AC-13 | N/A: crawler/metadata contract (`US-07`) | No human-facing UI screen; verified in `design` / `plan-tests` via sitemap, robots, and non-indexing headers |
| AC-14 | Flow US-01 → `SCR-01`, Flow US-02 → `SCR-03`, Flow US-05 → `SCR-08`, Flow US-06 → `SCR-09`/`SCR-10` | Cross-cutting copy parity, zero stale placeholders, exact quotas, zero out-of-scope claims (gated by D4) |
