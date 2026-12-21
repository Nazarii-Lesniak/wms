---
status: Complete
owner: "Backend Lead"
updated_at: "2026-12-21"
feature: "outbound-fulfillment"
feature_size: "L"
---

# API sync & drift report — outbound-fulfillment

> **Input status:** `data-model.md` found · `sad.md` (`target_surfaces: ["backend-service", "web-frontend"]`, §6 Critical flows 1–3, US-01..US-08 & Cross-cutting) found · `spec.md` (§4 US-01..US-08, §5 AC-01..AC-16) found · `src/shared/errors/index.ts` found.
> **Async / events:** None — synchronous ACID in-transaction monolith (`sad.md` §4 & §6, `ADR-0006`); `contracts/events.md` is not required.

## Section A — Field-origins table

| schema_path | origin | confidence |
|---|---|---|
| `OutboundOrder.id` / `warehouseId` | `data-model.md` → `outbound_orders.{id,warehouse_id}` (UUIDv7 PK, FK) | high |
| `OutboundOrder.orderNumber` | `data-model.md` → `outbound_orders.order_number` (`VARCHAR(40)`, `^[A-Z0-9_-]{1,40}$`) | high |
| `OutboundOrder.partnerId` | `data-model.md` → `outbound_orders.partner_id` (FK → `partners`) | high |
| `OutboundOrder.status` | `data-model.md` → `outbound_orders.status` (`CHECK` enum 8 values) | high |
| `OutboundOrder.isVip` / `isShortShipped` / `notes` | `data-model.md` → `outbound_orders.{is_vip,is_short_shipped,notes}` (`notes <= 1000`) | high |
| `OutboundOrder.hold*` | `data-model.md` → `outbound_orders.{hold_kind,hold_reason_code,hold_reason_explanation,hold_set_by_user_id,hold_set_at,hold_resolution_action,hold_resolution_reason_code,hold_resolution_explanation,hold_resolved_by_user_id,hold_resolved_at}` (`ADR-0006`) | high |
| `OutboundOrder.shortShipReason*` / `cancelReason*` | `data-model.md` → `outbound_orders.{short_ship_reason_code,short_ship_reason_explanation,cancel_reason_code,cancel_reason_explanation}` | high |
| `OutboundOrder.*ByUserId` / `*At` | `data-model.md` → `outbound_orders` lifecycle actor & timestamp columns | high |
| `OutboundOrderLine.*` | `data-model.md` → `outbound_order_lines` (all 8 columns; `requested_quantity > 0`) | high |
| `OutboundOrderAllocation.*` | `data-model.md` → `outbound_order_allocations` (all 12 columns; `stage`, `location_type`, `location_id`, `quantity > 0`) | high |
| `OutboundShippingParcel.*` | `data-model.md` → `outbound_shipping_parcels` (all 11 columns; `parcel_barcode` `^[A-Z0-9_-]{1,64}$`) | high |
| `OutboundShippingParcelItem.*` | `data-model.md` → `outbound_shipping_parcel_items` (all 8 columns; `quantity > 0`) | high |
| `OutboundDiscrepancy.*` | `data-model.md` → `outbound_discrepancies` (all 21 columns + `CHECK` enums) | high |
| `WarehouseTask.*` | `data-model.md` → `warehouse_tasks` extended columns (`task_type`, `status`, `is_vip`, `source_origin`, `outbound_order_id`, nullable `source_bin_id`/`sku_id`/`quantity`) | high |
| `OutboundOrderPage.{items,has_next,has_prev,next_cursor}` | derived (cursor pagination wrapper convention) | high |
| `WarehouseTaskPage.{items,has_next,has_prev,next_cursor}` | derived (cursor pagination wrapper convention) | high |
| `OutboundOrderCreate.lines` / `OutboundOrderUpdate.lines` | `data-model.md` → `outbound_order_lines` (`minItems: 1`, `spec.md` AC-01/AC-02) | high |
| `PickTransferInput.{allocationId,scannedBinBarcode,scannedItemBarcode,confirmedBatchId,quantity}` | `data-model.md` → `outbound_order_allocations.{id,batch_id,quantity}` + existing `bins.code` / `catalog_barcodes.barcode` (`spec.md` AC-04/AC-06) | high |
| `ShortPickInput.{allocationId,foundQuantity,shortShipReasonCode,shortShipReasonExplanation}` | `data-model.md` → `outbound_order_allocations.id`, `outbound_orders.short_ship_reason_*` + `spec.md` AC-05 (`foundQuantity >= 0`) | high |
| `ShortPickResult.{frozenBinId,blindRecountTaskId,reallocatedQuantity,uncoveredShortfallQuantity,requiresShortShipDecision,autoCancelled}` | derived from `sad.md` §6 Critical flow 1 & US-03 `Short-Pick` recovery outcome (`AC-05`) | high |
| `PackingDropoffInput.packingBinId` | `data-model.md` → `outbound_order_allocations.location_id` (active unfrozen `Packing` `Bin`) | high |
| `CheckerVerifyInput.verifiedItems` | `data-model.md` → `outbound_order_allocations.{outbound_order_line_id,sku_id,batch_id,quantity}` (`spec.md` AC-07) | high |
| `CheckerDiscrepancyCreate.items` | `data-model.md` → `outbound_discrepancies` input columns (`spec.md` AC-08) | high |
| `SupervisorHoldResolveInput.*` | `data-model.md` → `outbound_orders.hold_resolution_*`, `outbound_discrepancies.target_quarantine_bin_id` (`AC-03`, `AC-08`) | high |
| `OrderPackInput.{expeditionBinId,parcels}` | `data-model.md` → `outbound_shipping_parcels` + `outbound_shipping_parcel_items` (`maxItems: 50`, `AC-09`, `AC-10`) | high |
| `ParcelLabelMetadataResponse.*` | `data-model.md` → `outbound_orders.order_number`, `outbound_shipping_parcels.*` + existing `partners.name` (`migrations/0019`) & `bins.code` (`migrations/0010`) (`AC-09`, `ADR-0008`) | high |
| `OrderShipInput.scannedParcelBarcodes` | `data-model.md` → `outbound_shipping_parcels.parcel_barcode` (`uniqueItems: true`, `AC-11`, `AC-12`) | high |
| `OutboundTaskReclaimInput.{reasonCode,reasonExplanation,nonEmptyCartMode,cancelReasonCode,cancelReasonExplanation}` | `data-model.md` → `warehouse_tasks.last_reclaim_reason_*`, `outbound_orders.cancel_reason_*` + `ADR-0005` two-mode reclaim | high |
| `PutbackPickupInput.scannedSourceBinId` | `data-model.md` → `warehouse_tasks.source_bin_id` (`AC-13`) | high |
| `PutbackCompleteInput.{targetBinId,overrideReasonCode,overrideReasonExplanation}` | `data-model.md` → `warehouse_tasks.{target_bin_id,override_reason_code,override_reason_explanation}` (`AC-13`, `AC-13b`) | high |
| `PutbackCompleteResult.{completedTask,promotedNextCartTask}` | `data-model.md` → `warehouse_tasks` (`ADR-0004` `bound_pending` auto-promotion) | high |
| `CartPutbackReassignInput.{targetUserId,physicalHandoffConfirmed}` | `data-model.md` → `warehouse_tasks.assigned_to_user_id` + `spec.md` AC-03 physical handoff confirmation | high |
| `Error.{code,message,details}` | `src/shared/errors/index.ts` → `APP_ERROR_CODES` & `AppError` | high |

