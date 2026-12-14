---
status: Approved
owner: "Nazarii Lesniak"
updated_at: "2026-12-13"
feature_size: "M"
---

# API Sync Report — sku-catalog-partners

> Derived from [`data-model.md`](../data-model.md), [`sad.md`](../sad.md) (§4–§6, `target_surfaces: [backend-service, web-frontend]`, `ADR-0001`–`0006`), [`spec.md`](../spec.md) (§4–§5), and [`src/shared/errors/index.ts`](../../../../src/shared/errors/index.ts).
> **Async / events:** None — all 10 runtime flows in `sad.md` §6 are synchronous request→response (`contracts/events.md` is N/A; `StoragePort` thumbnail uploads and compensating deletes execute synchronously outside `withTransaction()` per `ADR-0004`).
> **Delivery note (`ADR-0001`):** UI reads and mutations execute via Next.js 16 `force-dynamic` Server Components and Zod-validated `"use server"` Server Actions; `contracts/openapi.yaml` locks the canonical typed input/output/error contract shared across Server Actions and future REST Route Handlers.

## Section A — Field-origins table

| Schema path | Origin | Confidence |
|---|---|---|
| `SkuCategory.{id,warehouse_id,name,is_active,created_at,updated_at}` | `data-model.md` → `sku_categories.*` (`name` trimmed 1–80, `is_active` bool) | high |
| `SkuCategorySummary.sku_count` | Computed `COUNT(*)` from `skus` grouped by `(warehouse_id, category_id)` (`AC-02`, `US-01`) | medium |
| `SkuCategoryWriteRequest.name` | `data-model.md` → `sku_categories.name` + `spec.md` `AC-01` / `AC-02` | high |
| `DeleteSkuCategoryResponse.deleted_category_id` | `data-model.md` → `sku_categories.id` (`AC-01`) | high |
| `Sku.{id,warehouse_id,category_id,sku_code,name,description,base_uom,barcode,weight_kg,length_cm,width_cm,height_cm,track_batches,requires_expiry,thumbnail_key,is_active,created_at,updated_at}` | `data-model.md` → `skus.*` (all `CHECK` patterns, numeric precisions, `BaseUom` 9-value enum, and 3.1 nullability copied verbatim) | high |
| `SkuSummary.{category_name,packaging_count,held_batch_count}` | Computed via `LEFT JOIN sku_categories.name`, `COUNT(sku_packaging)`, and `COUNT(batches) WHERE is_held = TRUE` (`AC-12`, `US-08`) | medium |
| `SkuCreateRequest.{category_id,sku_code,name,description,base_uom,barcode,weight_kg,length_cm,width_cm,height_cm,track_batches,requires_expiry}` | `data-model.md` → `skus.*` + `spec.md` `AC-03` / `AC-04` | high |
| `SkuCreateMultipart.thumbnail_file` | `sad.md` §6 (`Critical flow 1`) + `ADR-0004` (`JPEG`/`PNG`/`WebP`, `<= 2 MB`, stored as `skus.thumbnail_key`) | high |
| `SkuUpdateRequest.{category_id,name,description,base_uom,barcode,weight_kg,length_cm,width_cm,height_cm,track_batches,requires_expiry,remove_thumbnail}` | `data-model.md` → mutable/guarded `skus.*` columns (`sku_code` omitted per `AC-03`; `remove_thumbnail` triggers `ADR-0004` cleanup) | high |
| `SkuUpdateMultipart.thumbnail_file` | `sad.md` §6 (`US-02 / US-03`) + `ADR-0004` replacement thumbnail upload (`<= 2 MB`) | high |
| `DeleteSkuResponse.deleted_sku_id` | `data-model.md` → `skus.id` (`AC-03`) | high |
| `ActiveSkuQuotaSummary.{active_sku_count,active_sku_cap,remaining_active_skus,is_sandbox}` | Computed from `skus` (`is_active = TRUE`) + `warehouses.is_sandbox` (`200` Custom / `500` Sandbox; `AC-05`, `ADR-0005`) | high |
| `CatalogCapabilities.{can_manage_catalog,can_manage_batch_holds}` | Derived from verified `warehouse_memberships.active_role` (`WMS Operator / Dispatcher` vs `Warehouse Manager / Supervisor`; `AC-12`, `AC-13`) | medium |
| `SkuPackaging.{id,warehouse_id,sku_id,tier_name,base_uom_multiplier,barcode,weight_kg,length_cm,width_cm,height_cm,is_active,created_at,updated_at}` | `data-model.md` → `sku_packaging.*` (`tier_name` 1–80, `base_uom_multiplier >= 2`, `barcode` synced with `catalog_barcodes`) | high |
| `SkuPackagingCreateRequest.{tier_name,base_uom_multiplier,barcode,weight_kg,length_cm,width_cm,height_cm}` | `data-model.md` → `sku_packaging.*` + `spec.md` `AC-07` / `AC-08` | high |
| `SkuPackagingUpdateRequest.{tier_name,base_uom_multiplier,barcode,weight_kg,length_cm,width_cm,height_cm}` | `data-model.md` → `sku_packaging.*` (`base_uom_multiplier` locked post-use per `AC-08`) | high |
| `DeleteSkuPackagingResponse.deleted_packaging_id` | `data-model.md` → `sku_packaging.id` (`AC-07`) | high |
| `Batch.{id,warehouse_id,sku_id,batch_number,manufactured_date,expiry_date,is_held,current_hold_reason_code,created_at,updated_at}` | `data-model.md` → `batches.*` (`^[A-Z0-9._/-]{1,64}$`, calendar `date`, materialized hold columns per `ADR-0006`) | high |
| `BatchCreateRequest.{batch_number,manufactured_date,expiry_date}` | `data-model.md` → `batches.{batch_number,manufactured_date,expiry_date}` + `spec.md` `AC-09` / `AC-09b` | high |
| `BatchDatesUpdateRequest.{manufactured_date,expiry_date}` | `data-model.md` → mutable pre-use `batches.{manufactured_date,expiry_date}` (`batch_number` immutable per `AC-09b`) | high |
| `DeleteBatchResponse.deleted_batch_id` | `data-model.md` → `batches.id` (`AC-09`) | high |
| `BatchHoldEvent.{id,warehouse_id,batch_id,actor_user_id,action,reason_code,note,created_at}` | `data-model.md` → `batch_hold_events.*` (`note` `<= 500`, action-scoped `reason_code` enums) | high |
| `BatchHoldEvent.actor_display_name` | `data-model.md` → `users.display_name` live-joined via `actor_user_id` (`nullable` on `ON DELETE SET NULL`; `AC-10`, `spec.md` §6.1) | high |
| `BatchHoldRequest.{reason_code,note}` | `data-model.md` → `batch_hold_events.{reason_code,note}` narrowed to 5 hold codes (`AC-10`, `AC-10b`) | high |
| `BatchReleaseRequest.{reason_code,note}` | `data-model.md` → `batch_hold_events.{reason_code,note}` narrowed to 4 release codes (`AC-10`, `AC-10b`) | high |
| `BatchHoldMutationResponse.{affected_active_allocations_count,open_picking_tasks_count}` | Derived from `CatalogUsagePort` snapshot on Batch Hold (`AC-10`, `ADR-0003`, `sad.md` §6 Critical flow 2) | medium |
| `Partner.{id,warehouse_id,partner_code,name,role_type,contact_name,work_email,business_phone,is_active,created_at,updated_at}` | `data-model.md` → `partners.*` (`partner_code` `^[A-Z0-9_-]{1,40}$`, `role_type` 3-value enum, optional contact fields) | high |
| `PartnerCreateRequest.{partner_code,name,role_type,contact_name,work_email,business_phone}` | `data-model.md` → `partners.*` + `spec.md` `AC-11` / `AC-11c` | high |
| `PartnerUpdateRequest.{partner_code,name,role_type,contact_name,work_email,business_phone}` | `data-model.md` → `partners.*` + `AC-11b` role-narrowing check | high |
| `DeletePartnerResponse.deleted_partner_id` | `data-model.md` → `partners.id` (`AC-11`) | high |
| `*Page.{items,has_next,has_prev,next_cursor}` | Derived (cursor pagination wrapper convention) | high |
| `Error.details.retry_after_seconds` (429 on `createSku` / `updateSku`) | Computed from oldest in-window `upload_rate_limit_events.created_at` (`AC-06b`, `ADR-0004`) | high |

