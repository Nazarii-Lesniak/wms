---
id: T4
title: "Build 4 new shared UI primitives, register in design system, and add uk/en microcopy"
layer: "ui"
deps: []
blocks: ["T9", "T10", "T11"]
acs: ["AC-01b", "AC-10", "AC-13"]
files_hint:
  - "src/shared/ui/filter-bar.tsx"
  - "src/shared/ui/form-dialog.tsx"
  - "src/shared/ui/select-field.tsx"
  - "src/shared/ui/text-area-field.tsx"
  - "src/shared/ui/index.ts"
  - "docs/design-system.md"
  - "messages/uk.json"
  - "messages/en.json"
owner: "Nazarii Lesniak"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T4 — Build 4 new shared UI primitives, register in design system, and add uk/en microcopy

## Place in the sequence

- **Blocked by:** None · **Blocks:** T9 — Build SCR-02 (Zone Form), SCR-04 (Bin Form), and SCR-05 (Bulk Bin Generator) dialogs, T10 — Build SCR-06 (Lifecycle & Zone Delete Confirm) and SCR-07 (Soft Freeze / Unblock) dialogs, T11 — Build SCR-01 (Topology Directory) and SCR-03 (Bin Detail & Freeze History) pages · **Wave:** 1 (UI foundation — starts in parallel with T1, T2, T3).
- **Lane:** Own lane (`src/shared/ui/`, `docs/design-system.md`, `messages/`).

## Why (user story)

> **As a** Picker / Storekeeper, WMS Operator / Dispatcher, Receiver, Checker, Packer, Loader / Shipper, or Inventory Auditor
> **I want** to browse, filter, and search Zones and Bins (including canonical barcode address, storage mode, Pick Sequence, active/inactive status, and Soft Freeze status) on mobile or desktop
> **So that** I can quickly verify physical locations and availability on the warehouse floor without risk of accidental topology edits.
>
> — `spec.md §4, US-06, verbatim` · full text: [spec.md](../spec.md)

This task builds and registers the 4 `NEW:` shared UI primitives declared in `screens.md` (`FilterBar`, `FormDialog`, `SelectField`, `TextAreaField`) and populates the bilingual `uk` (default) and `en` topology microcopy catalogs.

## Inlined context

> | Component | Why no existing primitive fits |
> |---|---|
> | `FilterBar` | URL-synced responsive filter bar: horizontal bar on desktop (`>= 768px`), touch-safe filter drawer on mobile (`< 768px`) for `SCR-01`'s 6 filters + Reset. |
> | `FormDialog` | Multi-field scrollable Radix Dialog (modal on desktop, bottom-sheet on mobile) with sticky actions and inline validation summaries for `SCR-02`, `SCR-04`, `SCR-05`, `SCR-07`. |
> | `SelectField` | Accessible single-select dropdown (`min-h-11`, `aria-invalid`, `aria-describedby`) for Zone type, target Zone, storage mode, Slot type, and Reason Code. |
> | `TextAreaField` | Accessible multiline `<textarea>` with live `500`-character counter and `aria-invalid` / `aria-describedby` wiring for mandatory `Other` freeze/unblock explanations. |
>
> — `screens.md §New components, abridged` · full text: [screens.md](../screens.md)

