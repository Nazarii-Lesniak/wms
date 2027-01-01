---
id: T2
title: "Upgrade ConfirmDialog with permanent-delete autofocus and pre-check blocker support"
layer: "ui"
deps: []
blocks: ["T9"]
acs: ["AC-03"]
files_hint: ["src/shared/ui/confirm-dialog.tsx", "src/shared/ui/confirm-dialog.test.tsx"]
owner: "Nazarii Lesniak"
estimate: "S"
context_budget: "S"
status: "done"
step: "COMMIT"
---

# T2 — Upgrade ConfirmDialog with permanent-delete autofocus and pre-check blocker support

## Place in the sequence

- **Blocked by:** None · **Blocks:** T9 · **Wave:** 1 (isolated shared modal primitive).
- **Lane:** Own lane (`src/shared/ui/confirm-dialog.tsx`).

## Why (user story)

> **As a** System Administrator, Warehouse Manager / Supervisor, or WMS Operator / Dispatcher
> **I want** operational deactivation and permanent-deletion confirmation dialogs to state the entity identifier, consequences, and safe alternative, focus Cancel on permanent delete, and immediately block destructive submission when a pre-check blocker exists
> **So that** accidental or invalid deletions are prevented before any mutation is attempted.
>
> — `spec.md §4, US-02, verbatim` · full text: [spec.md](../spec.md)

This task adds operational destructive safeguards and pre-check blocker rendering to `ConfirmDialog` while preserving Step 13's compact Settings/Danger Zone behavior.

## Inlined context

> **Screen (`SCR-04`):** States `default (deactivate)`, `default (permanent delete)` (red warning icon left, initial autofocus on `Cancel`, consequences + safe alternative), `blocked (pre-check)` (immediate warning banner, destructive confirm button disabled, optional `Deactivate instead` CTA), `loading`, `error`.
>
> — `screens.md §SCR-04, abridged` · full text: [screens.md](../screens.md)

> **Hard rule:** Preserve Step 13's opt-in `hideCancel` prop for Settings/Danger Zone confirmation modals and keep `>= 44 px` touch targets on all buttons including `X`.
>
> — `sad.md §11 & spec.md §6, abridged` · full text: [sad.md](../sad.md)

**Fallback:** insufficient or contradicted by the code → read [spec.md](../spec.md), [sad.md](../sad.md), and [screens.md](../screens.md).

## Data delta

No DB changes.

## API contract

Internal — no API surface.

## Acceptance criteria

### AC-03 — domain invariant

> **Given** a System Administrator, Warehouse Manager / Supervisor, or WMS Operator / Dispatcher opens an operational deactivation or permanent-deletion confirmation dialog
> **When** the dialog renders—including when a pre-check reports a domain blocker such as remaining stock, active tasks, or operational history
> **Then** the dialog title names the action and entity identifier, the body explains consequences and the safe deactivation alternative, permanent-delete dialogs focus Cancel initially (while preserving the compact Settings Danger Zone dialog without a duplicate Cancel button), and any active blocker immediately displays a warning banner, disables the destructive confirmation button, and offers deactivation instead where applicable.
>
> — `spec.md §5, AC-03, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Extend `src/shared/ui/confirm-dialog.tsx` with optional `destructiveKind?: "deactivate" | "permanent_delete"`, `blockerMessage?: string | null`, `onDeactivateInstead?: () => void`, `deactivateInsteadLabel?: string`, and `initialFocus?: "cancel" | "confirm"`.
- [ ] Render red warning icon left of title and autofocus `Cancel` on `permanent_delete` (unless `hideCancel` is true).
- [ ] When `blockerMessage` is non-empty, render `ErrorAlert`, disable confirm CTA, and show `Deactivate instead` when callback is provided.
- [ ] Add unit tests in `src/shared/ui/confirm-dialog.test.tsx` covering all `SCR-04` states + `hideCancel` regression.

## Edge cases

| Case | Behaviour |
|---|---|
| `blockerMessage` present + `onDeactivateInstead` omitted | Warning banner renders and confirm CTA is disabled; no secondary pivot button shown |
| `hideCancel={true}` (Danger Zone) | Cancel button remains hidden; `X` stays `>= 44px` and disabled while pending |

## Definition of Done

- [ ] Unit tests in `src/shared/ui/confirm-dialog.test.tsx` cover deactivate, permanent-delete autofocus, blocker + `Deactivate instead`, and `hideCancel`
- [ ] `pnpm typecheck` and `pnpm lint` clean
