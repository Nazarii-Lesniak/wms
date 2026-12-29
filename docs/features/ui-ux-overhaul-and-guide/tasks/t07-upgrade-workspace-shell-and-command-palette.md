---
id: T7
title: "Upgrade viewport-locked WorkspaceShell, localStorage sidebar, and centered CommandPalette"
layer: "ui"
deps: ["T3", "T5"]
blocks: ["T8", "T9", "T11", "T12"]
acs: ["AC-10", "AC-11"]
files_hint:
  - "src/shared/ui/workspace-shell.tsx"
  - "src/shared/ui/command-palette.tsx"
  - "src/modules/warehouses/presentation/workspace-shell-client.tsx"
  - "src/modules/analytics/presentation/operational-overview-client.tsx"
owner: "Nazarii Lesniak"
estimate: "L"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T7 — Upgrade viewport-locked WorkspaceShell, localStorage sidebar, and centered CommandPalette

## Place in the sequence

- **Blocked by:** T3 (Shared UI primitives), T5 (`glossary`/`guide` nav entries & `Recount Queue` copy) · **Blocks:** T8, T9, T11, T12 · **Wave:** 3.
- **Lane:** Own lane (`WorkspaceShell` & `CommandPalette` — `SCR-07`).

## Why (user story)

> **As a** Warehouse Owner, System Administrator, Warehouse Manager / Supervisor, WMS Operator / Dispatcher, Receiver, Picker / Storekeeper, Checker, Packer, Loader / Shipper, or Inventory Auditor
> **I want** independent viewport scrolling for the sidebar navigation and main page content, a bottom-pinned user footer showing my owner or role context badge beneath my name, a hidden native sidebar scrollbar paired with subtle top and bottom overflow fade indicators, ergonomic sidebar collapse and expand controls, a right-aligned header `Role Switcher`, `Online` / `Offline` polling indicators in both languages, and a viewport-centered command palette whose arrow-key navigation scrolls off-screen items into view
> **So that** daily warehouse operations stay comfortable on desktop and mobile without scroll interference, stuck popovers, or cramped headers.
>
> — `spec.md §4, US-04, abridged` · full text: [spec.md](../spec.md)

This task upgrades `WorkspaceShell`, `WorkspaceShellClient`, `CommandPalette`, and the live polling badge to match `SCR-07` in `screens.md`.

## Inlined context

> `SCR-07`: Desktop `h-screen overflow-hidden` independent sidebar/main scrolling; bottom-pinned user footer with user name + context badge directly beneath (`Warehouse Owner` for owner even when previewing another role, active role for non-owners); hidden native scrollbar (`scrollbar-none`) + top/bottom overflow fade cues; collapse icon opposite logo, expand icon on logo hover when collapsed, single-click resize-border collapse (drag still resizes), empty-rail click expand, icon-only collapsed Account Settings, SSR-safe `localStorage`-persisted sidebar width/collapse/default-collapsed nav groups + active-route auto-expand, auto-closing controlled rail Popovers; header removes Theme/Language/Warehouse switcher and places `Role Switcher` on right edge; `Online`/`Offline` badge in both locales; viewport-centered `CommandPalette` with `scrollIntoView` on Up/Down.
>
> — `screens.md §Screens, SCR-07 & ADR-0002, abridged` · full text: [screens.md](../screens.md)

> **Hard rule:** `0` extra DB/network queries on sidebar interaction or CommandPalette filtering (`<= 50 ms`); SSR-safe `localStorage` hydration holding `CLS <= 0.1`; preserve scanner-input guard & `Inventory Auditor` blind-count secrecy.
>
> — `spec.md §6 & sad.md §11, abridged` · full text: [sad.md](../sad.md)

**Fallback:** insufficient or contradicted by the code -> read [screens.md](../screens.md), [spec.md](../spec.md), [ADR-0002](../adr/0002-use-hybrid-app-router-embedded-account-and-local-sidebar-state.md).

## Data delta

No DB changes.

## API contract

- Consumes `PATCH /api/v1/warehouses/{warehouseId}/active-role` (`switchActiveRole`) from header `Role Switcher`.

