---
status: synced
updated_at: "2027-01-01"
feature_size: "L"
---

# API Sync Report — global-ux-shell-dashboards-labels

> **Fast-lane data-model note:** `data-model.md` is absent by design (legal no-schema-change skip on `standard` route; zero SQL migrations in Step 14). All field types and constraints below were derived from the existing live PostgreSQL schema (`src/shared/db/schema/*`), `sad.md §5–§6`, and `spec.md §4–§5`. No async flows exist (`contracts/events.md` is N/A).

## 1. Field-origins table

| Operation / Schema Field | Origin | Confidence |
|---|---|---|
| `ShiftActivitySummary.activeFloorWorkerCount` | existing schema — `warehouse_tasks.assigned_user_id` (`src/shared/db/schema/tasks.ts`) | verified |
| `ShiftActivitySummary.activeCartCount` | existing schema — `stock_quants` virtual `cart_user_*` (`src/shared/db/schema/inventory.ts`) | verified |
| `ShiftActivitySummary.activeTaskCount` | existing schema — `warehouse_tasks.status = 'in_progress'` (`src/shared/db/schema/tasks.ts`) | verified |
| `FloorOrderQueueItem.orderId`, `orderNumber`, `isVip`, `status`, `createdAt` | existing schema — `outbound_orders` (`src/shared/db/schema/outbound.ts:20-75`) | verified |
| `FloorOrderQueueItem.partnerName` | existing schema — `partners.name` (`varchar(120)`, `src/shared/db/schema/catalog.ts:309`) | verified |
| `FloorOrderQueueItem.lineCount` / `parcelCount` | existing schema — `outbound_order_lines` / `outbound_shipping_parcels` (`src/shared/db/schema/outbound.ts`) | verified |
| `roleQueue.completedTodayCount` | existing schema — `outbound_orders.{checked_at,packed_at,shipped_at}` (`src/shared/db/schema/outbound.ts:55-68`) | verified |
| `AuditorAssignedBinItem.taskId`, `binId`, `binBarcode`, `pickSequence`, `status` | existing schema — `warehouse_tasks` + `bins.{canonical_address,pick_sequence}` (`src/shared/db/schema/topology.ts`) | verified |
| `OverviewScanRequest.code` | existing schema — `outbound_orders.order_number` (`varchar(40)`), `outbound_shipping_parcels.parcel_barcode` (`varchar(64)`) | verified |
| `ActiveWorkItem.kind`, `owningRole`, `taskId`, `shortId`, `orderNumber`, `binAddress`, `quantity`, `itemCount`, `resumePath` | existing schema — `warehouse_tasks` + `bins.canonical_address` + `outbound_orders.order_number` + `stock_quants` (`ADR-0001`) | verified |
| `UpdateWarehouseMetadataRequest.name`, `address` | existing schema — `warehouses.{name,address}` (`src/shared/db/schema/warehouses.ts`) | verified |
| `CreateWarehouseRequest.name`, `address` | existing schema — `warehouses.{name,address}` (`src/shared/db/schema/warehouses.ts`) | verified |

## 2. Bidirectional drift checklist

| # | Check | Status | Notes |
|---|---|---|---|
| 1 | **Endpoint ↔ existing schema model** | ✓ PASS | Every request/response field traces to an existing Drizzle/SQL column; zero invented columns; `nullable: true` not used (OpenAPI 3.1 `type: [T, "null"]`). |
| 2 | **Error codes ↔ repository `APP_ERROR_CODES`** | ✓ PASS | All error responses use `{ code, message, details.reason }` with canonical `APP_ERROR_CODES` (`VALIDATION_ERROR`, `UNAUTHORIZED`, `FORBIDDEN`, `NOT_FOUND`, `QUOTA_EXCEEDED`) and snake_case `module.error_name` reasons. |
| 3 | **OpenAPI responses ↔ `sad.md §6` sequences** | ✓ PASS | Every `alt`/`else` branch in Critical flows 1–2 and Flows 5–6 (`401`, `403`, `404`, `400`, `QUOTA_EXCEEDED`, blind-redacted `auditor`) maps to an explicit OpenAPI response/example. |
| 4 | **Back-feed coverage (`spec.md §4/§5` ↔ operations)** | ✓ PASS | Backend-facing ACs (`AC-05`, `AC-06`, `AC-07`, `AC-08`, `AC-09`, `AC-10`) map directly to operations in `openapi.yaml`; client-only UI ergonomics (`AC-01`–`AC-04`, `AC-11`–`AC-12`) consume existing metadata/action endpoints without new HTTP contracts. |

**Verdict:** `4/4 PASS` — 0 drift findings, 0 upstream gaps.
