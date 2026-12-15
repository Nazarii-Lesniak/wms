---
id: T2
title: "Implement inbound and tasks domain state machines and invariants"
layer: "domain"
deps: []
blocks: ["T4", "T5"]
acs: ["AC-01", "AC-02", "AC-03", "AC-04", "AC-05", "AC-08", "AC-09", "AC-10", "AC-11"]
files_hint:
  - "src/modules/inbound/domain/index.ts"
  - "src/modules/inbound/domain/asn-state-machine.ts"
  - "src/modules/inbound/domain/batch-expiry-rules.ts"
  - "src/modules/inbound/domain/reason-codes.ts"
  - "src/modules/inbound/domain/inbound-domain.test.ts"
  - "src/modules/tasks/domain/index.ts"
  - "src/modules/tasks/domain/putaway-state-machine.ts"
  - "src/modules/tasks/domain/task-reason-codes.ts"
  - "src/modules/tasks/domain/tasks-domain.test.ts"
owner: "Backend Lead"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T2 — Implement inbound and tasks domain state machines and invariants

## Place in the sequence

- **Blocked by:** none · **Blocks:** T4, T5 · **Wave:** 1 (parallel with T1, T3).
- **Lane:** own lane (`src/modules/*/domain/**` pure TypeScript).

## Why (user story)

> **As a** Receiver
> **I want** to start receiving an `Expected` `ASN`, scan `SKU`, `SKU Packaging`, and `Bin` barcodes via USB keyboard-wedge, mobile camera, or 1-tap `Simulate Scan`, enter and validate `Batch` and expiry dates, idempotently confirm `good` receipts into a `Receiving` Zone `Bin` (spawning one `Putaway Task` per confirmed batch) and `defect` / `quarantine` (including automatically detected expired or `Batch Hold` lots) directly into a `Quarantine` Zone `Bin` with a mandatory `Reason Code`, and finish receiving into `Received` or `Discrepancy`
> **So that** every physically unloaded unit is recorded accurately without duplicate postings, expired shelf contamination, or unlogged supplier variances.
>
> — `spec.md §4, US-02, verbatim` · full text: [spec.md](../spec.md)

Implements pure domain state machines, reason-code validators, warehouse-IANA-timezone batch expiry checks, and task invariants with zero DB/React/Next imports.

## Inlined context

> `src/modules/*/domain/**` cannot import `react`, `react-dom`, `next`, `next/*`, `drizzle-orm`, `@/shared/db/*`, outer layers (`../application/*`, `../infrastructure/*`, `../presentation/*`), or deep cross-module paths (`biome.json:78-111`).
>
> — `docs/architecture-map.md §Conventions, verbatim` · full text: [architecture-map.md](../../../architecture-map.md)

> **Hard rule:** Batch expiry date comparisons derived strictly from the active warehouse's configured IANA timezone via `resolveWarehouseLocalDate`.
>
> — `sad.md §8, Internationalisation & timezones, abridged` · full text: [sad.md](../sad.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [data-model.md](../data-model.md)) and follow it. Do not guess.

## Data delta

No DB changes.

## API contract

Internal — no API surface.

## Acceptance criteria

### AC-02 (US-01) — error

> **Given** an authorized WMS Operator / Dispatcher is creating, editing, releasing, or cancelling an `ASN` in the active warehouse
> **When** the WMS Operator / Dispatcher selects an inactive or customer-only Partner, submits zero lines or duplicate SKU lines, enters a non-positive or non-integer `Base UoM` quantity, references an inactive SKU or mismatched `SKU Packaging`, or attempts to edit or remove an `ASN` that has already left `Draft` (or cancel an `ASN` once receiving has started)
> **Then** the system blocks the action and explains in plain language which validation or lifecycle rule failed without altering existing `ASN` records.
>
> — `spec.md §5, AC-02, verbatim` · full text: [spec.md](../spec.md)

### AC-05 (US-02) — error

> **Given** an authorized Receiver is operating the receiving terminal for an `In Receiving` `ASN`
> **When** a USB keyboard-wedge barcode scan arrives while a non-scan numeric or text input is focused (whereas scans arriving in the dedicated scan input or while no form input is focused are routed to the scan handler), matches the wrong entity type, or references a `SKU` not listed on the `ASN`, the Receiver enters an existing warehouse `Batch` code with a conflicting expiry date (including supplying an expiry date for an existing batch recorded without one), supplies `Batch` or expiry fields for an untracked `SKU`, omits a mandatory `Batch` or expiry date for a batch-tracked or expiry-tracked `SKU`, submits `defect`, `quarantine`, shortage, or surplus without a valid `Reason Code` (or omits the explanation for `other`), submits a receipt into an inactive, `Soft Freeze`, capacity-violating, wrong-SKU `static`, or wrong-zone `Bin` (or when zero eligible active unfrozen `Receiving` or `Quarantine` Zone `Bin` locations exist for the selected `Quality Status`), or triggers a rapid duplicate confirmation submission of the same receipt batch
> **Then** the system rejects malformed or wrong-entity scans without corrupting form inputs or submitting partial data, blocks invalid batch dates, missing reasons, unavailable target bins, or late receipt submissions after the `ASN` has left `In Receiving` with a clear plain-language error, and deduplicates repeated submissions of the same receipt confirmation attempt without collapsing two distinct physical receipt batches of identical `SKU` and quantity.
>
> — `spec.md §5, AC-05, verbatim` · full text: [spec.md](../spec.md)

### AC-10 (US-05) — domain invariant

> **Given** a Picker / Storekeeper interacts with the `Putaway Task` queue in an active warehouse
> **When** the worker attempts to claim a `Putaway Task` already claimed by another worker or while already holding another `In Progress` `Putaway Task`, confirm placement into an inactive, `Soft Freeze`, non-`Storage`, wrong-SKU `static`, or over-capacity `Bin`, submit a manual target-`Bin` override without a valid `Reason Code`, abort while zero active unfrozen `Bin` locations exist in the source zone, or confirm pickup when source stock is unavailable
> **Then** the system blocks the operation atomically and names the violated task-claim, freeze, static-bin, capacity, or reason invariant in plain language, leaving `Stock Quant` balances, expected commitments, and task state unchanged.
>
> — `spec.md §5, AC-10, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Implement `inbound/domain`: `asn-state-machine.ts`, `batch-expiry-rules.ts` (warehouse IANA TZ), `reason-codes.ts`, and `inbound-domain.test.ts`
- [ ] Implement `tasks/domain`: `putaway-state-machine.ts`, `task-reason-codes.ts`, and `tasks-domain.test.ts`
- [ ] Export pure types/validators via `src/modules/inbound/domain/index.ts` and `src/modules/tasks/domain/index.ts`

## Edge cases

| Case | Behaviour |
|---|---|
| `other` reason code with whitespace-only explanation | Rejected by domain validator (`btrim(explanation).length >= 1`) |
| `defect`/`quarantine` units on an ASN line | Included in total received `good + defect + quarantine` vs expected so defect units do not double-require a shortage reason |

## Definition of Done

- [ ] Pure-domain unit tests pass (`pnpm test:unit`) for ASN lifecycle, Batch/expiry rules, Quarantine Disposition guards, and Putaway Task invariants
- [ ] `pnpm typecheck` and `pnpm lint` (Biome domain boundary rules) pass
