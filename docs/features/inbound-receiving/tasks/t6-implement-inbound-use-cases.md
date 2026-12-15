---
id: T6
title: "Implement inbound application use cases and public barrel"
layer: "app"
deps: ["T4", "T5"]
blocks: ["T8", "T9"]
acs: ["AC-01", "AC-02", "AC-03", "AC-04", "AC-05", "AC-08", "AC-13", "AC-14"]
files_hint:
  - "src/modules/inbound/application/asn-use-cases.ts"
  - "src/modules/inbound/application/receiving-use-cases.ts"
  - "src/modules/inbound/application/quarantine-use-cases.ts"
  - "src/modules/inbound/application/inbound-use-cases.test.ts"
  - "src/modules/inbound/index.ts"
owner: "Backend Lead"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T6 — Implement inbound application use cases and public barrel

## Place in the sequence

- **Blocked by:** T4, T5 · **Blocks:** T8, T9 · **Wave:** 3 (parallel with T7).
- **Lane:** own lane (`src/modules/inbound/application/` and `src/modules/inbound/index.ts`).

## Why (user story)

> **As a** Receiver
> **I want** to start receiving an `Expected` `ASN`, scan `SKU`, `SKU Packaging`, and `Bin` barcodes via USB keyboard-wedge, mobile camera, or 1-tap `Simulate Scan`, enter and validate `Batch` and expiry dates, idempotently confirm `good` receipts into a `Receiving` Zone `Bin` (spawning one `Putaway Task` per confirmed batch) and `defect` / `quarantine` (including automatically detected expired or `Batch Hold` lots) directly into a `Quarantine` Zone `Bin` with a mandatory `Reason Code`, and finish receiving into `Received` or `Discrepancy`
> **So that** every physically unloaded unit is recorded accurately without duplicate postings, expired shelf contamination, or unlogged supplier variances.
>
> — `spec.md §4, US-02, verbatim` · full text: [spec.md](../spec.md)

Implements all `inbound` application use cases (ASN CRUD/release/cancel, dock receiving + idempotency + auto-quarantine + Finish Receiving, Discrepancy reopen/close, Quarantine Disposition) and exports the public barrel `src/modules/inbound/index.ts`.

## Inlined context

> Every mutating cross-module transaction acquires `lockWarehouseForUpdate` first to preserve the repository lock hierarchy (`warehouses -> documents -> tasks -> locations -> stock_quants -> stock_ledger`) without AB-BA deadlocks.
>
> — `sad.md §6, Runtime view, verbatim` · full text: [sad.md](../sad.md)

> **Hard rule:** `Release to Good` is permitted only when the `Batch` is neither under `Batch Hold` nor expired against the active warehouse's local calendar date (derived strictly from the warehouse's configured IANA timezone).
>
> — `spec.md §5, AC-08, abridged` · full text: [spec.md](../spec.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [openapi.yaml](../contracts/openapi.yaml)) and follow it. Do not guess.

## Data delta

Orchestrates transactional writes across `asns`, `asn_lines`, `inbound_receipt_batches`, `quarantine_dispositions`, `batches`, `stock_quants`, `stock_ledger_entries`, `expected_commitments`, and `warehouse_tasks` (via `tasks.createPutawayTaskInTx`).

— `data-model.md §Entities, abridged` · full text: [data-model.md](../data-model.md)

## API contract

Implements backing use cases for `listAsns`, `createAsn`, `getAsn`, `updateDraftAsn`, `deleteDraftAsn`, `releaseAsn`, `cancelAsn`, `startReceivingAsn`, `confirmReceiptBatch`, `finishReceivingAsn`, `reopenDiscrepancyAsn`, `closeDiscrepancyAsn`, `listQuarantineDispositions`, and `createQuarantineDisposition`.

