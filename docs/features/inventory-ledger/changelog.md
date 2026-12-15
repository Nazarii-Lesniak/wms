# Changelog — inventory-ledger

## inventory-ledger — ACID three-counter inventory ledger, movement engine, and putaway rules

**What:** Adds the multi-tenant ACID inventory ledger (`stock_quants` with `on_hand`, `allocated`, and `expected` counters; immutable zero-sum `stock_ledger` entries), virtual transit/system locations (`external_supplier`, `shipped`, `lost_and_found`, `cart_user_<id>`), deterministic `FOR UPDATE` concurrency locking, 4-tier putaway suggestion & Soft Freeze atomic redirect, FEFO/FIFO allocation & preview, manual bin-to-bin moves, `lost_and_found` stock adjustments, and putaway rules management with bilingual (`uk`/`en`) UI (`SCR-01`–`SCR-08`).

**Why:** Establishes the single source of truth for warehouse stock balances and movements before inbound/outbound flows ([spec](spec.md) §1/§2), backed by:
- [ADR-0001](adr/0001-deliver-inventory-via-hybrid-ssr-and-server-actions.md) (hybrid SSR + Server Actions),
- [ADR-0002](adr/0002-model-stock-quants-and-directed-zero-sum-ledger-entries.md) (three-counter `stock_quants` + zero-sum `stock_ledger`),
- [ADR-0003](adr/0003-serialize-stock-quants-via-canonical-for-update-and-fifo-lineage.md) (canonical `FOR UPDATE` lock order + FIFO lineage),
- [ADR-0004](adr/0004-lock-sku-quants-canonically-before-domain-fefo-fifo-selection.md) (canonical SKU quant locking before FEFO/FIFO selection),
- [ADR-0005](adr/0005-unify-putaway-rules-with-base-uom-capacity-cascade.md) (4-tier putaway cascade),
- [ADR-0006](adr/0006-track-expected-commitments-and-redirect-atomically-on-soft-freeze.md) (`expected` commitments + Soft Freeze atomic redirect),
- [ADR-0007](adr/0007-enforce-cross-context-locks-via-transactional-ioc-ports.md) (cross-context transactional IoC locks),
- [ADR-0008](adr/0008-enforce-sliding-window-write-rate-limit-and-keyset-pagination.md) (sliding-window write rate limit + keyset pagination),
- [ADR-0009](adr/0009-expose-dual-tier-inventory-facade-and-cold-start-ioc-wiring.md) (dual-tier `InventoryFacade` + cold-start IoC wiring).

**How to use:**
- **UI routes:** `/warehouses/[warehouseId]/inventory` (`SCR-01` stock reconciliation + `SCR-03`/`SCR-04`/`SCR-08` dialogs), `/warehouses/[warehouseId]/inventory/ledger` (`SCR-02` movement ledger), and `/warehouses/[warehouseId]/inventory/putaway-rules` (`SCR-05`–`SCR-07`).
- **Module facade:** `InventoryFacade` (`src/modules/inventory/index.ts`) exposes `executeManualMove`, `executeAdjustment`, `allocateFefoFifo`, `releaseAllocation`, `suggestPutaway`, `redirectSoftFreeze`, `postVirtualTransfer`, `previewAllocation`, and read queries; see [openapi.yaml](contracts/openapi.yaml).

**Operational notes:**
- **Migration:** Adds `0021_create_stock_quants`, `0022_create_stock_ledger`, `0023_create_putaway_rules`, `0024_create_inventory_expected_commitments`, and `0025_create_inventory_write_rate_limit_events` under `migrations/` — apply before deploying app code.
- **Feature flag / config:** None.
- **Rollback:** Run `migrate down` for `0025` through `0021` (in reverse order) and revert the deploy.

**Acceptance criteria delivered:** `AC-01` through `AC-13` (ACID zero-sum ledger, canonical `FOR UPDATE` locking, FEFO/FIFO allocation & preview, 4-tier putaway & Soft Freeze redirect, `lost_and_found` adjustment, manual move, putaway rules lifecycle, cross-context lock safety, write rate limiting, keyset pagination, and bilingual `SCR-01`–`SCR-08` UI).
