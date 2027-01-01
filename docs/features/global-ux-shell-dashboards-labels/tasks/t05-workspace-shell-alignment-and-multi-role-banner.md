---
id: T5
title: "Align Workspace Shell header/sidebar and upgrade localized multi-role ActiveCartBanner"
layer: "ui"
deps: ["T1", "T3"]
blocks: ["T9"]
acs: ["AC-04", "AC-05"]
files_hint: ["src/shared/ui/workspace-shell.tsx", "src/shared/ui/active-cart-banner.tsx", "src/shared/ui/command-palette.tsx", "src/modules/warehouses/presentation/workspace-shell-client.tsx", "messages/uk/shell.json", "messages/en/shell.json"]
owner: "Nazarii Lesniak"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T5 — Align Workspace Shell header/sidebar and upgrade localized multi-role ActiveCartBanner

## Place in the sequence

- **Blocked by:** T1 (shared UI primitives), T3 (structured `ActiveWorkItem[]`) · **Blocks:** T9 · **Wave:** 2.
- **Lane:** Own lane (`workspace-shell.tsx`, `active-cart-banner.tsx`, `command-palette.tsx`, `workspace-shell-client.tsx`, `messages/{uk,en}/shell.json`).

## Why (user story)

> **As an** Account Holder operating in any active role
> **I want** the sidebar logo area to match the header height, the current warehouse name positioned at the left of the header with a wider centered Command Palette and right-aligned Role Switcher, and clear accent highlighting on the active sidebar section (including nested pages)
> **So that** I always know which warehouse, section, and role I am operating in without visual clutter.
>
> — `spec.md §4, US-03, verbatim` · full text: [spec.md](../spec.md)

This task aligns the desktop/mobile workspace chrome and upgrades `ActiveCartBanner` to render localized single-role and multi-role unfinished-work items from `T3`.

## Inlined context

> **Screen (`SCR-01`):** Sidebar logo container height === Header height; left Header shows `Warehouse: <Name>` (moved from sidebar), center shows widened Command Palette trigger, right shows Role Switcher; active sidebar section (including Cycle Counts and nested pages) uses accent highlight; `ActiveCartBanner` supports `active-work-single` (1 role + bin/order + `Switch to: <Role> →`) and `active-work-multi` (2+ roles as clickable switch-and-resume chips/rows).
>
> — `screens.md §SCR-01, abridged` · full text: [screens.md](../screens.md)

> **Hard rule:** Zero raw English strings or raw DB UUIDs in banner UI; WCAG 2.1 AA contrast (`>= 4.5:1` text) on active sidebar highlight in both Light and Dark themes (`docs/design-system.md`).
>
> — `spec.md §5 AC-05 & docs/design-system.md, abridged` · full text: [design-system.md](../../../design-system.md)

**Fallback:** insufficient or contradicted by the code → read [spec.md](../spec.md), [screens.md](../screens.md), and [ADR-0001](../adr/0001-return-structured-multi-role-active-work-items.md).

## Data delta

No DB changes.

## API contract

Consumes `readonly ActiveWorkItem[]` from `T3` (`ActiveWorkProviderPort`).

— `contracts/openapi.yaml, operationId getActiveWorkItems, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

### AC-04 — happy path

> **Given** an Account Holder is signed into any workspace screen (including Cycle Counts or nested detail pages)
> **When** the workspace shell renders on desktop
> **Then** the sidebar logo container matches the header height, the current warehouse name appears at the left of the header (`Warehouse: <Name>`), the Command Palette trigger is wider and centered, the Role Switcher sits on the right, and the active navigation item in the sidebar is highlighted with the accent style.
>
> — `spec.md §5, AC-04, verbatim` · full text: [spec.md](../spec.md)

### AC-05 — cross-context

> **Given** an Account Holder holds an in-progress floor task in one operational role (such as a Blind Recount Task as Inventory Auditor) and/or stock in their virtual cart in another operational role (such as Picker / Storekeeper)
> **When** the Account Holder switches to a different active role in the same warehouse
> **Then** the system displays a localized Active Task/Cart Banner naming each affected role and its human-readable bin address or order identifier (never raw system identifiers or untranslated English strings), and when two or more roles hold unfinished work it lists every affected role as a direct one-click switch-and-resume control.
>
> — `spec.md §5, AC-05, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Align sidebar logo header height to exact workspace Header height, move `Warehouse: <Name>` to Header left, widen and center Command Palette trigger, and fix nested-route active sidebar matching in `src/shared/ui/workspace-shell.tsx` and `src/modules/warehouses/presentation/workspace-shell-client.tsx`.
- [ ] Upgrade `src/shared/ui/active-cart-banner.tsx` to accept `readonly ActiveWorkItem[]` and render localized 1-role or multi-role switch-and-resume controls.
- [ ] Add localized `uk` and `en` banner keys in `messages/uk/shell.json` and `messages/en/shell.json`.
- [ ] Add/update component tests for shell layout, nested active highlight, and 1-role / 2+-role banner rendering.

## Edge cases

| Case | Behaviour |
|---|---|
| Very long warehouse name in Header left on tablet/mobile | Truncates cleanly with ellipsis without colliding with centered Command Palette |
| Nested route `/w/[id]/audit/recounts/[taskId]` | Highlights `Cycle Counts` (`audit`) in left sidebar |

## Definition of Done

- [ ] Shell & `ActiveCartBanner` unit tests pass for 0, 1, and 2+ unfinished roles in `uk` and `en`
- [ ] `pnpm typecheck` and `pnpm lint` clean
