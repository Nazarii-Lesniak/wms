---
id: T10
title: "Build Inbound ASNs Directory (SCR-01) and ASN Create/Edit Form (SCR-02)"
layer: "ui"
deps: ["T3", "T8", "T9"]
blocks: ["T13"]
acs: ["AC-01", "AC-02", "AC-06", "AC-12", "AC-13"]
files_hint:
  - "src/app/[locale]/w/[warehouseId]/inbound/page.tsx"
  - "src/modules/inbound/presentation/asn-directory-client.tsx"
  - "src/modules/inbound/presentation/asn-form-dialog.tsx"
  - "messages/uk.json"
  - "messages/en.json"
owner: "Frontend Lead"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T10 — Build Inbound ASNs Directory (SCR-01) and ASN Create/Edit Form (SCR-02)

## Place in the sequence

- **Blocked by:** T3, T8, T9 · **Blocks:** T13 · **Wave:** 5 (parallel with T11, T12).
- **Lane:** shares `messages/{uk,en}.json` with T11, T12 (serialized on i18n catalog edits if concurrent).

## Why (user story)

> **As a** WMS Operator / Dispatcher
> **I want** to create a `Draft` `ASN` for an active `Partner` (`supplier` or `both`) with expected `SKU` lines (in `Base UoM` or `SKU Packaging` multiples), edit or delete it while in `Draft`, release it from `Draft` to `Expected`, or cancel an `Expected` `ASN` before receiving starts
> **So that** incoming supplier deliveries are scheduled cleanly with verifiable expected quantities before trucks arrive at the dock.
>
> — `spec.md §4, US-01, verbatim` · full text: [spec.md](../spec.md)

Builds `SCR-01 Inbound ASNs Directory` (with idle/visibility-gated polling and `SCR-04` label-print trigger) and `SCR-02 ASN Create / Edit Form` in `uk` (default) and `en`.

## Inlined context

> `SCR-01` states: `default` (all 9 roles, `WorkspaceShell`, `ActiveCartBanner`, `FilterBar`, `DataTable`, `StatusBadge`, `Button`), `loading` (`PageSkeleton`), `empty` (`EmptyState`), `error` (`ErrorAlert`), `polling-paused` (tab hidden or idle `> 90s`).
> `SCR-02` states: `default` (`FormDialog`, `TextField`, `SelectField`, `TextAreaField`, `Button`), `loading`, `empty` (N/A — min 1 line), `validation`, `error` (`403`/`409`/`429`), `success` (`Toast`).
>
> — `screens.md §Screens, SCR-01 & SCR-02, abridged` · full text: [screens.md](../screens.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([screens.md](../screens.md) · [spec.md](../spec.md) · [design-system.md](../../../design-system.md)) and follow it. Do not guess.

## Data delta

No DB changes.

## API contract

Consumes `listAsns`, `createAsn`, `updateDraftAsn`, `deleteDraftAsn`, `releaseAsn`, `cancelAsn`, and `getLabelMetadata` (`SCR-04`).

— `contracts/openapi.yaml §paths, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

### AC-12 (US-07) — happy

> **Given** an authenticated warehouse member holding any of the 9 operational roles accesses the inbound `ASN` list, discrepancy summaries, or `Putaway Task` queue on mobile or desktop
> **When** the member browses, searches, or filters by status, Partner, SKU, or assignee
> **Then** the system displays only records belonging to the active warehouse in `uk` (default) or `en`, maintains full desktop and mobile parity, and pauses periodic queue refresh whenever the browser tab is hidden or the user has been idle for more than 90 seconds.
>
> — `spec.md §5, AC-12, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Add `src/app/[locale]/w/[warehouseId]/inbound/page.tsx` (`force-dynamic`, never `use cache`)
- [ ] Build `asn-directory-client.tsx` (`SCR-01`) composing `WorkspaceShell`, `ActiveCartBanner`, `FilterBar`, `DataTable`, `StatusBadge`, `PageSkeleton`, `EmptyState`, `ErrorAlert`, `LabelPrintDialog`, and `useIdleVisibilityGate(90_000)`
- [ ] Build `asn-form-dialog.tsx` (`SCR-02`) with `react-hook-form` + Zod 4 (`FormDialog`, `TextField`, `SelectField`, `TextAreaField`)
- [ ] Add `uk` + `en` copy to `messages/uk.json` and `messages/en.json`

## Edge cases

| Case | Behaviour |
|---|---|
| Mobile viewport (`< 768px`) | `DataTable` collapses to stacked cards; `SCR-02` renders as bottom-sheet with `>= 44px` touch targets |
| Role-gated actions | Only `WMS Operator / Dispatcher` sees Create/Edit/Delete/Release/Cancel; `Receiver` sees Start/Continue Receiving; `Supervisor` sees Review Discrepancy |

## Definition of Done

- [ ] `SCR-01` and `SCR-02` render all declared manifest states in `uk` and `en` on desktop and mobile
- [ ] `pnpm typecheck`, `pnpm lint`, and `pnpm build` pass
