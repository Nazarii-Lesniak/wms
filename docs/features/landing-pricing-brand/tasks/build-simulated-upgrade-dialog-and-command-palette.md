---
id: T6
title: "Build SimulatedUpgradeDialog (SCR-04) and CommandPalette (SCR-08) primitives"
layer: "ui"
deps: ["T2", "T3"]
blocks: ["T8", "T10", "T12"]
acs: ["AC-04", "AC-08", "AC-09", "AC-10", "AC-11"]
files_hint: ["src/shared/ui/simulated-upgrade-dialog.tsx", "src/shared/ui/command-palette.tsx"]
owner: "Frontend Lead"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T6 — Build SimulatedUpgradeDialog (SCR-04) and CommandPalette (SCR-08) primitives

## Place in the sequence

- **Blocked by:** T2, T3 · **Blocks:** T8 (SCR-02 & SCR-03), T10 (SCR-07 shell & Palette), T12 (design-system registration) · **Wave:** 2 (runs in parallel with T4).
- **Lane:** Own lane (`src/shared/ui/simulated-upgrade-dialog.tsx`, `src/shared/ui/command-palette.tsx`).

## Why (user story)

> **As a** System Administrator, Warehouse Manager / Supervisor, WMS Operator / Dispatcher, Receiver, Picker / Storekeeper, Checker, Packer, Loader / Shipper, or Inventory Auditor
> **I want** to open an instant navigation command palette via keyboard shortcut or header/mobile trigger to search and open permitted pages, switch language or theme, and switch among my allowed roles—without interfering with barcode scanning
> **So that** I can navigate multi-module workflows faster while preserving strict role boundaries, blind-count secrecy, and active-work warnings.
>
> — `spec.md §4, US-05, verbatim` · full text: [spec.md](../spec.md)

This task delivers both new interactive Radix Dialog primitives: the 2-step zero-charge `SimulatedUpgradeDialog` (`SCR-04`, `US-02`) and the in-memory, scanner-safe, role-aware `CommandPalette` (`SCR-08`, `US-05`).

## Inlined context

> `SCR-04` step 1 (disclose): `StatusBadge` (`Concept simulation`), `ErrorAlert` (info: zero real charges / zero card fields), `Button` (`Cancel`, `Confirm demo upgrade`). Step 2 (confirmed): `StatusBadge` (success), contextual `Button` (`Create free account` / `Return to workspace`), `Button` (`Close` — leaves `SCR-03` repeatable). Zero inputs, zero billing calls, zero quota mutations.
>
> — `screens.md §SCR-04, abridged` · full text: [screens.md](../screens.md)

> `SCR-08`: runs `100%` in memory (`<= 50 ms`, `0` network/DB queries), listens on physical `event.code === "KeyK"` + `Ctrl`/`Cmd` (toggles closed if already open), ignores inputs / `BarcodeScanInput` / textareas / selects / comboboxes / `contenteditable` / other open dialogs, filters strictly by `activeRole` using `WORKSPACE_NAVIGATION_GROUPS` + bilingual alias keywords, traps focus, restores focus to persistent trigger on dismiss, and delegates role switching via callback.
>
> — `sad.md §4 & §6, Critical flow 2, abridged` · full text: [sad.md](../sad.md)

**Fallback:** insufficient or contradicted by the code → read [spec.md](../spec.md) · [sad.md](../sad.md) · [screens.md](../screens.md) · [ADR-0002](../adr/0002-single-rbac-navigation-registry-and-in-memory-palette.md) and follow it. Do not guess.

## Data delta

No DB changes.

## API contract

Internal — no API surface. `SCR-04` is ephemeral client state; `SCR-08` invokes the caller's `onSwitchRole(targetRole)` callback (wired in T10 to existing `switchActiveRoleAction`).

## Acceptance criteria

### AC-04 — domain invariant

> **Given** a `Public Visitor` or `Account Holder` views the Paid (`$19.99/month`) column on the public pricing page
> **When** the actor selects the simulated upgrade action and confirms inside the dialog
> **Then** the dialog clearly states that this is a portfolio concept simulation with zero real charges and zero payment fields, transitions to an in-dialog confirmation step explaining that real Free-tier quotas remain enforced, offers a contextual next action (create a free account for a `Public Visitor`, or return to workspace for an `Account Holder`) plus a close button that leaves the pricing page repeatable for another demo walkthrough, never requests card or billing personal data, and never flips the actor's real plan label in account settings or raises enforced Free-tier warehouse, `Seat`, `Bin`, or `SKU` quotas even after a page refresh.
>
> — `spec.md §5, AC-04, verbatim` · full text: [spec.md](../spec.md)

### AC-08 — happy path

