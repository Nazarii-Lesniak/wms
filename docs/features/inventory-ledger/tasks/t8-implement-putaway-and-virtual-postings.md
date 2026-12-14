---
id: T8
title: "Implement Putaway Suggestion, Expected Commitment, Soft Freeze Redirect, and Virtual Posting use cases"
layer: "app"
deps: ["T2", "T3", "T4"]
blocks: ["T9"]
acs: ["AC-09", "AC-11", "AC-12", "AC-13"]
files_hint:
  - "src/modules/inventory/application/putaway-expected-use-cases.ts"
  - "src/modules/inventory/application/virtual-posting-use-cases.ts"
  - "src/modules/inventory/application/putaway-and-virtual.test.ts"
owner: "Backend Lead"
estimate: "L"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T8 — Implement Putaway Suggestion, Expected Commitment, Soft Freeze Redirect, and Virtual Posting use cases

## Place in the sequence

- **Blocked by:** T2, T3, T4 · **Blocks:** T9 — Implement Inventory cross-context IoC adapters and wire dual-tier facade + instrumentation · **Wave:** 3 (parallel with T5, T6, T7).
- **Lane:** Own lane (`putaway-expected-use-cases.ts`, `virtual-posting-use-cases.ts`).

## Why (user story)

> **As a** Receiver, Picker / Storekeeper, WMS Operator / Dispatcher, or Loader / Shipper
> **I want** the system to suggest optimal target `Bin` locations via the four-tier `Putaway Rule` cascade (respecting `Quarantine`, static-bin bindings, metric weight including expected commitments, and per-unit dimensions), reserve, redirect upon `Soft Freeze`, or release expected stock commitments atomically, and expose service-level `Stock Ledger` posting primitives for `external_supplier`, `cart_user_<id>`, and `shipped`
> **So that** inbound putaways never exceed rack capacity, double-commit the same bin concurrently, or leave stranded expected stock when a bin is frozen, and Step 6–7 workflows can execute zero-sum receipts, cart picks/putbacks, and dispatches through one audited inventory boundary.
>
> — `spec.md §4, US-05, verbatim` · full text: [spec.md](../spec.md)

This task implements 4-tier putaway suggestions + atomic expected commitments (`commit`, `release`, `Soft Freeze` redirect with `is_unplaced`) and Step 6–7 virtual-location posting primitives (`AC-13`).

## Inlined context

> **Chosen:** Option 1 (`expected_commitments` + transactional `InventoryFreezeRedirectPort`). It preserves per-commitment `putaway_rule_id` references even after consumption/release (`AC-02`), enables Step 6 inbound tasks to consume or release exact expected commitments without guessing, guarantees atomic `Soft Freeze` redirection (`AC-12`) without import cycles, and surfaces any stranded `unplaced` expectations immediately in `SCR-01`.
>
> — `adr/0006, Decision outcome, verbatim` · full text: [0006](../adr/0006-track-expected-commitments-and-redirect-atomically-on-soft-freeze.md)

> **Hard rule:** Virtual boundary endpoints (`external_supplier`, `shipped`, `lost_and_found`) never get `stock_quants` rows; `cart_user_<id>` keeps `quantity_allocated = 0` and `quantity_expected = 0` (`ADR-0002`, `AC-13`).
>
> — `sad.md §4, Strategic Choice 2, abridged` · full text: [sad.md](../sad.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [openapi.yaml](../contracts/openapi.yaml)) and follow it. Do not guess.

## Data delta

Creates/updates `expected_commitments` (`status`, `is_unplaced`, `bin_id`) synced with `stock_quants.quantity_expected`; updates `stock_quants` (`bin` & `cart_user`) and appends `stock_ledger_entries` (`data-model.md §Entities`).

— `data-model.md §Entities, expected_commitments, abridged` · full text: [data-model.md](../data-model.md)

## API contract

- `POST /api/warehouses/{warehouseId}/inventory/putaway/suggest-and-commit` → `201 PutawaySuggestionResponse`.
- `POST /api/warehouses/{warehouseId}/inventory/expected-commitments/{commitmentId}/release` → `200 ExpectedCommitment`.
- `POST /api/warehouses/{warehouseId}/inventory/transfers/virtual` → `201 VirtualTransferResponse` (`external_supplier_to_bin`, `bin_to_cart`, `cart_to_bin`, `cart_to_shipped`).

— `contracts/openapi.yaml, suggestAndCommitPutaway / releaseExpectedCommitment / postVirtualLocationTransfer, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

### AC-09 (US-05) — happy
> **Given** incoming or in-transit stock for an active SKU (with optional Batch, Quality Status of `good`, `defect`, or `quarantine`, and integer Base UoM quantity) needs a target Bin or has an active expected commitment
> **When** putaway suggestion runs—or when expected stock is committed, redirected after a Soft Freeze on the target Bin, or released upon putaway completion or cancellation
> **Then** the engine selects the highest-ranked active, unfrozen Bin with sufficient capacity across four tiers: (1) Quarantine Zone bins for `defect` / `quarantine` Quality Status items or Batch Hold lots, (2) the SKU's bound active static Bin(s) ordered by ascending priority rank then Pick Sequence (falling through to Tier 3 when all bound static Bins are under Soft Freeze or lack remaining capacity), (3) matching active Putaway Rule criteria scoped strictly to `dynamic` `Storage` Bins (evaluating `SKU`-scoped rules ahead of `SKU Category`-scoped rules, then ascending priority rank and creation order, checking preferred Tier Level ranges before falling back across remaining `dynamic` `Storage` Bins, and never targeting unbound or another SKU's `static` Bins), and (4) active `dynamic` `Storage` Bins ordered by Tier Level and Pick Sequence (allowing mixed SKU and Batch unless restricted by a matching rule evaluated against both `on-hand` and `expected` stock)—skipping weight-capped bins for unweighed SKU items and checking cumulative weight (on-hand + expected + incoming) plus per-unit dimensions while atomically committing, redirecting upon Soft Freeze (via an atomic cross-context redirect hook triggered by topology `Soft Freeze` or explicit worker invocation; if no eligible fallback Bin exists, retaining the `expected` balance on the frozen Bin flagged as an unplaced exception for manual reassignment or cancellation), or releasing expected stock.
>
> — `spec.md §5, AC-09, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Implement `suggestAndCommitPutawayInTx`, `releaseExpectedCommitmentInTx`, and `redirectExpectedOnSoftFreezeInTx` in `putaway-expected-use-cases.ts`
- [ ] Implement `postVirtualLocationTransferInTx` (`external_supplier_to_bin`, `bin_to_cart`, `cart_to_bin`, `cart_to_shipped`) with role checks (`Receiver`, `Picker / Storekeeper`, `Loader / Shipper`) in `virtual-posting-use-cases.ts`
- [ ] Cover 4-tier fallback, `is_unplaced = true` when no Bin fits on `Soft Freeze`, commitment consumption, and virtual transfers in `putaway-and-virtual.test.ts`

## Edge cases

| Case | Expected behaviour |
|---|---|
| `Soft Freeze` with zero eligible fallback `Bin`s | Retains `expected` balance on frozen `Bin` with `expected_commitments.is_unplaced = true` (`AC-09`). |
| `Bin -> cart_user_<id>` on `Batch Hold` or `Soft Freeze` `Bin` | Blocked with `CONFLICT` / `LOCATION_FROZEN` (`AC-13`). |
| `cart_user_<id> -> shipped` exceeding actor's cart balance | Blocked with `INSUFFICIENT_STOCK` (`AC-13`). |
