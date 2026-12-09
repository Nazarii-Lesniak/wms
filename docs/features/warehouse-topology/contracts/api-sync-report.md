---
status: Approved
owner: "Nazarii Lesniak"
updated_at: "2026-12-09"
feature_size: "M"
---

# API Sync Report — warehouse-topology

> Derived from [`data-model.md`](../data-model.md), [`sad.md`](../sad.md) (§4–§6, `target_surfaces: [backend-service, web-frontend]`, `ADR-0001`–`0006`), [`spec.md`](../spec.md) (§4–§5), and [`src/shared/errors/index.ts`](../../../../src/shared/errors/index.ts).
> **Async / events:** None — all 9 runtime flows in `sad.md` §6 are synchronous request→response (`contracts/events.md` is N/A).
> **Delivery note (`ADR-0001`):** UI reads and mutations execute via Next.js 16 `force-dynamic` Server Components and Zod-validated `"use server"` Server Actions; `contracts/openapi.yaml` locks the canonical typed input/output/error contract shared across Server Actions and future REST Route Handlers.

## Section A — Field-origins table

| Schema path | Origin | Confidence |
|---|---|---|
| `Zone.{id,warehouse_id,code,display_name,zone_type,created_at,updated_at}` | `data-model.md` → `zones.*` (`code` `^[A-Z0-9]{2,8}$`, `display_name` 1–80, `zone_type` 5-value enum) | high |
| `ZoneSummary.{total_bin_count,active_bin_count}` | Computed from `bins` grouped by `(warehouse_id, zone_id)` (`AC-02`, `US-06`) | medium |
| `ZoneCreateRequest.{code,display_name,zone_type}` | `data-model.md` → `zones.{code,display_name,zone_type}` + `spec.md` `AC-01` / `AC-01b` | high |
| `ZoneUpdateRequest.{code,display_name,zone_type}` | `data-model.md` → `zones.{code,display_name,zone_type}` + `spec.md` `AC-01` / `AC-02` | high |
| `DeleteZoneResponse.deleted_zone_id` | `data-model.md` → `zones.id` (`AC-01`) | high |
| `Bin.{id,warehouse_id,zone_id,aisle,rack,tier,slot,canonical_address,tier_level,storage_mode,pick_sequence,max_weight_kg,max_length_cm,max_width_cm,max_height_cm,is_active,is_frozen,created_at,updated_at}` | `data-model.md` → `bins.*` (all `CHECK` constraints, numeric precisions, and 3.1 nullability copied verbatim) | high |
| `BinSummary.{zone_code,zone_display_name,zone_type}` | `data-model.md` → `zones.{code,display_name,zone_type}` joined on `(warehouse_id, zone_id)` (`AC-13`) | high |
| `BinSummary.current_freeze_reason_code` | `data-model.md` → latest `bin_freeze_events.reason_code` where `action = 'freeze'` when `bins.is_frozen = TRUE` (`AC-13`) | high |
| `BinCreateRequest.{zone_id,aisle,rack,tier,slot,storage_mode,pick_sequence,max_weight_kg,max_length_cm,max_width_cm,max_height_cm}` | `data-model.md` → `bins.*` + `spec.md` `AC-03` / `AC-04` | high |
| `BinUpdateRequest.{storage_mode,pick_sequence,max_weight_kg,max_length_cm,max_width_cm,max_height_cm}` | `data-model.md` → mutable `bins.*` columns (`canonical_address` and `tier_level` excluded as immutable; `AC-03`, `AC-08`) | high |
| `BulkGenerateBinsRequest.{zone_id,aisle_from,aisle_to,rack_from,rack_to,tier_from,tier_to,slot_type,slot_from,slot_to,storage_mode,max_*}` | `spec.md` `AC-05` / `AC-06` + `data-model.md` → `bins.{zone_id,aisle,rack,tier,slot,storage_mode,max_*}` | high |
| `BulkGenerateBinsResponse.{created_count,first_canonical_address,last_canonical_address,first_pick_sequence,last_pick_sequence}` | Computed summary of batch-inserted `bins.{canonical_address,pick_sequence}` (`AC-05`, `sad.md` §6 Critical flow 1) | medium |
| `BinFreezeEvent.{id,warehouse_id,bin_id,actor_user_id,action,reason_code,note,created_at}` | `data-model.md` → `bin_freeze_events.*` (`note` ≤500, action-scoped `reason_code` enums) | high |
| `BinFreezeEvent.actor_display_name` | `data-model.md` → `users.display_name` live-joined via `actor_user_id` (`nullable` on `ON DELETE SET NULL`; `AC-13`, `ADR-0002`) | high |
| `ManualSoftFreezeRequest.{reason_code,note}` | `data-model.md` → `bin_freeze_events.{reason_code,note}` narrowed to 5 manual freeze codes (`ADR-0006`, `AC-10`, `AC-11`) | high |
| `UnblockBinRequest.{reason_code,note}` | `data-model.md` → `bin_freeze_events.{reason_code,note}` narrowed to 4 unblock codes (`AC-10`, `AC-11`) | high |
| `*.{zone_type_readiness_warning,remaining_active_unfrozen_in_zone_type}` | Computed from `bins` (`is_active = TRUE AND is_frozen = FALSE`) joined with `zones.zone_type` (`AC-07`, `AC-10`) | medium |
| `ActiveBinQuotaSummary.{active_bin_count,active_bin_cap,remaining_active_bins,is_sandbox}` | Computed from `bins` (`is_active = TRUE`) + `warehouses.is_sandbox` (`100` Custom / `200` Sandbox; `AC-08`, `AC-09`) | high |
| `TopologyCapabilities.{can_configure_topology,can_manage_soft_freeze}` | Derived from verified `warehouse_memberships.active_role` (`system_administrator` vs `warehouse_manager`; `AC-12`, `AC-13`) | medium |
| `DeleteBinResponse.deleted_bin_id` | `data-model.md` → `bins.id` (`AC-07`) | high |
| `*Page.{items,has_next,has_prev,next_cursor}` | Derived (cursor pagination wrapper convention) | high |
| `Error.details.retry_after_seconds` (429 on `bulkGenerateBins`) | Computed from oldest in-window `topology_bulk_rate_limit_events.attempted_at` (`AC-06b`, `ADR-0005`) | high |