> **Given** an authenticated `Account Holder` works inside a warehouse with any granted operational role
> **When** the actor opens the workspace navigation command palette via the keyboard shortcut or the visible header/mobile trigger and views or filters entries using a Ukrainian or English query
> **Then** the system immediately displays grouped entries (permitted navigation, quick actions, and allowed role switches) strictly filtered for the currently active role (including permitted sub-pages such as stock ledger, putaway rules, discrepancy adjustments, quarantine, analytics, staff, and warehouse settings—keeping warehouse settings reachable for every role solely to allow leaving a warehouse), matches substring queries across both the active-language label and short bilingual keyword aliases in memory with zero entity lookups, shows a concise empty state when nothing matches, preserves the current screen and active filters when switching language, exposes direct Light and Dark theme switches, leaves warehouse switching and `Sandbox Reset` to the existing header switcher and settings controls, and supports pointer or keyboard selection with focus trapped inside the dialog until closed via Escape, repeat shortcut press, backdrop tap, or selection.
>
> — `spec.md §5, AC-08, verbatim` · full text: [spec.md](../spec.md)

### AC-09 — authorization

> **Given** an invited `Account Holder` holds only `Picker / Storekeeper` inside a `Custom Warehouse`, OR a `Warehouse Owner` / multi-role `Account Holder` currently operates under a restricted active role such as `Picker / Storekeeper` or `Inventory Auditor`
> **When** the actor opens the workspace navigation command palette and searches for restricted screens or other roles
> **Then** the system omits destinations outside the currently active role (such as quarantine dispositions, analytical dashboard, staff management, or audit adjustments — requiring an explicit role-switch item first even for multi-role holders), restricts role-switch actions strictly to roles actually granted to that actor (or all nine roles for the `Warehouse Owner` / `Sandbox Warehouse`), and enforces server-side access denial even if a restricted address is typed directly into the browser.
>
> — `spec.md §5, AC-09, verbatim` · full text: [spec.md](../spec.md)

### AC-10 — cross-context

> **Given** an `Account Holder` holding multiple roles (such as a `Warehouse Owner` or multi-role member) currently has an in-progress picking task or non-empty transit cart, or is currently operating as `Inventory Auditor`
> **When** the actor triggers a role switch through the workspace navigation command palette
> **Then** the system runs the exact same role-switch flow as the header `Role Switcher`, clearing stale client-side query results, preserving and displaying the `Active Task/Cart Banner`, hiding expected stock balances, `SKU` lists, and variance hints whenever `Inventory Auditor` is active, and never displaying stock counts or entity labels inside command-palette results.
>
> — `spec.md §5, AC-10, verbatim` · full text: [spec.md](../spec.md)

### AC-11 — domain invariant

> **Given** a `Receiver`, `Picker / Storekeeper`, or `Inventory Auditor` works on either the English or Ukrainian keyboard layout and has keyboard focus inside a barcode scan input, text field, dropdown, combobox, editable region, or another open dialog, or opens the palette from inside the mobile navigation drawer
> **When** the physical shortcut key combination matching the command-palette trigger fires (working identically on Ukrainian and English keyboard layouts, and toggling closed if the command palette itself is already open) or the mobile trigger is tapped
> **Then** the system ignores the shortcut while focused inside an input, barcode terminal, combobox, or another open dialog so scanned digits never trigger navigation, closes the mobile navigation drawer before opening the command palette so only one focus trap is active, restores keyboard focus to the persistent visible header trigger (or mobile menu button if the drawer is closed) when dismissed, and requires explicit item selection before navigating.
>
> — `spec.md §5, AC-11, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Build `src/shared/ui/simulated-upgrade-dialog.tsx` reusing `@radix-ui/react-dialog`, `StatusBadge`, `ErrorAlert`, and `Button`; implement step 1 (`disclose`) → step 2 (`confirmed`) reset cleanly on close so demo stays repeatable.
- [ ] Build `src/shared/ui/command-palette.tsx` reusing `@radix-ui/react-dialog`, `StatusBadge`, `EmptyState`, and `Button` with keyboard navigation (`ArrowUp`/`ArrowDown`/`Enter`/`Escape`), substring matching over active label + bilingual aliases, and `>= 44 px` mobile hit targets.
- [ ] Export a pure helper `shouldIgnorePaletteShortcut(event)` guarding `input`, `textarea`, `select`, `[contenteditable="true"]`, `[role="combobox"]`, `[data-barcode-input]`, and any other open `[role="dialog"]` (while allowing repeat `KeyK` toggle when the palette itself is open).
- [ ] Restore focus to the provided `returnFocusRef` on dismiss (`Escape`, repeat `KeyK`, backdrop tap), skipping focus restore when navigating to a new route.

## Edge cases

| Case | Behaviour |
|---|---|
| `Ctrl+K` / `⌘K` on Ukrainian layout (`л`) | Matches physical `event.code === "KeyK"` identically on `uk` and `en`. |
| Shortcut pressed inside `BarcodeScanInput` or another modal | Ignored completely; scanned digits never trigger navigation. |
| Re-opening `SCR-04` after confirming & closing | Resets cleanly to step 1 (`disclose`) for repeat demo walkthroughs. |
| Empty query match in `SCR-08` | Shows `EmptyState` noting restricted pages require switching active role. |

## Definition of Done

- [ ] Unit/component tests verify `SCR-04` 2-step reset/no-input invariant, `SCR-08` `activeRole` filtering, bilingual alias filter `< 50 ms`, `shouldIgnorePaletteShortcut()`, and focus restore
- [ ] Zero network requests emitted by either component
- [ ] `pnpm typecheck` + `pnpm lint` clean
