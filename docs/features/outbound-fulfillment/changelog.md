# Changelog — `outbound-fulfillment`

## `outbound-fulfillment` — Outbound orders, FEFO snake-picking, checker verification, parcel packing, loading write-off & post-pick Putback

**What:** Adds end-to-end outbound warehouse fulfillment (`SCR-01`..`SCR-10`) across bilingual (`uk` default, `en`) desktop and mobile surfaces:
- **Outbound order lifecycle & allocation (`SCR-01`, `SCR-02`):** Create, edit, and delete `New` orders for active customer `Partner` records (`customer` or `both`), run all-or-nothing 100% `FEFO / FIFO Allocation` (`New -> Allocated`), toggle VIP priority (`New` / `Allocated`), and execute pre-pick cancellations releasing shelf allocations without spawning `Putback Task` records.
- **Snake-route picking & Short-Pick recovery (`SCR-03`, `SCR-04`):** Unified `FOR UPDATE SKIP LOCKED` shared queue (VIP-first, oldest-first) with single-active-task enforcement, `Pick Sequence` snake-route stops, 3-way barcode scanning (`USB` keyboard-wedge, mobile camera, 1-tap `Simulate Scan`), per-order bound transit reservations in `cart_user_<id>`, and atomic `Short-Pick` recovery (`Soft Freeze`, shortfall release, deduplicated blind recount trigger for Step 8, alternate-`Bin` auto-reallocation, and `Short-Shipped` continuation or zero-pick auto-cancel).
- **Checker verification & discrepancy holds (`SCR-05`):** Item-by-item scan verification at `Packing` with live `Batch Hold` and warehouse-local expiry re-checks, discrepancy flagging with mandatory `Reason Code`, and supervisor hold resolution (`Short-Shipped` with `Quarantine` routing for damaged units and `lost_and_found` write-off for physical shortages, or `Cancelled` + `Putback Task`).
- **Packing, Shipping Parcel labels & loading write-off (`SCR-06`, `SCR-07`, `SCR-08`):** Flat multi-parcel packaging (`1/N..N/N`), client-side vector Code128/QR label preview and PDF generation reusing Step 6's `LabelPrintDialog` (`58x40 mm`, `100x50 mm`, custom `30..210 x 20..297 mm`, A4 sheets), `Expedition` staging, and single-winner scan-every-parcel `Loader / Shipper` confirmation writing off bound transit stock to Virtual Location `shipped`.
- **Supervisor reclaim, post-pick cancellation & Putback Tasks (`SCR-09`, `SCR-10`):** Two-mode stalled `In Picking` reclaim (empty-cart requeue vs. non-empty-cart **Cart Recovery** or **Post-Pick Cancel**), supervisor post-pick cancellation (`In Picking`..`Packed`), cart-origin worker-bound and staging-origin claimable `Putback Task` execution with `Soft Freeze` redirection, `Needs Target Bin` recovery, manual override `Reason Code`, and supervisor handoff reassignment between virtual carts.

**Why:** Delivers Step 7 of the WMS roadmap ([spec](spec.md) §1/§2) to complete the core physical warehouse loop with zero-sum `Stock Ledger` reconciliation and strict 6-role operational isolation on the `$0` Vercel + Neon stack. Key architectural decisions:
- [ADR-0001](adr/0001-deploy-fullstack-dual-surface-monolith.md) — fullstack dual-surface monolith
- [ADR-0002](adr/0002-use-hybrid-rsc-client-scan-buffers-and-idle-gated-polling.md) — hybrid RSC, client scan buffers & idle-gated polling
- [ADR-0003](adr/0003-track-per-order-bound-transit-in-outbound-with-aggregate-bin-allocations.md) — per-order bound transit reservations in `outbound` with aggregate bin allocations in `inventory`
- [ADR-0004](adr/0004-extend-unified-warehouse-tasks-for-pick-putback-and-blind-recount.md) — unified `warehouse_tasks` extension for pick, `Putback`, and blind recount
- [ADR-0005](adr/0005-support-two-mode-supervisor-reclaim-for-stalled-in-picking-tasks.md) — two-mode supervisor reclaim for stalled `In Picking` tasks
- [ADR-0006](adr/0006-orchestrate-outbound-writes-synchronously-in-acid-transactions-with-single-winner-shipped-and-non-destructive-supervisor-holds.md) — synchronous ACID outbound transactions, single-winner `Shipped`, and non-destructive supervisor holds
- [ADR-0007](adr/0007-wire-outbound-ac-16-cross-context-guards-through-composition-root.md) — composition-root IoC wiring for `AC-16` cross-context guards
- [ADR-0008](adr/0008-model-shipping-parcels-as-flat-order-children-and-reuse-shared-labels.md) — flat `Shipping Parcel` children reusing shared client-side label printing