## Section B — Drift findings (4-point checklist)

| # | Check | Tier | Status | Notes |
|---|---|---|---|---|
| 1 | **Endpoint ↔ data-model** | core | ✓ | All 25 operations map directly to `data-model.md` entities (`outbound_orders`, `outbound_order_lines`, `outbound_order_allocations`, `outbound_shipping_parcels`, `outbound_shipping_parcel_items`, `outbound_discrepancies`, `warehouse_tasks`) or existing `partners`/`bins` metadata for parcel labels. |
| 2 | **Error code ↔ repo error definition** | core | ✓ | Every `Error.code` matches `APP_ERROR_CODES` in `src/shared/errors/index.ts` verbatim. Deviation from neutral `module.error_name` template default aligns with `docs/architecture-map.md` §Conventions and `docs/features/inbound-receiving/contracts/openapi.yaml`. |
| 3 | **Validation ↔ constraint** | core | ✓ | All `maxLength`, `pattern`, `minimum`, `maxItems`, `uniqueItems`, `format: uuid/date-time`, and `enum` constraints match `data-model.md` `CHECK` constraints and `spec.md` §5 ACs verbatim. OpenAPI 3.1 `type: [T, "null"]` / `oneOf` used everywhere (zero `nullable: true`). |
| 4 | **OpenAPI ↔ sequence** | supporting | ✓ | Every `sad.md` §6 Critical flow 1–3, `US-01`..`US-08`, and Cross-cutting `alt`/`else` branch (401, 403, 404 hide-existence, 400 validation, 409 stock/freeze/claim/hold/conflict, 429 rate-limit) maps to a response entry. |

