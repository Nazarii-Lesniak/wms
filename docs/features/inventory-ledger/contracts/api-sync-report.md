---
status: Passed
date: "2026-12-14"
feature: "inventory-ledger"
feature_size: "L"
---

# API Sync & Drift Report — inventory-ledger

> Derived from [data-model.md](../data-model.md), [sad.md](../sad.md) §6, and [spec.md](../spec.md) §4–§5. Note: in runtime execution (`ADR-0001`), the web UI consumes these contracts in-process via Next.js Server Actions / RSC calling `src/modules/inventory/index.ts`, while `openapi.yaml` locks the canonical request/response/error contract for Step 5–7 consumers.

## Section A — Field-Origins Table

| schema_path | origin | confidence |
|---|---|---|
| `PutawayRule.id` | `data-model.md` → `putaway_rules.id` (UUID PK) | high |
| `PutawayRule.warehouseId` | `data-model.md` → `putaway_rules.warehouse_id` (UUID FK) | high |
| `PutawayRule.ruleKind` | `data-model.md` → `putaway_rules.rule_kind` (`static_bin` / `dynamic`) | high |
| `PutawayRule.staticBinId` | `data-model.md` → `putaway_rules.static_bin_id` (UUID FK) | high |
| `PutawayRule.skuId` | `data-model.md` → `putaway_rules.sku_id` (UUID FK) | high |
| `PutawayRule.skuCategoryId` | `data-model.md` → `putaway_rules.sku_category_id` (UUID FK) | high |
| `PutawayRule.targetZoneId` | `data-model.md` → `putaway_rules.target_zone_id` (UUID FK) | high |
| `PutawayRule.minTierLevel` | `data-model.md` → `putaway_rules.min_tier_level` (`1..99`) | high |
| `PutawayRule.maxTierLevel` | `data-model.md` → `putaway_rules.max_tier_level` (`1..99`) | high |
| `PutawayRule.allowMixedSku` | `data-model.md` → `putaway_rules.allow_mixed_sku` (BOOLEAN) | high |
| `PutawayRule.allowMixedBatch` | `data-model.md` → `putaway_rules.allow_mixed_batch` (BOOLEAN) | high |
| `PutawayRule.priorityRank` | `data-model.md` → `putaway_rules.priority_rank` (`> 0`) | high |
| `PutawayRule.isActive` | `data-model.md` → `putaway_rules.is_active` (BOOLEAN) | high |
| `PutawayRule.createdAt` / `updatedAt` | `data-model.md` → `putaway_rules.created_at` / `updated_at` | high |
| `LostAndFoundAdjustmentRequest.binId` | `spec.md` §5 `AC-03` + `data-model.md` → `stock_quants.location_id` | high |
| `LostAndFoundAdjustmentRequest.quantityDelta` | `spec.md` §5 `AC-03` (signed integer delta updating `stock_quants.quantity_on_hand`) | high |
| `LostAndFoundAdjustmentRequest.reasonCode` | `data-model.md` → `stock_ledger_entries.reason_code` (`enum`) | high |
| `LostAndFoundAdjustmentRequest.reasonExplanation` | `data-model.md` → `stock_ledger_entries.reason_explanation` (`<= 1000`) | high |
| `ManualStockMoveRequest.sourceBinId` / `destinationBinId` | `spec.md` §5 `AC-05` + `data-model.md` → `stock_ledger_entries.from/to_location_id` | high |
| `ManualStockMoveRequest.quantity` / `packagingId` | `spec.md` §5 `AC-05`/`AC-06` (`sku_packaging` multiplier → integer `Base UoM`) | high |
| `StockQuant.*` | `data-model.md` → `stock_quants.*` (`quantityAvailable` derived `onHand - allocated`) | high |
| `StockQuantPage.reconciliation` | `spec.md` §5 `AC-10` (computed zero-sum parity summary) | medium |
| `StockLedgerEntry.*` | `data-model.md` → `stock_ledger_entries.*` | high |
| `StockLedgerPage.boundaryTotals` | `spec.md` §5 `AC-10` (computed signed ledger boundary aggregates) | medium |
| `FefoFifoAllocationRequest.*` / `Response.*` | `spec.md` §5 `AC-07`/`AC-08` + `sad.md` §6 Flow 2 & Flow 6 | high |
| `PutawaySuggestionRequest.*` / `Response.*` | `spec.md` §5 `AC-09` + `data-model.md` → `expected_commitments.*` | high |
| `ExpectedCommitment.*` | `data-model.md` → `expected_commitments.*` | high |
| `VirtualTransferRequest.*` | `spec.md` §5 `AC-13` + `data-model.md` → `stock_ledger_entries.*` / `expected_commitments.id` | high |
| `*.items` / `has_next` / `has_prev` / `next_cursor` | Derived (cursor pagination wrapper `limit <= 100` per `spec.md` §6.1) | high |