## Section B — Drift findings (4-point checklist)

1. **Endpoint ↔ data-model** *(core)* — **✓ PASS.** All 29 operations read or write ≥ 1 entity in `data-model.md`, and all 8 feature tables (`sku_categories`, `skus`, `sku_packaging`, `catalog_barcodes`, `batches`, `batch_hold_events`, `partners`, `upload_rate_limit_events`) plus reference tables (`warehouses`, `users`) are covered with zero unmapped tables or columns.
2. **Error code ↔ repo error definition** *(core)* — **✓ PASS.**
   - Repo error registry: [`src/shared/errors/index.ts`](../../../../src/shared/errors/index.ts) (`APP_ERROR_CODES` in `UPPER_SNAKE_CASE`, envelope `{code, message, details?}` — canonical convention from Step 2 and `sad.md` §8; neutral `catalog.<error_name>` snake_case sub-reasons live in `details.reason`).
   - All 8 error codes used by the contract (`VALIDATION_ERROR`, `UNAUTHORIZED`, `FORBIDDEN`, `NOT_FOUND`, `CONFLICT`, `QUOTA_EXCEEDED`, `RATE_LIMITED`, `INTERNAL_ERROR`) already exist verbatim in `APP_ERROR_CODES` — zero missing codes.
3. **Validation ↔ constraint** *(core)* — **✓ PASS.** Every `minLength`, `maxLength`, `pattern`, `minimum`, `exclusiveMinimum`, `maximum`, `multipleOf`, `enum`, and OpenAPI 3.1 nullable type (`type: [..., "null"]`) aligns verbatim with `data-model.md` `CHECK` constraints, `ADR-0002`, `ADR-0004`–`0006`, and `spec.md` §5.
4. **OpenAPI ↔ sequence** *(supporting)* — **✓ PASS.** All 10 runtime flows in `sad.md` §6 (`Critical flow 1`, `Critical flow 2`, `US-01`–`US-08`, and `Cross-cutting: Tenant Membership & Role Re-verification Guard`), including every `alt`/`else`/`opt` validation, authorization, quota, rate-limit, compensating-cleanup, post-use immutability, cross-module usage, and hide-existence branch, map to explicit operations and status-coded responses; 0 orphan sequences, 0 sequence gaps.

