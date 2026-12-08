---
id: T11
title: "Build 13 shared UI primitives in src/shared/ui and register them in docs/design-system.md"
layer: "ui"
deps: ["T5"]
blocks: ["T12", "T13", "T14", "T15"]
acs: ["AC-02", "AC-11", "AC-12"]
files_hint:
  - "package.json"
  - "pnpm-lock.yaml"
  - "src/shared/ui/"
  - "docs/design-system.md"
owner: "Nazarii Lesniak"
estimate: "L"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T11 — Build 13 shared UI primitives in src/shared/ui and register them in docs/design-system.md

## Place in the sequence

- **Blocked by:** T5 — Populate approved `uk`/`en` microcopy catalogs and Light/Dark `@theme` tokens · **Blocks:** T12 — Auth route handler, `src/proxy.ts`, and `SCR-01`/`SCR-02`/`SCR-09`, T13 — `SCR-03`/`SCR-04`/`SCR-10`, T14 — `SCR-05`/`SCR-06`, T15 — `SCR-07`/`SCR-08` · **Wave:** 2 (runs in parallel with T2; serialized with T6 on `package.json`).
- **Lane:** shares `package.json` and `pnpm-lock.yaml` with T6 — serialized by `implement`.

## Why (user story)

> **As an** Account Holder
> **I want** an adaptive bilingual workspace shell with a collapsible and resizable click-accordion sidebar on desktop, a full navigation drawer on mobile, Light and Dark themes, `uk` and `en` language switching, bottom-left account controls (profile, logout, plan limits link), and layout-matched loading skeletons
> **So that** every operational and administrative control works identically on a phone and a desktop screen.
>
> — `spec.md §4, US-05, verbatim` · full text: [spec.md](../spec.md)

This task installs the locked Step 2 UI packages (Radix primitives, `lucide-react`, `motion`, `react-hook-form`, `@hookform/resolvers`, `@tanstack/react-query`), builds all 13 `NEW:` shared primitives declared in `screens.md`, and registers each created component in `docs/design-system.md`.

## Inlined context

> **Reused foundations:** `LocaleLayout` (`src/app/[locale]/layout.tsx:18`), `BaseCursorSurface` (`src/app/globals.css:15`), Tailwind v4 `@theme` Light/Dark tokens (`src/app/globals.css`).
> **13 `NEW:` components declared in `screens.md` (to build in `src/shared/ui/` and register in `docs/design-system.md`):**
> `AuthCard`, `Button` (`>= 44px` touch target + pending/disabled guard), `TextField` (`aria-invalid` + `aria-describedby` + password toggle), `ErrorAlert` (maps `AppErrorCode` + `details.reason` to localized guidance + CTA), `StatusBadge` (replaces `StatusPill`, semantic surface/ink + leading dot/icon), `PageSkeleton` (`CLS <= 0.1`), `EmptyState` (title + 1-line explanation + 1 primary CTA), `WorkspaceShell` (desktop click-accordion sidebar, icon-rail popovers, drag-resize, mobile full drawer), `ActiveCartBanner` (persistent non-overlapping warning + Switch back & Resume CTA), `DataTable` (desktop `tabular-nums` sticky-header table collapsing to stacked mobile cards `< 768px`), `RoleCheckboxGroup` (9 roles + `>= 1` validation), `ConfirmDialog` (Radix Dialog with optional verbatim confirmation input), `Toast` (transient accessible notifications).
>
> — `screens.md §New components & docs/design-system.md §Interaction & writing conventions, abridged` · full text: [screens.md](../screens.md)