## Section B — Drift findings (4-point checklist)

1. **Endpoint ↔ data-model** *(core)* — **✓ PASS.** All 13 operations read or write ≥1 entity in `data-model.md`, and all 4 topology entities (`zones`, `bins`, `bin_freeze_events`, `topology_bulk_rate_limit_events`) plus reference tables (`warehouses`, `users`) are covered with zero unmapped tables or columns.
2. **Error code ↔ repo error definition** *(core)* — **✓ PASS.**
   - Repo error registry: [`src/shared/errors/index.ts`](../../../../src/shared/errors/index.ts) (`APP_ERROR_CODES` in `UPPER_SNAKE_CASE`, envelope `{code, message, details?}` — intentional repo-wide convention established in Step 2 `auth-warehouses-shell` and `sad.md` §8; neutral `topology.<error_name>` snake_case sub-reasons live in `details.reason`).
   - All 9 error codes used by the contract (`VALIDATION_ERROR`, `UNAUTHORIZED`, `FORBIDDEN`, `NOT_FOUND`, `CONFLICT`, `QUOTA_EXCEEDED`, `LOCATION_FROZEN`, `RATE_LIMITED`, `INTERNAL_ERROR`) already exist verbatim in `APP_ERROR_CODES` — zero missing codes.
3. **Validation ↔ constraint** *(core)* — **✓ PASS.** Every `minLength`, `maxLength`, `pattern`, `minimum`, `maximum`, `exclusiveMinimum`, `multipleOf`, `enum`, and OpenAPI 3.1 nullable type (`type: [..., "null"]`) aligns verbatim with `data-model.md` `CHECK` constraints, `ADR-0006` (`ManualFreezeReasonCode` excludes `short_pick_discrepancy`), and `spec.md` §5.
4. **OpenAPI ↔ sequence** *(supporting)* — **✓ PASS.** All 9 runtime flows in `sad.md` §6 (including every `alt`/`else` error, authorization, quota, rate-limit, Soft Freeze, occupancy, history, and hide-existence branch) map to explicit operations and status-coded responses; 0 orphan sequences, 0 sequence gaps.

### Back-feed coverage cross-check (§4 User Stories & §5 ACs)

| User Story | ACs | Operations covering |
|---|---|---|
| `US-01` | `AC-01`, `AC-01b`, `AC-02` | `createZone`, `updateZone`, `deleteZone` |
| `US-02` | `AC-03`, `AC-04`, `AC-08`, `AC-09` | `createBin`, `updateBin` |
| `US-03` | `AC-05`, `AC-06`, `AC-06b`, `AC-09` | `bulkGenerateBins` |
| `US-04` | `AC-07`, `AC-08`, `AC-09` | `deactivateBin`, `reactivateBin`, `deleteBin` |
| `US-05` | `AC-10`, `AC-11`, `AC-12` | `softFreezeBin`, `unblockBin` |
| `US-06` | `AC-13`, `AC-14` | `listZones`, `listBins`, `getBinDetail` |
