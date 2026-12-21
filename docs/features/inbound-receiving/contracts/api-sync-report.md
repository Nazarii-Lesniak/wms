---
status: Complete
owner: "Backend Lead"
updated_at: "2026-12-15"
feature: "inbound-receiving"
feature_size: "M"
---

# API sync & drift report — inbound-receiving

> **Input status:** `data-model.md` found · `sad.md` (`target_surfaces: ["backend-service", "web-frontend"]`, §6 Flows 1–7 + Cross-cutting) found · `spec.md` (§4 US-01..US-07, §5 AC-01..AC-14) found · `src/shared/errors/index.ts` found.
> **Async / events:** None — synchronous in-transaction monolith (`sad.md` §4 & §11, `ADR-0003`); `contracts/events.md` is not required.

## Section A — Field-origins table

| schema_path | origin | confidence |
|---|---|---|
| `Asn.id` | `data-model.md` → `asns.id` (UUIDv7 PK) | high |
| `Asn.warehouseId` | `data-model.md` → `asns.warehouse_id` (FK) | high |
| `Asn.asnNumber` | `data-model.md` → `asns.asn_number` (`VARCHAR(40)`, `^[A-Z0-9_-]{1,40}$`) | high |
| `Asn.partnerId` | `data-model.md` → `asns.partner_id` (FK → `partners`) | high |
| `Asn.status` | `data-model.md` → `asns.status` (`CHECK` enum 7 values) | high |
| `Asn.expectedArrivalDate` | `data-model.md` → `asns.expected_arrival_date` (`DATE`, nullable) | high |
| `Asn.notes` | `data-model.md` → `asns.notes` (`TEXT`, `<= 1000`, nullable) | high |
| `Asn.discrepancyReasonCode` | `data-model.md` → `asns.discrepancy_reason_code` (`CHECK` enum, nullable) | high |
| `Asn.discrepancyReasonExplanation` | `data-model.md` → `asns.discrepancy_reason_explanation` (`TEXT`, nullable) | high |
| `Asn.closureReasonCode` | `data-model.md` → `asns.closure_reason_code` (`CHECK` enum, nullable) | high |
| `Asn.closureReasonExplanation` | `data-model.md` → `asns.closure_reason_explanation` (`TEXT`, nullable) | high |
| `Asn.*ByUserId` / `*At` | `data-model.md` → `asns` audit/lifecycle actor & timestamp columns | high |
| `AsnLine.id` / `warehouseId` / `asnId` | `data-model.md` → `asn_lines` PK & FKs | high |
| `AsnLine.skuId` / `skuPackagingId` | `data-model.md` → `asn_lines.sku_id`, `sku_packaging_id` (FKs) | high |
| `AsnLine.expectedQuantity` | `data-model.md` → `asn_lines.expected_quantity` (`INTEGER > 0`) | high |
| `AsnCreate.lines` / `AsnUpdate.lines` | `data-model.md` → `asn_lines` (`minItems: 1`, `spec.md` AC-01/AC-02) | high |
| `AsnPage.{items,has_next,has_prev,next_cursor}` | derived (cursor pagination wrapper convention) | high |
| `confirmReceiptBatch.Idempotency-Key` | `data-model.md` → `inbound_receipt_batches.idempotency_key` (`ADR-0005`, `sad.md` §6 Flow 2) | high |
| `ReceiptBatchCreate.asnLineId` / `skuPackagingId` / `targetBinId` / `quantity` / `qualityStatus` / `reasonCode` / `reasonExplanation` | `data-model.md` → `inbound_receipt_batches` columns & `CHECK` constraints | high |
| `ReceiptBatchCreate.batchCode` / `expiryDate` | existing schema — `migrations/0017_create_batches.up.sql` (`batch_code`, `expiry_date`, ensured via `catalog.ensureOrCreateBatchInTx`, `ADR-0003`) | high |
| `InboundReceiptBatch.*` | `data-model.md` → `inbound_receipt_batches` (all 16 columns) | high |
| `ReceiptBatchResult.spawnedTask` | `data-model.md` → `warehouse_tasks.{id,status,needs_target_bin,target_bin_id}` (`sad.md` §6 Flow 2) | high |
| `ReceiptBatchResult.idempotentReplay` | derived from `sad.md` §6 Flow 2 duplicate `idempotency_key` branch (`AC-05`) | high |
| `LabelMetadataItem.*` | existing schema — `migrations/0014_create_skus.up.sql`, `0017_create_batches.up.sql`, `0010_create_bins.up.sql` + `spec.md` AC-06 (`maxItems: 50`) | high |
| `QuarantineDispositionCreate.*` / `QuarantineDisposition.*` | `data-model.md` → `quarantine_dispositions` (all 12 columns + `CHECK` constraints) | high |
| `QuarantineDispositionResult.spawnedTask` | `data-model.md` → `warehouse_tasks` (`sad.md` §6 Flow 4 `Release to Good`) | high |
| `WarehouseTask.*` | `data-model.md` → `warehouse_tasks` (all 28 columns + `CHECK` constraints) | high |
| `TaskPickupInput.scannedSourceBinId` | `data-model.md` → `warehouse_tasks.source_bin_id` (`sad.md` §6 Flow 5 pickup) | high |
| `TaskCompleteInput.{targetBinId,overrideReasonCode,overrideReasonExplanation}` | `data-model.md` → `warehouse_tasks.{target_bin_id,override_reason_code,override_reason_explanation}` | high |
| `TaskReclaimInput.{reasonCode,reasonExplanation}` | `data-model.md` → `warehouse_tasks.{last_reclaim_reason_code,last_reclaim_reason_explanation}` | high |
| `Error.{code,message,details}` | `src/shared/errors/index.ts` → `APP_ERROR_CODES` & `AppError` | high |