**How to use:**
- UI routes: `/{locale}/w/{warehouseId}/outbound`, `/outbound/{orderId}`, `/outbound/{orderId}/pick`, `/outbound/{orderId}/check`, `/outbound/{orderId}/pack`, `/outbound/{orderId}/load`, `/tasks`, `/tasks/{taskId}` (Putback).
- REST read/write endpoints (see [openapi.yaml](contracts/openapi.yaml)):
  - `GET/POST /api/w/{warehouseId}/outbound/orders` (cursor pagination + status/partner/SKU/VIP/short-shipped/discrepancy/assignee filters)
  - `GET/PATCH/DELETE /api/w/{warehouseId}/outbound/orders/{orderId}`
  - `GET /api/w/{warehouseId}/outbound/orders/{orderId}/parcels/labels` (label metadata for `Packer` / `Loader / Shipper`)
  - Outbound workflow mutations via Next.js Server Actions (`allocate`, `vip`, `cancel`, `pick`, `shortPick`, `dropOff`, `check`, `reportDiscrepancy`, `resolveHold`, `pack`, `ship`, `reclaim`, `putback`).

**Operational notes:**
- **Migrations:** Promotes paired transactional raw SQL migrations `0034`–`0042` into `migrations/`:
  - `0034_alter_auth_rate_limits_add_outbound_scope`
  - `0035_alter_stock_ledger_entries_add_outbound_reasons`
  - `0036_create_outbound_orders`
  - `0037_create_outbound_order_lines`
  - `0038_create_outbound_order_allocations`
  - `0039_create_outbound_shipping_parcels`
  - `0040_create_outbound_shipping_parcel_items`
  - `0041_create_outbound_discrepancies`
  - `0042_alter_warehouse_tasks_for_outbound`
  Run `pnpm db:migrate` on deploy.
- **Feature flag / config:** None.
- **Rollback:** Run `pnpm db:rollback` to revert `0042` down to `0034` in reverse order and revert the deploy.

**Acceptance criteria delivered:** `AC-01`..`AC-16` (including `AC-13b` and `AC-16a`–`AC-16f`). Final clean-context review verdict: `PASS` ([review-2026-12-22-r6.md](_review/review-2026-12-22-r6.md)).

## 2026-12-30 — Turbopack outbound task lifecycle provider, localized outbound errors & picking terminal UX

**What:**
- Persisted `tasks:outboundTaskLifecycleProvider` in the shared `globalThis` provider registry so claiming a `pick` task in production Turbopack builds reliably transitions the `Outbound Order` to `In Picking`.
- Localized all outbound Server Action and HTTP `fetch` error responses via `mapOutboundActionError` across all 6 outbound client components (eliminating raw English status strings and internal SKU UUID leaks), adding a non-storage putaway hint when eligible, unexpired, unheld `good` stock sits outside `Storage`.
- Fixed `picking-terminal.tsx` scan button labels (`scanBinAction` / `scanSkuAction`), added an explicit `·` text separator between bin address and SKU code on stop rows, and deduplicated both bin and SKU/batch scan options.

**Why:** Fixes production picking failures caused by missing `outboundTaskLifecycleProvider` in Turbopack SSR chunks and removes untranslated backend error leaks ([spec](spec.md) `AC-02`, `AC-04`, `AC-06`, `AC-14`; [ADR-0007](adr/0007-wire-outbound-ac-16-cross-context-guards-through-composition-root.md); fix record [_fixes/2026-12-30-outbound-error-localization-and-picking-ux.md](_fixes/2026-12-30-outbound-error-localization-and-picking-ux.md)).

**Operational notes:**
- **Migrations:** None.
- **Feature flag / config:** None.
- **Rollback:** Revert the deploy commit; no schema rollback required.

**Review verdict:** `PASS` ([review-2026-12-30.md](_review/review-2026-12-30.md)).
