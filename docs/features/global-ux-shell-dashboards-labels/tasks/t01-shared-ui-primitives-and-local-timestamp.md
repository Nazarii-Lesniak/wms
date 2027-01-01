---
id: T1
title: "Add LocalTimestamp and standardize shared form, filter, modal, and table primitives"
layer: "ui"
deps: []
blocks: ["T5", "T7", "T8", "T9"]
acs: ["AC-01", "AC-02"]
files_hint: ["src/shared/ui/local-timestamp.tsx", "src/shared/ui/filter-bar.tsx", "src/shared/ui/select-field.tsx", "src/shared/ui/text-field.tsx", "src/shared/ui/text-area-field.tsx", "src/shared/ui/form-dialog.tsx", "src/shared/ui/data-table.tsx", "src/shared/ui/index.ts", "src/app/globals.css", "docs/design-system.md"]
owner: "Nazarii Lesniak"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T1 — Add LocalTimestamp and standardize shared form, filter, modal, and table primitives

## Place in the sequence

- **Blocked by:** None · **Blocks:** T5, T7, T8, T9 · **Wave:** 1 (shared UI foundation consumed by shell, dashboards, and label printing).
- **Lane:** Own lane (`src/shared/ui/*`, `src/app/globals.css`, `docs/design-system.md`).

## Why (user story)

> **As an** Account Holder operating in any active role
> **I want** consistent single-row filter bars, non-overlapping dropdowns, clean disabled/numeric inputs, dirty-state edit modals, compact table actions, and browser-local timestamps (`dd.mm.yyyy`) with exact universal time in hover tooltips
> **So that** dense warehouse screens feel predictable, readable, and free of accidental no-op saves across both Ukrainian and English locales.
>
> — `spec.md §4, US-01, verbatim` · full text: [spec.md](../spec.md)

This task establishes the reusable shared UI primitives and `<LocalTimestamp />` component that enforce Block A ergonomics across the entire workspace.

## Inlined context

> Create a shared hydration-safe `<LocalTimestamp />` client primitive in `src/shared/ui/` — renders fixed-width two-line markup (`dd.mm.yyyy` above `HH:mm`) in browser local timezone with `suppressHydrationWarning` / post-mount `Intl.DateTimeFormat`, attaches exact ISO/UTC string to `title`, keeping server/DB purely `UTC`.
>
> — `adr/0003-format-local-browser-timestamps-in-hydration-safe-client-primitive.md §Decision outcome, abridged` · full text: [ADR-0003](../adr/0003-format-local-browser-timestamps-in-hydration-safe-client-primitive.md)

> **Screens (`SCR-02`, `SCR-03`):** Single-row `FilterBar` (search 35–45% with inner magnifying glass + flexible selects + conditional `Reset (N)`), ellipsis-truncated `SelectField` (`padding-right: 32px`), unified disabled inputs/selects (`opacity: 0.5`, `cursor: not-allowed`, no hover border, lock icon / hidden chevron), spinner-free numeric `TextField` with inner unit suffix (`kg`, `cm`, `pcs`), `TextAreaField` (`resize: none`), `FormDialog` (`border-bottom` header / `border-top` footer, entity-code title, dirty-state `Save` disabled), `DataTable` compact icon-only `ACTIONS` (`View →` / `—` on closed/cancelled rows), thin dark scrollbars.
>
> — `screens.md §SCR-02 & §SCR-03, abridged` · full text: [screens.md](../screens.md)

> **Hard rule:** Keep backward-compatible default props on shared primitives so existing tests across all 11 modules do not regress; maintain `CLS ≤ 0.1`, `>= 44 px` touch targets, and WCAG 2.1 AA contrast (`>= 4.5:1` text / `>= 3:1` UI).
>
> — `sad.md §11 & spec.md §6, abridged` · full text: [sad.md](../sad.md)

**Fallback:** insufficient or contradicted by the code → read [spec.md](../spec.md), [sad.md](../sad.md), [screens.md](../screens.md), and [ADR-0003](../adr/0003-format-local-browser-timestamps-in-hydration-safe-client-primitive.md).

## Data delta

No DB changes.

## API contract

Internal — no API surface.

## Acceptance criteria

### AC-01 — happy path

> **Given** an Account Holder views any workspace list, form, or edit modal in Ukrainian or English
> **When** the Account Holder uses the filter bar, dropdown selectors, numeric/text inputs, or timestamp columns
> **Then** the filter bar renders search and selectors on one row and reveals the reset control only when a filter or query is active, dropdown text truncates with ellipsis without overlapping its chevron, disabled inputs and selects share one muted non-interactive style with no active chevron (or a lock indicator), numeric fields hide browser spinners and display inline unit suffixes (`kg`, `cm`, `pcs`), modal textareas disable manual resizing, edit modal titles include the entity code, table action columns use compact icon-only controls with tooltips (showing `View →` or `—` on closed, cancelled, or completed rows), and timestamps display in the browser's local timezone across two lines (`dd.mm.yyyy` above `HH:mm`) with the exact coordinated universal timestamp in a hover tooltip and no `UTC` header badge.
>
> — `spec.md §5, AC-01, verbatim` · full text: [spec.md](../spec.md)

### AC-02 — error

> **Given** an Account Holder opens an edit modal for an existing entity
> **When** no field values have changed from the initial state or a required field marked with `*` is empty
> **Then** the Save action remains disabled (and any invalid submission is blocked with a plain-language localized validation message) so empty or unchanged updates are never submitted.
>
> — `spec.md §5, AC-02, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Implement `src/shared/ui/local-timestamp.tsx` (hydration-safe two-line `dd.mm.yyyy` + `HH:mm`, `title` ISO/UTC tooltip, optional `timeZone` test prop) and export in `src/shared/ui/index.ts`.
- [ ] Register `LocalTimestamp` in `docs/design-system.md` §Component inventory.
- [ ] Update `src/shared/ui/filter-bar.tsx` (single-row search 35–45% with inner magnifying glass + conditional `Reset (N)` only when active).
- [ ] Update `src/shared/ui/select-field.tsx`, `src/shared/ui/text-field.tsx`, and `src/shared/ui/text-area-field.tsx` (ellipsis + `pr-8`, unified disabled/lock style, spinner-free numeric inputs + inner `unitSuffix`, `resize-none` textarea).
- [ ] Update `src/shared/ui/form-dialog.tsx` (`border-b` header / `border-t` footer, `isDirty` / `submitDisabled` gating) and `src/shared/ui/data-table.tsx` (compact icon actions support + `View →`/`—` fallback).
- [ ] Add thin dark scrollbar rules (`scrollbar-width: thin`) and numeric-spinner hiding in `src/app/globals.css`.

## Edge cases

| Case | Behaviour |
|---|---|
| Invalid or null ISO timestamp passed to `LocalTimestamp` | Render `—` without throwing |
| Very long `<select>` option text on mobile `< 768px` | Truncates with ellipsis (`padding-right: 32px`) without overlapping chevron or causing horizontal overflow |
| Edit modal opened with pre-filled valid values, no user edits | `Save` remains disabled until at least one field diverges from initial values |

## Definition of Done

- [ ] Unit tests for `LocalTimestamp`, `FilterBar`, `SelectField`, `TextField`, `TextAreaField`, `FormDialog`, and `DataTable` pass
- [ ] `LocalTimestamp` is registered in `docs/design-system.md`
- [ ] Existing unit tests across `src/shared/ui/` and all 11 modules stay green
- [ ] `pnpm typecheck` and `pnpm lint` clean
