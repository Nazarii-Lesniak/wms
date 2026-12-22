---
id: T3
title: "Extend shared LabelPrintDialog with shipping_parcel 1/N..N/N mode"
layer: "ui"
deps: []
blocks: ["T12", "T14", "T15"]
acs: ["AC-09", "AC-10"]
files_hint:
  - "src/shared/labels/barcode-svg.ts"
  - "src/shared/labels/pdf-generator.ts"
  - "src/shared/labels/label-print-dialog.tsx"
  - "src/shared/labels/index.ts"
  - "src/shared/labels/labels.test.ts"
owner: "Frontend Lead"
estimate: "S"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T3 — Extend shared LabelPrintDialog with shipping_parcel 1/N..N/N mode

## Place in the sequence

- **Blocked by:** none · **Blocks:** `T12`, `T14`, `T15` · **Wave:** 1 (parallel with `T1` migration and `T2` domain).
- **Lane:** own lane (`src/shared/labels/**`, zero imports from `src/modules/*`).

## Why (user story)

> **As a** Packer
> **I want** to pack a `Checked` `Outbound Order` into one or more numbered `Shipping Parcel` packages (`1/N..N/N`), preview and generate on-demand client-side vector Code128 / QR package labels (`58x40 mm`, `100x50 mm`, custom millimeter bounds, or A4 sheets), and move all parcels into an active `Expedition` Zone `Bin` (`Checked -> Packed`) while preserving per-order bound transit reservations
> **So that** single-box and multi-box shipments are clearly labeled and staged for loading without external printer hardware bridges or nested LPN overhead.
>
> — `spec.md §4, US-05, verbatim` · full text: [spec.md](../spec.md)

This task extends `src/shared/labels/` (`LabelPrintDialog`, `barcode-svg.ts`, `pdf-generator.ts`) with a `shipping_parcel` mode rendering sanitized `1/N..N/N` vector Code128/QR labels for `SCR-07`.

## Inlined context

> Extend `src/shared/labels/` with a `shipping_parcel` payload mode reusing `jsbarcode`, `qrcode`, `pdf-lib`, and Cyrillic canvas/transliteration handling; must keep zero imports from any `src/modules/*` domain.
>
> — `sad.md §4, pillar 8 / ADR-0008, abridged` · full text: [ADR-0008](../adr/0008-model-shipping-parcels-as-flat-order-children-and-reuse-shared-labels.md)

> `SCR-07 — Shipping Parcel Label Preview & Print`: states `default`, `loading`, `empty (N/A)`, `validation` (custom mm outside `30..210 x 20..297` or `> 50` labels), `error`, `success` (non-blocking, caller state preserved, `Packed` re-print). Reuses `LabelPrintDialog`, `FormDialog`, `SelectField`, `TextField`, `ErrorAlert`, `Toast`, `Button`.
>
> — `screens.md §Screens, SCR-07, abridged` · full text: [screens.md](../screens.md)

> **Hard rule:** Untrusted characters in `Partner` names, order numbers, `SKU` names, or notes must be safely escaped/encoded before vector Code128/QR and PDF generation; p95 ≤ 400 ms for up to 50 labels.
>
> — `spec.md §6 & §6.1, abridged` · full text: [spec.md](../spec.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [screens.md](../screens.md) · [ADR-0008](../adr/0008-model-shipping-parcels-as-flat-order-children-and-reuse-shared-labels.md)) and follow it. Do not guess.

## Data delta

No DB changes.

## API contract

- `GET /api/w/{warehouseId}/outbound/orders/{orderId}/parcel-labels` → `200` `ParcelLabelMetadataResponse` (`orderId`, `orderNumber`, `partnerName`, `expeditionBinCode`, `parcels[{parcelId,parcelSequence,totalParcels,parcelBarcode,totalUnits}]`, `maxItems: 50`).

— `contracts/openapi.yaml, operationId getOrderParcelLabelMetadata, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

### AC-09 — happy
> **Given** an authorized Packer opens a `Checked` `Outbound Order` staged at a `Packing` Zone Bin in a warehouse with at least one active unfrozen `Expedition` Zone Bin
> **When** the Packer assigns all verified units across one or more numbered `Shipping Parcel` packages (`1/N` through `N/N`), previews and generates on-demand client-side vector Code128 or QR package labels (supporting thermal presets `58x40 mm` and `100x50 mm`, custom user-defined millimeter dimensions within width `30..210 mm` and height `20..297 mm`, and A4 sheets without blocking packing; and allowing `Packer` or `Loader / Shipper` to re-print existing parcel labels while the order is `Packed` without altering parcel contents or count), scans or selects an active unfrozen `Expedition` Zone Bin (auto-preselected when only one active `Expedition` Bin exists), and confirms staging
> **Then** the system locks the `Shipping Parcel` count `N`, moves the order's bound transit stock and per-order reservation atomically from the `Packing` Bin to the `Expedition` Bin with balanced `Stock Ledger` entries, and transitions the `Outbound Order` from `Checked` to `Packed`.
>
> — `spec.md §5, AC-09, verbatim` · full text: [spec.md](../spec.md)

### AC-10 — error
> **Given** an authorized Packer interacts with outbound packing in the active warehouse
> **When** the Packer attempts to pack or modify parcel assignments on an order not in `Checked` state (including one under `Checker` discrepancy hold), create zero `Shipping Parcel` packages or leave verified units unassigned across parcels, enter invalid custom label millimeter dimensions outside width `30..210 mm` or height `20..297 mm`, or stage parcels into a non-`Expedition`, inactive, or `Soft Freeze` `Bin`
> **Then** the system blocks the operation and explains in plain language which packing, parcel-assignment, label-dimension, or destination-bin rule failed without altering order status or stock balances.
>
> — `spec.md §5, AC-10, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Extend `LabelItemInput` in `src/shared/labels/barcode-svg.ts` with optional `parcelSequence`, `totalParcels`, `orderNumber`, `partnerName`, `expeditionBinCode`, and control-character/markup sanitization helper.
- [ ] Update `src/shared/labels/pdf-generator.ts` to render `1/N..N/N`, order number, partner name, and Expedition bin cleanly across `58x40 mm`, `100x50 mm`, custom mm, and A4 sheets.
- [ ] Extend `src/shared/labels/label-print-dialog.tsx` with `mode?: "standard" | "shipping_parcel"` preserving non-blocking caller state.
- [ ] Add unit tests in `src/shared/labels/labels.test.ts` covering sanitization, `1/N..N/N` formatting, custom mm bounds (`30..210 x 20..297`), and `<= 50` label cap.

## Edge cases

| Case | Behaviour |
|---|---|
| Malicious HTML/control chars in `partnerName` or `orderNumber` | Stripped/escaped before SVG and `pdf-lib` rendering |
| Custom width `< 30` or `> 210` mm, or height `< 20` or `> 297` mm | Inline validation error preserving dialog and caller form state |
| Cyrillic (`uk`) partner name in `pdf-lib` | Reuses WinAnsi transliteration / canvas fallback without throwing |

## Definition of Done

- [ ] `pnpm test:unit` passes for `src/shared/labels/labels.test.ts`
- [ ] Zero imports from `src/modules/*` inside `src/shared/labels/**`
- [ ] `pnpm typecheck` and `pnpm lint` clean