> **Hard rule:** `CLS <= 0.1` and touch targets `>= 44px` (`min-h-11`) on mobile (`< 768px`); compose existing Tailwind CSS v4 `@theme` tokens (`src/app/globals.css`); meaningful `uk`/`en` UI copy uses canonical WMS glossary terms and requires owner approval.
>
> — `spec.md §6 & docs/design-system.md, abridged` · full text: [spec.md](../spec.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([screens.md](../screens.md) · [docs/design-system.md](../../../design-system.md) · [spec.md](../spec.md)) and follow it. Do not guess.

## Data delta

No DB changes.

## API contract

Internal — no API surface.

## Acceptance criteria

### AC-01b (US-01) — error

> **Given** an authorized System Administrator is creating or editing a Zone in the active warehouse
> **When** the System Administrator submits a duplicate zone code within the same warehouse, a blank or out-of-syntax zone code (non-alphanumeric characters, spaces/hyphens, or length outside 2–8 characters), a blank display name, or an unrecognized operational type
> **Then** the system blocks the save and shows clearly which field failed validation without changing existing Zone records.
>
> — `spec.md §5, AC-01b, verbatim` · full text: [spec.md](../spec.md)

### AC-10 (US-05) — happy

> **Given** an authorized Warehouse Manager / Supervisor views an active Bin in the active warehouse
> **When** the Warehouse Manager / Supervisor places a Soft Freeze on an unfrozen Bin using a freeze Reason Code (`Damaged Rack / Safety Hazard`, `Quality / Contamination Hold`, `Inventory Discrepancy / Cycle Count`, `Blocked Access / Maintenance`, or `Other`; with `Short-Pick Discrepancy` reserved for downstream automatic freezes) or lifts an existing Soft Freeze using an unblock Reason Code (`Issue Resolved / Repaired`, `Count / Audit Verified`, `Freeze Placed in Error`, or `Other`), providing a mandatory explanation when `Other` is chosen (and an optional note for other codes)
> **Then** the system updates the Bin's Soft Freeze state, appends an immutable freeze history record containing actor, timestamp, action, Reason Code, and explanation/note, confirms the change, and displays a non-blocking readiness warning if zero active unfrozen Bins remain warehouse-wide across all Zones of that operational type.
>
> — `spec.md §5, AC-10, verbatim` · full text: [spec.md](../spec.md)

### AC-13 (US-06) — happy

> **Given** any active warehouse member (Picker / Storekeeper, WMS Operator / Dispatcher, Receiver, Checker, Packer, Loader / Shipper, Inventory Auditor, System Administrator, or Warehouse Manager / Supervisor) opens the warehouse topology directory on desktop or mobile
> **When** the member browses, filters, or searches by Zone, Zone type, canonical barcode address, storage mode, active/inactive status, or Soft Freeze status, or opens a Bin's details to inspect its Soft Freeze history
> **Then** the system displays matching Zones and Bins with their canonical barcode address, Pick Sequence, metric capacity limits, active state, Soft Freeze status, current freeze Reason Code (when frozen), and read-only append-only Soft Freeze history sorted newest-first (timestamp, action, Reason Code, explanation/note, and actor display name), while hiding Zone/Bin configuration and Soft Freeze action controls from roles that lack permission for them.
>
> — `spec.md §5, AC-13, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Build `SelectField` (`src/shared/ui/select-field.tsx`) with `min-h-11`, label, hint, `aria-invalid`, and `aria-describedby` error wiring.
- [ ] Build `TextAreaField` (`src/shared/ui/text-area-field.tsx`) with multiline `<textarea>`, live `maxLength` (`500`) character counter, required indicator, `aria-invalid`, and `aria-describedby`.
- [ ] Build `FormDialog` (`src/shared/ui/form-dialog.tsx`) over `@radix-ui/react-dialog` with scrollable body, desktop modal / mobile bottom-sheet responsiveness, and sticky touch-safe footer actions.
- [ ] Build `FilterBar` (`src/shared/ui/filter-bar.tsx`) with desktop horizontal bar, mobile collapsible filter drawer (`>= 44px` trigger + active count badge), and explicit Reset CTA; export all 4 from `src/shared/ui/index.ts`.
- [ ] Register all 4 primitives with `file:line` anchors in `docs/design-system.md` (and mark registered in `screens.md` when implemented) and add component unit tests in `src/shared/ui/*.test.tsx`.
- [ ] Add complete `topology.*` bilingual namespaces (Zone types, storage modes, manual/unblock/automatic Reason Codes, form labels, readiness warnings, and all `TOPOLOGY_ERROR_REASONS` messages) to `messages/uk.json` and `messages/en.json` with a key-parity unit test.

## Edge cases

| Case | Behaviour |
|---|---|
| `TextAreaField` exceeds `500` characters or receives whitespace-only input when required | Live counter shows `N / 500` with `aria-invalid="true"` and inline error bound via `aria-describedby`. |
| `FilterBar` on mobile (`< 768px`) with 2 active filters | Shows `[Filters (2)]` button (`min-h-11`) opening a touch-safe filter drawer with Reset action. |
| Missing translation key between `uk.json` and `en.json` | Key-parity Vitest unit test fails immediately. |

## Definition of Done

- [ ] `FilterBar`, `FormDialog`, `SelectField`, and `TextAreaField` are built under `src/shared/ui/`, pass component unit tests, and are registered with `file:line` anchors in `docs/design-system.md`.
- [ ] `messages/uk.json` and `messages/en.json` contain matching `topology.*` keys and pass key-parity unit tests.
- [ ] Every Hard Rule inlined above still holds (`>= 44px` touch targets, semantic `@theme` tokens).
- [ ] `pnpm typecheck` and `pnpm lint` pass cleanly.