— `contracts/openapi.yaml §paths, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

### AC-04 (US-02) — happy

> **Given** an authorized Receiver is actively receiving an `In Receiving` `ASN` in an active warehouse with at least one active, unfrozen `Quarantine` Zone `Bin`
> **When** the Receiver flags received units as `defect` or `quarantine` with a mandatory `Reason Code` (or scans or manually enters a `Batch` whose expiry date is earlier than the active warehouse's local calendar date (derived strictly from the warehouse's configured IANA timezone) or that is under `Batch Hold`, which the system automatically detects and routes as `quarantine` with a warning), records a shortage or surplus (comparing total physically received units `good + defect + quarantine` per `ASN` line against expected quantity so `defect`/`quarantine` units do not double-require a separate shortage reason, while posting full physically received `good` surplus quantities into `Receiving` with `Putaway Task` generation) with a mandatory `Reason Code`, and clicks Finish Receiving
> **Then** the system requires the Receiver to confirm or scan an eligible active unfrozen `Quarantine` Zone `Bin` (never silently posting into a previously selected `Receiving` `Bin` and enforcing the same `Bin` active, unfrozen, `static`, and capacity checks), posts `defect` and `quarantine` receipts directly into that `Quarantine` Zone `Bin` (never placing expired or held lots into sellable `Storage`), transitions the `ASN` to `Discrepancy`, and locks further receipt scans on that `ASN` until a Warehouse Manager / Supervisor either reopens or closes it.
>
> — `spec.md §5, AC-04, verbatim` · full text: [spec.md](../spec.md)

### AC-08 (US-04) — happy

> **Given** an authorized Warehouse Manager / Supervisor reviews a `Discrepancy` `ASN` or `defect` / `quarantine` stock residing in an active unfrozen `Quarantine` Zone `Bin`
> **When** the Warehouse Manager / Supervisor either reopens the `Discrepancy` `ASN` back to `In Receiving` for missed scans or approves and closes it (`Discrepancy` to `Closed`) with a mandatory `Reason Code`, or executes a `Quarantine Disposition` with a mandatory `Reason Code` (`Release to Good`, `Write-off / Scrap`, or `Return to Supplier`)
> **Then** reopening unlocks dock scanning in append-only mode (prior confirmed receipt batches and `Stock Ledger` entries remain immutable; if additional scans bring all lines to exact 1:1 `good` fulfillment with zero `defect`/`quarantine` receipts, Finish Receiving transitions the `ASN` to `Received -> Closed`, otherwise it returns to `Discrepancy`), while closing freezes the `ASN` document without disturbing already-spawned `Putaway Task` records; `Release to Good` is permitted only when the `Batch` is neither under `Batch Hold` (requiring the supervisor to lift the `Batch Hold` first) nor expired against the active warehouse's local calendar date (derived strictly from the warehouse's configured IANA timezone; expired lots allow only `Write-off / Scrap` or `Return to Supplier`), atomically converts the selected units' `Quality Status` to `good` through the inventory boundary, and spawns a `Putaway Task` from that `Quarantine` `Bin` to `Storage`; `Write-off / Scrap` posts a compensating outflow to `lost_and_found`; and `Return to Supplier` posts a compensating outflow to `external_supplier`.
>
> — `spec.md §5, AC-08, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Implement `asn-use-cases.ts` (create, update Draft, delete Draft, release, cancel, list, get)
- [ ] Implement `receiving-use-cases.ts` (startReceiving, confirmReceiptBatch with `idempotency_key` & auto-quarantine, finishReceiving)
- [ ] Implement `quarantine-use-cases.ts` (reopen, close Discrepancy, partial/full `Quarantine Disposition`, list dispositions)
- [ ] Export public facade + `CatalogUsagePort` / `BinOccupancyPort` adapters in `src/modules/inbound/index.ts`

## Edge cases

| Case | Behaviour |
|---|---|
| `confirmReceiptBatch` when `Storage` is full/frozen | Spawns `Putaway Task` with `needs_target_bin = true` without blocking receiving |
| `Close Discrepancy` while `Putaway Task` records are active | Closes ASN cleanly without cancelling or altering spawned tasks (`AC-14e`) |

## Definition of Done

- [ ] Unit tests pass for all `inbound` use cases (`AC-01`–`AC-05`, `AC-08`, `AC-13`, `AC-14c/e`)
- [ ] `pnpm typecheck` and `pnpm lint` pass
