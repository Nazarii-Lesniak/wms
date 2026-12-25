---
id: T10
title: "Upgrade SCR-07 workspace shell with RackLoopLogo, WCAG tokens, and CommandPalette"
layer: "ui"
deps: ["T2", "T3", "T4", "T6"]
blocks: ["T12", "T13"]
acs: ["AC-07", "AC-08", "AC-09", "AC-10", "AC-11"]
files_hint: ["src/shared/ui/workspace-shell.tsx", "src/modules/warehouses/presentation/workspace-shell-client.tsx", "src/shared/ui/index.ts"]
owner: "Frontend Lead"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T10 — Upgrade SCR-07 workspace shell with RackLoopLogo, WCAG tokens, and CommandPalette

## Place in the sequence

- **Blocked by:** T2, T3, T4, T6 · **Blocks:** T12 (design-system registration), T13 (verification suite) · **Wave:** 3 (parallel with T5, T9, T11).
- **Lane:** Own lane (`workspace-shell.tsx`, `workspace-shell-client.tsx`, `src/shared/ui/index.ts`).

## Why (user story)

> **As a** System Administrator, Warehouse Manager / Supervisor, WMS Operator / Dispatcher, Receiver, Picker / Storekeeper, Checker, Packer, Loader / Shipper, or Inventory Auditor
> **I want** to open an instant navigation command palette via keyboard shortcut or header/mobile trigger to search and open permitted pages, switch language or theme, and switch among my allowed roles—without interfering with barcode scanning
> **So that** I can navigate multi-module workflows faster while preserving strict role boundaries, blind-count secrecy, and active-work warnings.
>
> — `spec.md §4, US-05, verbatim` · full text: [spec.md](../spec.md)

This task integrates the static `RackLoopLogo`, WCAG active-navigation tokens, persistent palette trigger, mobile drawer coordination, and `CommandPalette` (`SCR-08`) into the live authenticated workspace shell (`SCR-07`).

## Inlined context

> `SCR-07`: desktop sidebar & mobile header show static `RackLoopLogo` (`32×32`); active nav links switch from failing `bg-[var(--color-info-surface)] text-[var(--color-accent)]` (`2.57:1` Dark) to `bg-[var(--color-nav-active-surface)] text-[var(--color-nav-active-ink)]` (`>= 4.5:1`); tapping palette trigger inside mobile drawer closes drawer first so only one focus trap is active; selecting a role switch invokes existing `handleRoleSwitch` (`switchActiveRoleAction` + `queryClient.clear()`), keeping `ActiveCartBanner` and `Inventory Auditor` redaction intact.
>
> — `screens.md §SCR-07 & sad.md §6, Critical flow 2, abridged` · full text: [screens.md](../screens.md)

**Fallback:** insufficient or contradicted by the code → read [spec.md](../spec.md) · [sad.md](../sad.md) · [screens.md](../screens.md) · [ADR-0002](../adr/0002-single-rbac-navigation-registry-and-in-memory-palette.md) and follow it. Do not guess.

## Data delta

No DB changes.

## API contract

Reuses existing Server Action (`contracts/api-sync-report.md §Section A`):
- `switchActiveRoleAction({ locale, warehouseId, targetRole })` (`src/modules/warehouses/presentation/shell-actions.ts:16`).

## Acceptance criteria

### AC-07 — happy path

> **Given** a `Public Visitor` views any public page (landing, product overview, or pricing) or an `Account Holder` uses any workspace screen, authentication screen, onboarding screen, or account settings screen in either Ukrainian or English and switches between Light and Dark themes
> **When** headings, body copy, numeric stock tables, navigation links, and the brand mark render
> **Then** the system displays the `RackLoop` wordmark and static lightweight logo mark in workspace, authentication, onboarding, and account headers and sidebar, applies the Industrial Slate + Cobalt color tokens with readable contrast on elevated and active-navigation surfaces, renders Ukrainian Cyrillic headings and English text seamlessly in matching display and body fonts without mismatched system fallback glyphs, and keeps numeric counters aligned in tabular figures.
>
> — `spec.md §5, AC-07, verbatim` · full text: [spec.md](../spec.md)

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

- [ ] Export `RackLoopLogo`, `PublicHeader`, `PublicFooter`, `SimulatedUpgradeDialog`, and `CommandPalette` from `src/shared/ui/index.ts`.
- [ ] Update `src/shared/ui/workspace-shell.tsx` to render static `RackLoopLogo` in desktop sidebar (expanded + collapsed icon rail) and mobile header, plus optional header/drawer palette trigger ref slots.
- [ ] Update `src/modules/warehouses/presentation/workspace-shell-client.tsx` to: (a) switch active nav classes to `--color-nav-active-surface` / `--color-nav-active-ink`, (b) render `CommandPalette` driven by `getVisibleCommandPaletteItems(activeRole)` and `switchableRoles`, (c) close mobile drawer before opening palette, (d) reuse `handleRoleSwitch` (`switchActiveRoleAction` + `queryClient.clear()`), and (e) remove duplicate manual non-admin `settings` append now handled declaratively by `roles.ts`.

## Edge cases

| Case | Behaviour |
|---|---|
| Role switch fails on server (`FORBIDDEN` / `INTERNAL_ERROR`) | Retains previous `activeRole`, `ActiveCartBanner`, and Auditor redaction with existing error notice. |
| Mobile drawer open → user taps palette trigger | Drawer closes first; only `CommandPalette` dialog trap is active; dismissing restores focus to mobile menu button. |

## Definition of Done

- [ ] Unit/component tests cover drawer-close coordination, role-switch reuse with `queryClient.clear()`, and removal of failing `2.57:1` Dark active-nav class
- [ ] `pnpm typecheck` + `pnpm lint` clean