## Section B — Drift findings (4-point checklist)

| # | Check | Tier | Status | Notes |
|---|---|---|---|---|
| 1 | **Endpoint ↔ data-model** | core | ✓ | All 21 operations map directly to `data-model.md` entities (`asns`, `asn_lines`, `inbound_receipt_batches`, `quarantine_dispositions`, `warehouse_tasks`) or existing catalog/topology tables (`getLabelMetadata` → `skus`, `batches`, `bins`). |
| 2 | **Error code ↔ repo error definition** | core | ✓ | Every `Error.code` matches `APP_ERROR_CODES` in `src/shared/errors/index.ts` verbatim. Deviation from neutral `module.error_name` template default is aligned with `docs/architecture-map.md` §Conventions and `docs/features/inventory-ledger/contracts/openapi.yaml`. |
| 3 | **Validation ↔ constraint** | core | ✓ | All `maxLength`, `pattern`, `minimum`, `maxItems`, `format: uuid/date/date-time`, and `enum` constraints match `data-model.md` `CHECK` constraints and `spec.md` §5 ACs verbatim. OpenAPI 3.1 `type: [T, "null"]` / `oneOf` used everywhere (zero `nullable: true`). |
| 4 | **OpenAPI ↔ sequence** | supporting | ✓ | Every `sad.md` §6 Flow 1–7 `alt`/`else` branch (401, 403 stale/wrong role, 404 hide-existence, 400 validation, 409 conflict/freeze/claim/stock/lifecycle, 429 rate-limit) maps to a response entry. |

## Back-feed coverage cross-check (`spec.md` §4/§5 ↔ `openapi.yaml`)

| Story / AC | Mapped operation(s) |
|---|---|
| `US-01` (`AC-01`, `AC-02`) | `listAsns`, `createAsn`, `getAsn`, `updateDraftAsn`, `deleteDraftAsn`, `releaseAsn`, `cancelAsn` |
| `US-02` (`AC-03`, `AC-04`, `AC-05`) | `startReceivingAsn`, `confirmReceiptBatch` (`Idempotency-Key`), `finishReceivingAsn` |
| `US-03` (`AC-06`, `AC-07`) | `getLabelMetadata` (browser-local PDF dimension validation in `src/shared/labels/`, `ADR-0006`) |
| `US-04` (`AC-08`) | `reopenDiscrepancyAsn`, `closeDiscrepancyAsn`, `listQuarantineDispositions`, `createQuarantineDisposition` |
| `US-05` (`AC-09`, `AC-10`) | `listWarehouseTasks`, `claimPutawayTask`, `pickupPutawayTask`, `completePutawayTask`, `abortPutawayTask` |
| `US-06` (`AC-11`) | `reclaimPutawayTask` |
| `US-07` (`AC-12`) | `listAsns`, `getAsn`, `listQuarantineDispositions`, `listWarehouseTasks` |
| `AC-13` | `401 Unauthorized`, `403 Forbidden`, `404 NotFound` (hide-existence), `429 RateLimited` across all operations |
| `AC-14` (`a`–`f`) | `closeDiscrepancyAsn` (`e`), `createQuarantineDisposition` (`c`), plus in-process IoC ports in `src/instrumentation.ts` (`a`, `b`, `d`, `f` per `ADR-0007`) |

**Core failures:** `0` · **Flags:** `0` · **Lint suggestion:** run `npx @stoplight/spectral-cli lint docs/features/inbound-receiving/contracts/openapi.yaml` (or add `spectral` to CI if desired).