— `contracts/openapi.yaml, switchActiveRole, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

### AC-10 — happy

> **Given** an authenticated warehouse member works inside the workspace shell on desktop or mobile in Ukrainian or English
> **When** the member scrolls long sidebar navigation or main page content, collapses or expands the desktop sidebar, interacts with navigation groups or collapsed icon-rail popovers, or inspects the header and sidebar footer
> **Then** on desktop the sidebar navigation region and main page content scroll independently within the viewport without scrolling each other, the user profile block (showing the user's name, their context badge directly beneath the name—always `Warehouse Owner` for the warehouse's owner even when previewing another role via the `Role Switcher`, and the currently active role for non-owner members—Account Settings, and sign-out) stays pinned to the bottom of the sidebar while only the navigation region scrolls, the sidebar navigation list hides the native scrollbar and shows subtle top and bottom overflow fade indicators when items overflow, the expanded sidebar shows a collapse icon opposite the `RackLoop` logo and collapses on a single click of the resize border (while dragging still resizes width), the collapsed sidebar renders Account Settings as an icon-only button, reveals the expand-sidebar icon when hovering the logo, expands when clicking empty rail space between or outside items (while keeping item clicks interactive), and automatically closes any opened collapsed rail popover immediately upon selecting a navigation destination; all sidebar navigation groups start collapsed by default for a fresh browser profile, persist the user's open/closed group choices alongside collapsed and width state in browser-persistent storage across reloads and restarts, and automatically expand the parent group containing the currently active page upon direct navigation; in the top header, the `Role Switcher` aligns to the right edge and the live polling status indicator displays `Online` and `Offline` in both Ukrainian and English; and interactive navigation items, buttons, cards, and controls across workspace screens provide clear hover feedback and smooth transitions honoring reduced-motion preferences.
>
> — `spec.md §5, AC-10, verbatim` · full text: [spec.md](../spec.md)

### AC-11 — happy

> **Given** an authenticated warehouse member opens the workspace command palette on desktop or mobile
> **When** the dialog opens and the member navigates a scrollable list of entries using the Up and Down arrow keys or searches for the `WMS Glossary`, `System Guide`, or updated recount queue labels in Ukrainian or English
> **Then** the command palette renders centered on the viewport, moving the active selection with the Up and Down arrow keys automatically scrolls any off-screen highlighted entry into view within the results container, and the palette lists the `WMS Glossary`, `System Guide`, and updated recount destinations strictly filtered for the currently active role while preserving scanner-input safety and `Inventory Auditor` blind-count secrecy.
>
> — `spec.md §5, AC-11, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Refactor `src/shared/ui/workspace-shell.tsx` to viewport-locked independent scrolling, bottom-pinned footer, hidden scrollbar + scroll-measured top/bottom fade overlays, collapse opposite logo, expand on logo hover, single-click resize-border collapse vs drag resize, empty-rail click expand, controlled rail Popover auto-close, and SSR-safe `localStorage` persistence (default all groups collapsed + active-route auto-expand)
- [ ] Update `src/modules/warehouses/presentation/workspace-shell-client.tsx` to remove header Theme/Language & sidebar Warehouse Switcher, right-align `Role Switcher`, render icon-only collapsed Account Settings pointing to `/${locale}/w/${warehouseId}/account`, and show Owner/active-role badge beneath user name in footer
- [ ] Update `src/modules/analytics/presentation/operational-overview-client.tsx` polling badge to display `Online` / `Offline` in both locales
- [ ] Center `src/shared/ui/command-palette.tsx` on viewport (`top-1/2 -translate-y-1/2`) and add `scrollIntoView({ block: "nearest" })` on `ArrowUp`/`ArrowDown` active index changes
- [ ] Update unit tests (`workspace-shell-client.test.ts`, `command-palette.test.tsx`, `operational-overview-client.test.tsx`)

## Edge cases

| Case | Behaviour |
|---|---|
| Direct URL navigation to a page inside a collapsed nav group | Parent group auto-expands on mount without clobbering other persisted groups |
| Clicking an item inside collapsed rail vs empty rail space | Item click opens popover/navigates; only empty rail background click expands sidebar |
| Warehouse Owner previewing `Inventory Auditor` via `Role Switcher` | Sidebar footer badge remains `Warehouse Owner`, while CommandPalette & Overview enforce `Inventory Auditor` redaction |

## Definition of Done

- [ ] Unit tests for `WorkspaceShell`, `WorkspaceShellClient`, `CommandPalette`, and `OperationalOverviewClient` pass
- [ ] `pnpm typecheck` and `pnpm lint` clean