## Section B — Drift Findings (4-Point Checklist)

1. **Endpoint ↔ data-model** *(core)* — **✓**
   Every endpoint in `openapi.yaml` reads or mutates ≥1 entity in `data-model.md` (`putaway_rules`, `stock_quants`, `stock_ledger_entries`, `expected_commitments`, `inventory_write_rate_limit_events`).
2. **Error code ↔ repo error definition** *(core)* — **✓**
   Every `Error.code` enum value (`INSUFFICIENT_STOCK`, `LOCATION_FROZEN`, `TASK_ALREADY_CLAIMED`, `QUOTA_EXCEEDED`, `VALIDATION_ERROR`, `UNAUTHORIZED`, `FORBIDDEN`, `NOT_FOUND`, `CONFLICT`, `RATE_LIMITED`, `INTERNAL_ERROR`) matches `APP_ERROR_CODES` in `src/shared/errors/index.ts:1-13` verbatim.
3. **Validation ↔ constraint** *(core)* — **✓**
   Bounds (`minTierLevel`/`maxTierLevel` `1..99`, `priorityRank >= 1`, `quantity >= 1`, `limit 1..100`, `operationReference <= 120`, `sourceReference <= 120`, `reasonExplanation <= 1000`, UUID formats, and enums) match `data-model.md` `CHECK` constraints and `spec.md` §5–§6.1.
4. **OpenAPI ↔ sequence** *(supporting)* — **✓**
   All user-facing and service-boundary §6 flows (`US-01`–`US-06`) and their `alt` error branches (`400`, `401`, `403`, `404`, `409`, `422`, `423`, `429`) map 1:1 to `openapi.yaml`. Internal-only cross-context IoC ports in §6 (`Soft Freeze` redirect hook in Critical flow 3, `ReservationRelocationPort` in Critical flow 1, and `BinOccupancyPort` / `CatalogUsagePort` in Cross-cutting flow 10) run strictly in-process inside caller transactions (`topology`, `catalog`, `outbound`) and intentionally expose no standalone HTTP route (`is_unplaced` outcomes surface through `listStockQuants`).

## AC → Operation Coverage Cross-Check

| AC | Covered by OpenAPI operation(s) / internal boundary |
|---|---|
| `AC-01`, `AC-02` | `listPutawayRules`, `createPutawayRule`, `updatePutawayRule`, `deletePutawayRule` |
| `AC-03`, `AC-04` | `createLostAndFoundAdjustment` |
| `AC-05`, `AC-06` | `createManualStockMove` |
| `AC-07`, `AC-08` | `previewFefoFifoAllocation`, `allocateStockFefoFifo`, `releaseStockAllocation` |
| `AC-09` | `suggestAndCommitPutaway`, `releaseExpectedCommitment` (+ internal `Soft Freeze` IoC hook; `is_unplaced` via `listStockQuants`) |
| `AC-10` | `listStockQuants`, `listStockLedgerEntries` |
| `AC-11` | `401`/`403`/`404` responses across all operations |
| `AC-12` | Internal in-tx IoC ports (`BinOccupancyPort`, `CatalogUsagePort`, `InventoryFreezeRedirectPort`, `ReservationRelocationPort`) + `createManualStockMove` |
| `AC-13` | `postVirtualLocationTransfer` |
