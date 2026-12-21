---
id: T11
title: "Build Dock Receiving (SCR-03), Discrepancy (SCR-05), and Quarantine (SCR-06)"
layer: "ui"
deps: ["T3", "T8", "T9"]
blocks: ["T13"]
acs: ["AC-03", "AC-04", "AC-05", "AC-06", "AC-07", "AC-08", "AC-13", "AC-14"]
files_hint:
  - "src/app/[locale]/w/[warehouseId]/inbound/[asnId]/receive/page.tsx"
  - "src/app/[locale]/w/[warehouseId]/inbound/[asnId]/discrepancy/page.tsx"
  - "src/app/[locale]/w/[warehouseId]/inbound/quarantine/page.tsx"
  - "src/modules/inbound/presentation/dock-receiving-client.tsx"
  - "src/modules/inbound/presentation/discrepancy-review-client.tsx"
  - "src/modules/inbound/presentation/quarantine-disposition-client.tsx"
  - "messages/uk.json"
  - "messages/en.json"
owner: "Frontend Lead"
estimate: "L"
context_budget: "L"   # justified: groups the three tightly coupled dock-receiving & supervisor resolution views (SCR-03, SCR-05, SCR-06) sharing receiving/quarantine i18n keys
status: "done"
step: "COMMIT"
---

# T11 — Build Dock Receiving (SCR-03), Discrepancy (SCR-05), and Quarantine (SCR-06)

## Place in the sequence

- **Blocked by:** T3, T8, T9 · **Blocks:** T13 · **Wave:** 5 (parallel with T10, T12).
- **Lane:** shares `messages/{uk,en}.json` with T10, T12.

## Why (user story)

> **As a** Receiver
> **I want** to start receiving an `Expected` `ASN`, scan `SKU`, `SKU Packaging`, and `Bin` barcodes via USB keyboard-wedge, mobile camera, or 1-tap `Simulate Scan`, enter and validate `Batch` and expiry dates, idempotently confirm `good` receipts into a `Receiving` Zone `Bin` (spawning one `Putaway Task` per confirmed batch) and `defect` / `quarantine` (including automatically detected expired or `Batch Hold` lots) directly into a `Quarantine` Zone `Bin` with a mandatory `Reason Code`, and finish receiving into `Received` or `Discrepancy`
> **So that** every physically unloaded unit is recorded accurately without duplicate postings, expired shelf contamination, or unlogged supplier variances.
>
> — `spec.md §4, US-02, verbatim` · full text: [spec.md](../spec.md)

Builds `SCR-03 Dock Receiving Terminal` (3-way barcode scan, UUIDv7 idempotency key rotation, `SCR-04` non-blocking label print), `SCR-05 Discrepancy Review & Closure View`, and `SCR-06 Quarantine Stock & Disposition View`.

## Inlined context

