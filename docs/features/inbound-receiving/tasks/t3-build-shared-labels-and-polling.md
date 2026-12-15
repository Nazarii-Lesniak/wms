---
id: T3
title: "Build shared browser-local label generator and idle/visibility polling hook"
layer: "ui"
deps: []
blocks: ["T10", "T11", "T12"]
acs: ["AC-06", "AC-07", "AC-12"]
files_hint:
  - "package.json"
  - "src/shared/labels/index.ts"
  - "src/shared/labels/barcode-svg.ts"
  - "src/shared/labels/pdf-generator.ts"
  - "src/shared/labels/label-print-dialog.tsx"
  - "src/shared/labels/labels.test.ts"
  - "src/shared/polling/index.ts"
  - "src/shared/polling/query-provider.tsx"
  - "src/shared/polling/use-idle-visibility-gate.ts"
  - "src/shared/polling/polling.test.ts"
owner: "Frontend Lead"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T3 — Build shared browser-local label generator and idle/visibility polling hook

## Place in the sequence

- **Blocked by:** none · **Blocks:** T10, T11, T12 · **Wave:** 1 (parallel with T1, T2).
- **Lane:** own lane (`src/shared/labels/` and `src/shared/polling/`).

## Why (user story)

> **As a** Receiver, WMS Operator / Dispatcher, or Picker / Storekeeper
> **I want** to preview and generate on-demand vector Code128 / QR barcode labels for any active `SKU` (pre-receipt or received, with optional `Batch` and expiry date) and active `Bin` addresses using thermal presets (`58x40 mm`, `100x50 mm`), custom user-defined millimeter dimensions within scannable bounds, or A4 sheet layouts (single-item multi-copy or multi-item batches) on mobile or desktop without blocking receiving or losing unsaved receiving inputs
> **So that** unlabeled goods and damaged shelf stickers can be labeled reliably on any printer size while keeping dock operations uninterrupted.
>
> — `spec.md §4, US-03, verbatim` · full text: [spec.md](../spec.md)

Builds `src/shared/labels/` (`LabelPrintDialog` `SCR-04` with Code128/QR vector SVG & `pdf-lib` PDF export) and `src/shared/polling/` (`QueryClientProvider` + `useIdleVisibilityGate(90_000)`).

## Inlined context

> Hosting the reusable `SCR-04` label renderer/dialog in `src/shared/labels/` (pure client utility with zero module imports) allows both `inbound/presentation` (`SCR-01`/`SCR-03`) and `tasks/presentation` (`SCR-07`) to launch it without violating Biome's `noImportCycles` rule.
>
> — `sad.md §4, Strategic choice 6, verbatim` · full text: [sad.md](../sad.md)

> **Screens:** `SCR-04` states: `default`, `loading`, `empty` (N/A), `validation` (`30..210 mm` width x `20..297 mm` height, `<= 50` labels), `error`, `success` (preserves caller form state).
>
> — `screens.md §Screens, SCR-04, abridged` · full text: [screens.md](../screens.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [screens.md](../screens.md) · [adr/0006](../adr/0006-render-vector-barcodes-and-pdf-labels-locally-in-browser.md)) and follow it. Do not guess.

## Data delta

No DB changes.

## API contract

Consumes `GET /api/v1/warehouses/{warehouseId}/labels/metadata` (`LabelMetadataResponse`, `<= 50` items).

— `contracts/openapi.yaml, operationId getLabelMetadata, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

### AC-06 (US-03) — happy

> **Given** an authorized Receiver, WMS Operator / Dispatcher, or Picker / Storekeeper opens on-demand label printing for any active `SKU` (pre-receipt from catalog/`ASN` or received, with optional `Batch` and expiry date) or active physical `Bin` in the active warehouse
> **When** the actor selects a thermal preset (`58x40 mm` or `100x50 mm`), enters custom millimeter width and height dimensions within scannable bounds, or selects an A4 sheet layout (either N copies of one label or a multi-item batch of selected `SKU`/`Bin` labels up to 50 per sheet) and triggers preview or PDF generation on mobile or desktop
> **Then** the system renders crisp vector labels locally in the browser—using Code128 for `Bin` addresses and non-batch `SKU` labels (falling back to the `SKU` code whenever its optional barcode is unset) and structured QR payloads encoding `SKU`, `Batch`, and expiry date for batch-bearing labels (so scanning them auto-populates `SKU`, `Batch`, and expiry)—with deterministic text truncation and mandatory barcode quiet-zone margins in both `uk` and `en`, preserves all unsaved receiving form state across preview and download, and never blocks receiving when no physical printer is connected.
>
> — `spec.md §5, AC-06, verbatim` · full text: [spec.md](../spec.md)

### AC-07 (US-03) — error

> **Given** an authorized actor is configuring custom millimeter dimensions for an on-demand `SKU` or `Bin` barcode label
> **When** the actor enters non-numeric, zero, negative, or out-of-bounds width or height values that cannot preserve a scannable barcode and quiet zone or exceed maximum printable sheet dimensions
> **Then** the system blocks label generation and explains the allowed millimeter bounds in plain language without discarding any active receiving inputs.
>
> — `spec.md §5, AC-07, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Install `jsbarcode`, `qrcode`, `pdf-lib`, `@tanstack/react-query` (via `pnpm add` with `BypassSandbox: true`)
- [ ] Implement `src/shared/labels/` (`barcode-svg.ts`, `pdf-generator.ts` with embedded Cyrillic/Unicode font subset, `label-print-dialog.tsx` composing `FormDialog`, `SelectField`, `TextField`, `ErrorAlert`, `Button`, `Toast`)
- [ ] Implement `src/shared/polling/` (`query-provider.tsx`, `use-idle-visibility-gate.ts` with 90s idle + visibility pause, 8–10s active interval)
- [ ] Write unit tests in `src/shared/labels/labels.test.ts` and `src/shared/polling/polling.test.ts`

## Edge cases

| Case | Behaviour |
|---|---|
| Custom dimensions outside `30..210 mm` x `20..297 mm` or non-numeric | Inline validation error; caller receiving inputs remain untouched |
| Cyrillic (`uk`: `ї`, `є`, `ґ`) in SKU name / Batch | Safely escaped/truncated and rendered with embedded Unicode font in `pdf-lib` |

## Definition of Done

- [ ] Unit tests pass for Code128/QR payload encoding, millimeter bounds (`30..210` x `20..297`), `<= 50` A4 limit, and `useIdleVisibilityGate(90_000)`
- [ ] `pnpm typecheck` and `pnpm lint` pass
