---
status: Accepted
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-12-21"
feature_size: "L"
ticket: "Step 7 — outbound-fulfillment"
---

# 0003 — Track per-order bound transit in outbound with aggregate bin allocations and inventory InTx primitives

- **Status:** Accepted
- **Date:** 2026-12-21
- **Deciders:** Architect, Nazarii Lesniak

## Context

In the current codebase (`src/shared/db/schema/inventory.ts`), `stock_quants` aggregates balances by `(warehouse_id, location_type, location_id, sku_id, batch_id, quality_status)` with no `order_id` column and enforces `chk_stock_quants_cart_user_no_allocated_expected` (`quantity_allocated = 0` on `cart_user_<id>`). Meanwhile, `outbound-fulfillment` requires strict per-order isolation across co-mingled `Packing` and `Expedition` `Bin` locations and `cart_user_<id>` (AC-12, AC-16f), plus `Expedition Bin -> shipped` write-offs, `cart_user_A -> cart_user_B` transfers, `Packing -> Quarantine` defect moves, and `Packing -> lost_and_found` shortage write-offs—none of which exist yet in `@/modules/inventory`.

## Decision drivers

- Single-owner `inventory` write boundary enforced by Biome (`docs/adr/0002`) — only `src/modules/inventory/infrastructure/**` may touch `stock_quants` and `stock_ledger_entries`.
- Spec AC-12 & AC-16f: zero cross-order transit reservation collisions in shared `Packing`/`Expedition` bins and zero non-zero `Stock Ledger` drifts.
- Backward compatibility with existing `inventory`, `inbound`, and `tasks` queries and natural-key constraints.

## Considered options

1. **Per-order bound transit holdings in `outbound` + aggregate `stock_quants.quantity_allocated` on `Packing`/`Expedition` bins + new trusted `@/modules/inventory` `*InTx` primitives** — Keep `stock_quants` aggregate and unchanged in natural key; track exact per-order ownership (`Storage`, `cart_user_<id>`, `Packing`, `Expedition`) in `outbound` tables while keeping `quantity_allocated` raised on physical `Storage`, `Packing`, and `Expedition` bins; add trusted `*InTx` facade methods in `inventory` for all outbound physical/virtual transitions.
2. **Add nullable `outbound_order_id` directly to `stock_quants`** — Partition `stock_quants` rows per order across all locations and alter `uq_stock_quants_natural_key` and `chk_stock_quants_cart_user_no_allocated_expected`.

## Decision outcome

**Chosen:** Option 1. Keeping `stock_quants` aggregate preserves every existing `inventory`, `inbound`, and `tasks` invariant and index without multiplying quant cardinality, while keeping `quantity_allocated` raised on `Packing`/`Expedition` bins prevents manual moves or other orders from poaching bound transit stock, and `outbound`'s per-order tables enforce exact order-level ownership.

## Consequences

**Positive**
- Zero breaking changes to `stock_quants` natural keys, `FEFO / FIFO Allocation`, or existing `inbound`/`tasks` queries.
- Manual bin moves and ad-hoc adjustments automatically respect `quantity_allocated <= quantity_on_hand` on `Packing` and `Expedition` bins.
- All stock mutations remain 100% inside the single-owner `@/modules/inventory` facade with balanced zero-sum `Stock Ledger` entries.

**Negative**
- `outbound` and `inventory` must keep per-order holding rows and aggregate `stock_quants.quantity_allocated` strictly synchronized inside the same ACID transaction (covered by integration reconciliation tests).
- Requires adding 7 trusted `*InTx` primitives to `src/modules/inventory/service.ts` (`transferAllocatedToCartInTx`, `transferCartToStagingBinInTx`, `transferStagingBinToStagingBinInTx`, `dispatchFromExpeditionBinInTx`, `transferBetweenVirtualCartsInTx`, `writeOffAllocatedShortageInTx`, `moveAllocatedToQuarantineInTx` accepting `qualityStatus: "defect" | "quarantine"` for AC-08 damaged units and AC-03 expired/held lot routing).

**Neutral**
- `cart_user_<id>` remains unallocated at the `stock_quants` level (`quantity_allocated = 0`), with per-order ownership enforced by `outbound` transit rows and the worker's single-active-task invariant.

## Links

- Spec: [[../spec.md]]
- SAD: [[../sad.md]] §4, §5
- Related ADR: [[0006-orchestrate-outbound-writes-synchronously-in-acid-transactions-with-single-winner-shipped-and-non-destructive-supervisor-holds]]