> **Hard rule:** `0 px` horizontal overflow at `360 px` viewport in both `uk` and `en`; `CLS <= 0.1` on shell load; all interactive targets `>= 44px` on mobile; zero hover-only actions; never import `@/modules/*` from `src/shared/ui/`.
>
> — `spec.md §6 & docs/design-system.md §Platform posture, abridged` · full text: [design-system.md](../../../design-system.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([screens.md](../screens.md) · [design-system.md](../../../design-system.md) · [spec.md](../spec.md)) and follow it. Do not guess.

## Data delta

No DB changes.

## API contract

Internal — no API surface.

## Acceptance criteria

### AC-11 — cross-context

> **Given** an authenticated member viewing a `Custom Warehouse`
> **When** the read-only active-work state contract reports an in-progress task or a non-empty virtual cart belonging to that member in the current warehouse whose owning operational role differs from the member's currently selected role in the `Role Switcher`
> **Then** the workspace shell displays a persistent, non-overlapping `Active Task/Cart Banner` warning the member about the active work with an interactive switch-back and resume action supplied by the contract until the work is resumed or cleared, and hides the banner whenever the member is viewing the owning role or when the active-work provider reports empty state.
>
> — `spec.md §5, AC-11, verbatim` · full text: [spec.md](../spec.md)

### AC-12 — happy path

> **Given** an authenticated `Account Holder` using the workspace shell on either a desktop screen or a narrow mobile phone
> **When** the `Account Holder` switches warehouses or initiates creating their first owned `Custom Warehouse` (when owning 0) via the shell warehouse switcher, expands or collapses role-filtered navigation groups (live Step 2 destinations plus localized empty-state placeholders for upcoming WMS modules), collapses or resizes the desktop sidebar, opens the mobile navigation drawer, switches Light or Dark theme, switches language between `uk` and `en`, or uses bottom-left account settings (editing display name, username, password change or setup, explicit Google sign-in linking, viewing current Free-tier quota usage with a link to the future Pricing page, and logging out of the current session)
> **Then** every control is accessible via click or tap with identical functionality across desktop and mobile, displays layout-matched loading skeletons while loading, preserves text selection under the default arrow cursor, and renders Ukrainian and English labels without horizontal overflow or hidden controls.
>
> — `spec.md §5, AC-12, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Install Step 2 UI packages (`@radix-ui/react-dialog`, `@radix-ui/react-popover`, `@radix-ui/react-checkbox`, `@radix-ui/react-dropdown-menu`, `lucide-react`, `motion`, `react-hook-form`, `@hookform/resolvers`, `@tanstack/react-query`) via `pnpm add` (outside sandbox on Windows)
- [ ] Build `AuthCard`, `Button`, `TextField`, `ErrorAlert`, `StatusBadge`, `PageSkeleton`, `EmptyState`, `Toast` in `src/shared/ui/`
- [ ] Build `WorkspaceShell`, `ActiveCartBanner`, `DataTable`, `RoleCheckboxGroup`, `ConfirmDialog` in `src/shared/ui/` and export barrel `src/shared/ui/index.ts`
- [ ] Register all 13 `src/shared/ui/<file>:<line>` entries in `docs/design-system.md` §Component inventory
- [ ] Add component unit tests for `ConfirmDialog` verbatim gate, `RoleCheckboxGroup`, `ActiveCartBanner`, and `ErrorAlert` mapping

## Edge cases

| Case | Behaviour |
|---|---|
| `Button` clicked twice while `pending={true}` | Disabled and ignores duplicate clicks |
| `ConfirmDialog` with `requiredText="Kyiv Hub"` receives `"kyiv hub"` | Confirm button stays disabled (case-sensitive verbatim check) |
| Desktop sidebar collapsed to icon rail | Clicking group icon opens click-triggered Radix Popover (never hover-only) |

## Definition of Done

- [ ] All 13 shared UI primitives exist under `src/shared/ui/`, compile strictly, and are registered in `docs/design-system.md`
- [ ] Component unit tests pass via `pnpm test:unit`
- [ ] Every Hard Rule inlined above still holds (zero `@/modules/*` imports in `src/shared/ui/`)
- [ ] `pnpm typecheck` and `pnpm lint` clean