> `SCR-03` states: `default` (`BarcodeScanInput`, `SelectField`, `TextField`, `StatusBadge`, `DataTable`, `Button`), `loading`, `empty` (N/A), `warning` (auto-quarantine expired/held Batch), `validation`, `error` (`403`/`409`/`429`), `success`.
> `SCR-05` states: `default`, `loading`, `empty` (N/A), `validation`, `error`, `success`.
> `SCR-06` states: `default`, `loading`, `empty`, `validation`, `error`, `success`.
>
> — `screens.md §Screens, SCR-03, SCR-05 & SCR-06, abridged` · full text: [screens.md](../screens.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([screens.md](../screens.md) · [spec.md](../spec.md) · [openapi.yaml](../contracts/openapi.yaml)) and follow it. Do not guess.

## Data delta

No DB changes.

## API contract

Consumes `getAsn`, `startReceivingAsn`, `confirmReceiptBatch` (`Idempotency-Key`), `finishReceivingAsn`, `reopenDiscrepancyAsn`, `closeDiscrepancyAsn`, `listQuarantineDispositions`, `createQuarantineDisposition`, and `getLabelMetadata` (`SCR-04`).

— `contracts/openapi.yaml §paths, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

### AC-03 (US-02) — happy

> **Given** an authorized Receiver opens an `Expected` `ASN` in an active warehouse with at least one active, unfrozen `Receiving` Zone `Bin`
> **When** one or more Receivers start receiving (`Expected` to `In Receiving`), scan a `SKU`, `SKU Packaging` (which pre-fills `Base UoM` quantity while permitting splits across quality statuses), or `Bin` barcode via USB keyboard-wedge, mobile camera, or 1-tap `Simulate Scan`, enter or confirm any required `Batch` and expiry date, submit each single-tuple receipt batch `(ASN line / SKU, optional Batch, Quality Status, target Bin, positive integer Base UoM quantity)` for `good` stock into an active unfrozen `Receiving` Zone `Bin` (concurrently across Receivers if multiple workers unload the same delivery), and finish receiving once all lines match expected quantities one-to-one
> **Then** the system idempotently posts the inbound stock receipt through the single-owner inventory boundary, spawns exactly one `Putaway Task` per confirmed receipt batch (attaching the `Putaway Rule`-suggested `Storage` `Bin` with an expected-stock commitment, or marking the task `Needs Target Bin` without blocking receiving if all `Storage` `Bin` locations are full or frozen), and transitions the `ASN` to `Received` and automatically to `Closed` without requiring a `Reason Code`.
>
> — `spec.md §5, AC-03, verbatim` · full text: [spec.md](../spec.md)

### AC-04 (US-02) — happy

> **Given** an authorized Receiver is actively receiving an `In Receiving` `ASN` in an active warehouse with at least one active, unfrozen `Quarantine` Zone `Bin`
> **When** the Receiver flags received units as `defect` or `quarantine` with a mandatory `Reason Code` (or scans or manually enters a `Batch` whose expiry date is earlier than the active warehouse's local calendar date (derived strictly from the warehouse's configured IANA timezone) or that is under `Batch Hold`, which the system automatically detects and routes as `quarantine` with a warning), records a shortage or surplus (comparing total physically received units `good + defect + quarantine` per `ASN` line against expected quantity so `defect`/`quarantine` units do not double-require a separate shortage reason, while posting full physically received `good` surplus quantities into `Receiving` with `Putaway Task` generation) with a mandatory `Reason Code`, and clicks Finish Receiving
> **Then** the system requires the Receiver to confirm or scan an eligible active unfrozen `Quarantine` Zone `Bin` (never silently posting into a previously selected `Receiving` `Bin` and enforcing the same `Bin` active, unfrozen, `static`, and capacity checks), posts `defect` and `quarantine` receipts directly into that `Quarantine` Zone `Bin` (never placing expired or held lots into sellable `Storage`), transitions the `ASN` to `Discrepancy`, and locks further receipt scans on that `ASN` until a Warehouse Manager / Supervisor either reopens or closes it.
>
> — `spec.md §5, AC-04, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Build `SCR-03` (`receive/page.tsx` + `dock-receiving-client.tsx`) with `BarcodeScanInput` focus isolation, UUIDv7 `idempotencyKey` rotation, and `LabelPrintDialog` (`SCR-04`) preserving unsaved form state
- [ ] Build `SCR-05` (`discrepancy/page.tsx` + `discrepancy-review-client.tsx`) for Supervisor reopen/close
- [ ] Build `SCR-06` (`quarantine/page.tsx` + `quarantine-disposition-client.tsx`) for partial/full `Quarantine Disposition`
- [ ] Add `uk` + `en` copy to `messages/uk.json` and `messages/en.json`

## Edge cases

| Case | Behaviour |
|---|---|
| Opening `SCR-04` mid-receipt | Preserves all unsaved `SCR-03` form fields (quantity, batch, expiry, target Bin) |
| USB keyboard-wedge scan while numeric input focused | Ignored by scan handler so focused input is never corrupted (`AC-05`) |

## Definition of Done

- [ ] `SCR-03`, `SCR-05`, and `SCR-06` render all declared manifest states in `uk` and `en` on desktop and mobile
- [ ] `pnpm typecheck`, `pnpm lint`, and `pnpm build` pass