## Back-feed coverage cross-check (`spec.md` §4/§5 ↔ `openapi.yaml`)

| Story / AC | Mapped operation(s) |
|---|---|
| `US-01` (`AC-01`, `AC-02`) | `listOutboundOrders`, `createOutboundOrder`, `getOutboundOrder`, `updateNewOutboundOrder`, `deleteNewOutboundOrder`, `allocateOutboundOrder`, `cancelOutboundOrder` |
| `US-02` (`AC-03`, `AC-08`) | `setOutboundOrderVip`, `resolveOutboundSupervisorHold`, `cancelOutboundOrder`, `reclaimOutboundTask`, `reassignCartPutbackTask` |
| `US-03` (`AC-04`, `AC-05`, `AC-06`) | `listOutboundWarehouseTasks`, `claimOutboundTask`, `recordPickTransfer`, `reportShortPick`, `confirmPickShortShip`, `dropoffOrderToPacking` |
| `US-04` (`AC-07`, `AC-08`) | `verifyPickedOrder`, `reportCheckerDiscrepancy` |
| `US-05` (`AC-09`, `AC-10`) | `packAndStageOrder`, `getOrderParcelLabelMetadata` (browser-local PDF dimension validation in `src/shared/labels/`, `ADR-0008`) |
| `US-06` (`AC-11`, `AC-12`) | `confirmOrderShipment`, `claimOutboundTask`, `cancelOutboundOrder` |
| `US-07` (`AC-13`, `AC-13b`) | `listOutboundWarehouseTasks`, `claimOutboundTask`, `pickupPutbackTask`, `completePutbackTask`, `abortPutbackTask` |
| `US-08` (`AC-14`) | `listOutboundOrders`, `getOutboundOrder`, `listOutboundWarehouseTasks` |
| `AC-15` | `401 Unauthorized`, `403 Forbidden`, `404 NotFound` (hide-existence), `429 RateLimited` across all operations |
| `AC-16` (`a`–`f`) | Live `Batch Hold`/expiry & `Soft Freeze` guards in `recordPickTransfer`/`verifyPickedOrder`/`packAndStageOrder`/`confirmOrderShipment`, plus in-process Composition Root IoC ports in `src/instrumentation.ts` (`a`, `b`, `d`, `e`, `f` per `ADR-0007`) |

**Core failures:** `0` · **Flags:** `0` · **Lint suggestion:** run `npx @stoplight/spectral-cli lint docs/features/outbound-fulfillment/contracts/openapi.yaml` (or wire `spectral` into CI if desired).