### Back-feed coverage cross-check (§4 User Stories & §5 ACs)

| User Story | ACs | Operations covering |
|---|---|---|
| `US-01` | `AC-01`, `AC-02` | `listSkuCategories`, `createSkuCategory`, `updateSkuCategory`, `deactivateSkuCategory`, `reactivateSkuCategory`, `deleteSkuCategory` |
| `US-02` | `AC-03`, `AC-04`, `AC-05`, `AC-11b` | `createSku`, `updateSku`, `deactivateSku`, `reactivateSku`, `deleteSku` |
| `US-03` | `AC-06`, `AC-06b` | `createSku`, `updateSku`, `deleteSku`, `listSkus`, `getSkuDetail` |
| `US-04` | `AC-07`, `AC-08`, `AC-11b` | `createSkuPackaging`, `updateSkuPackaging`, `deactivateSkuPackaging`, `reactivateSkuPackaging`, `deleteSkuPackaging` |
| `US-05` | `AC-09`, `AC-09b` | `createBatch`, `updateBatchDates`, `deleteBatch` |
| `US-06` | `AC-10`, `AC-10b` | `placeBatchHold`, `releaseBatchHold` |
| `US-07` | `AC-11`, `AC-11b`, `AC-11c` | `listPartners`, `createPartner`, `updatePartner`, `deactivatePartner`, `reactivatePartner`, `deletePartner` |
| `US-08` | `AC-12` | `listSkuCategories`, `listSkus`, `getSkuDetail`, `listPartners` |
| `US-01`–`US-08` | `AC-13` | `401 UnauthorizedError`, `403 OperatorForbiddenError` / `SupervisorForbiddenError`, `404 HideExistenceNotFoundError` across all 29 operations |
