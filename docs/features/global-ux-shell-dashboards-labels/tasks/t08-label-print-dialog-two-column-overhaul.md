---
id: T8
title: "Rebuild LabelPrintDialog, SVG preview, and PDF layout into 820px 2-column print tool"
layer: "ui"
deps: ["T1"]
blocks: ["T9"]
acs: ["AC-11", "AC-12"]
files_hint: ["src/shared/labels/label-print-dialog.tsx", "src/shared/labels/barcode-svg.ts", "src/shared/labels/pdf-generator.ts", "messages/uk/inbound.json", "messages/en/inbound.json"]
owner: "Nazarii Lesniak"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T8 — Rebuild LabelPrintDialog, SVG preview, and PDF layout into 820px 2-column print tool

## Place in the sequence

- **Blocked by:** T1 (shared form/filter/scrollbar primitives) · **Blocks:** T9 · **Wave:** 2.
- **Lane:** Own lane (`src/shared/labels/*`, `messages/{uk,en}/inbound.json`).

## Why (user story)

> **As a** Receiver, WMS Operator / Dispatcher, Packer, or System Administrator
> **I want** a wide two-column Barcode Label Printing dialog without double scrolling, deterministic pre-selection vs zero-selected empty state, full readable entity code and name plus human-readable barcode text in both preview and PDF, and adjacent PDF download and direct print actions
> **So that** every printed label scans reliably and is immediately readable on the warehouse floor.
>
> — `spec.md §4, US-08, verbatim` · full text: [spec.md](../spec.md)

This task rebuilds `LabelPrintDialog`, SVG preview, and `pdf-lib` label rendering to eliminate double scroll, fix zero-selected handling, and ensure scannable, human-readable label output.

## Inlined context

> **Screen (`SCR-09`):** `max-w-[820px]` 2-column layout without double scroll; left column has clean filters, `Expiry date` (`dd.mm.yyyy`), 8–10 unclipped visible rows, `Select all (N)`, `Selected: X / 50`; right column has printer/layout controls, copies, and always-visible Live Preview; both SVG preview and PDF render bold `Entity code`, full `Name` (1–2 lines, no premature truncation), barcode graphic, human-readable barcode value below, and optional batch/expiry; 0-selected shows preview prompt + disables `Download PDF (selected: 0)` and `Print`; ≥1 enables `#FFFFFF` `Download PDF (selected: N)` + adjacent `window.print()`.
>
> — `screens.md §SCR-09, abridged` · full text: [screens.md](../screens.md)

> **Hard rule:** Client-side PDF generation (up to 50 labels) `≤ 800 ms`; hard 50-label-per-sheet cap enforced with localized message.
>
> — `spec.md §6 & §5 AC-12, abridged` · full text: [spec.md](../spec.md)

**Fallback:** insufficient or contradicted by the code → read [spec.md](../spec.md) and [screens.md](../screens.md).

## Data delta

No DB changes.

## API contract

Reuses existing `GET /api/w/{warehouseId}/inbound/labels/metadata`; zero new endpoints.

— `contracts/openapi.yaml §info.description, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

### AC-11 — happy path

> **Given** an authorized Receiver, WMS Operator / Dispatcher, Packer, or System Administrator opens Barcode Label Printing from a specific SKU, Bin, or table row
> **When** the dialog renders and the actor previews, downloads, or prints labels
> **Then** the dialog renders in a wide two-column layout without double scrollbars with that item pre-selected (`Selected: 1`), the left column shows clean filters, `Expiry date` (`dd.mm.yyyy`), 8–10 unclipped rows, `Select all`, and `Selected: X / 50`, the right column displays printer/copy controls and a live preview showing bold entity code, full name in 1–2 lines, barcode graphic, human-readable barcode text below, and optional batch/expiry details matching the generated PDF, and both the high-contrast `Download PDF (selected: N)` button and adjacent direct `Print` button are enabled.
>
> — `spec.md §5, AC-11, verbatim` · full text: [spec.md](../spec.md)

### AC-12 — domain invariant

> **Given** an authorized actor opens Barcode Label Printing as a general list tool or unchecks all selected items
> **When** zero items are selected (or when the actor attempts to exceed the 50-label sheet maximum)
> **Then** at zero selected items the preview displays a localized prompt instructing the actor to check SKUs or bins and both PDF download and direct print buttons remain disabled, and any request exceeding 50 labels is blocked with a plain-language localized message explaining the limit.
>
> — `spec.md §5, AC-12, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Refactor `src/shared/labels/label-print-dialog.tsx` to `max-w-[820px]` 2-column layout (single scroll on item list showing 8–10 unclipped rows, `Expiry date`, `Select all (N)`, `Selected: X / 50`, deterministic 0-selected vs pre-selected 1, high-contrast `#FFFFFF` `Download PDF (selected: N)` + `Print` calling `window.print()`).
- [ ] Fix SVG preview in `src/shared/labels/label-print-dialog.tsx` / `barcode-svg.ts` and PDF layout in `src/shared/labels/pdf-generator.ts` to render bold code, unwrapped 1–2 line name (no duplicate code line), barcode graphic, and human-readable barcode text below (+ batch/expiry).
- [ ] Update `messages/uk/inbound.json` and `messages/en/inbound.json` label printing keys.
- [ ] Add/update unit tests in `src/shared/labels/` covering 0-selected disabled state, pre-selected 1, human-readable barcode text in SVG & PDF, 50-label cap, and ≤ 800 ms generation timing.

## Edge cases

| Case | Behaviour |
|---|---|
| User selects 26 items and sets Copies = 2 (total 52 > 50) | Blocks download/print and displays localized 50-label cap error |
| User unchecks the single pre-selected item | Transitions immediately to 0-selected prompt and disables both action buttons |

## Definition of Done

- [ ] Label unit tests in `src/shared/labels/` pass for 0-selected, pre-selected, human-readable barcode text, 50-label cap, and PDF timing
- [ ] `pnpm typecheck` and `pnpm lint` clean
