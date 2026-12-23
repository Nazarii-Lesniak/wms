---
status: Complete
owner: "Nazarii Lesniak"
updated_at: "2026-12-23"
feature: "cycle-counts-audit"
feature_size: "M"
---

# API sync & drift report — cycle-counts-audit

> **Input status:** `data-model.md` found (`8` entities, `01..08` staged migrations) · `sad.md` (`target_surfaces: ["backend-service", "web-frontend"]`, §6 Critical flows 1–2 + Flows US-01..US-06) found · `spec.md` (§4 US-01..US-06, §5 AC-01..AC-13) found · `ux-flows.md` (`SCR-01`..`SCR-07`) found · `src/shared/errors/index.ts` found.
> **Async / events:** None — synchronous ACID PostgreSQL transactions inside the modular monolith (`sad.md` §4, §6, §7); `contracts/events.md` is not required.
> **Idempotency-Key:** Not required — zero async actors or external queues; retries are prevented natively by `claim_token` rotation on `submitBlindCount`, `FOR UPDATE SKIP LOCKED` + partial unique indexes on `claimBlindRecountTask`, and single-winner row locking on `approveDiscrepancyAdjustment` / `rejectDiscrepancyAdjustment`.

## Section A — Field-origins table

| schema_path | origin | confidence |
|---|---|---|
| `BinFreezeHold.*` | `data-model.md` → `bin_freeze_holds` (all 15 columns + `CHECK` enums & `<= 500` note bounds) | high |
| `BinFreezeHoldsResponse.{binId,isFrozen,activeRecountTaskId,pendingAdjustmentId,holds}` | `data-model.md` → `bins.is_frozen` + `bin_freeze_holds` + `warehouse_tasks` / `discrepancy_adjustments` blocker lookup (`sad.md` §6 Flow US-04) | high |
| `ManualFreezeHoldCreateInput.{reasonCode,note}` | `data-model.md` → `bin_freeze_holds.{reason_code,note}` (`ManualFreezeReasonCode` stricter 5-code subset per Step 3 ADR-0006) | high |
| `FreezeHoldReleaseInput.{mode,releaseReasonCode,releaseNote}` | `data-model.md` → `bin_freeze_holds.{release_reason_code,release_note}` + `spec.md` AC-10 (`manual_only` vs `full_unblock`) | high |
| `BinFreezeHoldMutationResult.{hold,isFrozen,remainingActiveHoldOrigins}` | `data-model.md` → `bin_freeze_holds` + cached `bins.is_frozen` | high |
| `CycleCountCampaign.*` | `data-model.md` → `cycle_count_campaigns` (all 18 columns; `title` 1..120, `target_aisle_*` `^[A-Z0-9]{1,4}$`, `total_bins_count` 1..100) | high |
| `CycleCountCampaignRedacted.*` | `data-model.md` → `cycle_count_campaigns` redacted projection per `ADR-0005` / `spec.md` AC-11 (`displayLabel: null` when `isSkuScoped`, `targetSkuIds` omitted) | high |
| `CycleCountCampaignPage.{items,has_next,has_prev,next_cursor}` | derived (cursor pagination wrapper convention) | high |
| `CycleCountCampaignBin.*` | `data-model.md` → `cycle_count_campaign_bins` (all 15 columns + joined `bins.canonical_address`) | high |
| `CycleCountCampaignBinRedacted.*` | `data-model.md` → `cycle_count_campaign_bins` omitting launch warning flags for `inventory_auditor` (`ADR-0005`) | high |
| `CycleCountCampaignLaunchInput.*` | `data-model.md` → `cycle_count_campaigns` (`title`, `selection_mode`, `target_zone_id`, `target_aisle_from/to`, `target_sku_ids`) + `binIds` (`maxItems: 100`, `spec.md` AC-01/AC-02) | high |
| `CycleCountLaunchWarnings.*` | computed response summary from `sad.md` §6 Flow US-01 (`allocated`/`expected`/overlap/skipped inactive counts) | medium |
| `CycleCountCampaignLaunchResult.createdTaskIds` | `data-model.md` → `warehouse_tasks.id` created during launch | high |
| `CampaignBinCancelResult.{sharedTaskPreserved,cycleCountHoldReleased,otherHoldRemainedActive}` | computed outcome flags from `sad.md` §6 Flow US-01 cancel branch (`AC-01`) | medium |
| `BlindRecountTask.*` | `data-model.md` → `warehouse_tasks` extended columns (`source_origin`, `attempt_number`, `prior_auditor_user_id`, `last_reclaim_reason_code`) + joined `bins.canonical_address` (`claim_token` omitted from lists) | high |
| `BlindRecountTaskPage.{items,has_next,has_prev,next_cursor}` | derived (cursor pagination wrapper convention) | high |
| `BlindRecountClaimResult.{task,claimToken,targetBinBarcode,sameAuditorRecountBadge}` | `data-model.md` → `warehouse_tasks.claim_token` + `bins.canonical_address` + `ADR-0006` Claim-time badge | high |
| `SimulateScanCatalogResponse.{assignedBinId,assignedBinBarcode,items,has_next,has_prev,next_cursor}` | existing schema — `bins.{id,canonical_address}` (`0010`), `skus` / `sku_packagings` (`0014`–`0018`) (`spec.md` AC-03/AC-05) | high |
| `BlindCountLineInput.{skuId,skuPackagingId,batchId,qualityStatus,quantity}` | `data-model.md` → `discrepancy_adjustment_lines` + `spec.md` AC-03/AC-04/AC-05 (`qualityStatus: "good"`, `quantity >= 1`) | high |
| `UnmatchedFindingInput.*` | `data-model.md` → `unmatched_findings` (`finding_kind`, `scanned_*_code` 1..120, `note` <= 500, `quantity >= 1`, `chk_unmatched_findings_sku_present`) | high |
| `BlindCountSubmitInput.{claimToken,confirmedEmptyBin,countedLines,unmatchedFindings}` | `data-model.md` → `warehouse_tasks.claim_token`, `discrepancy_adjustments.confirmed_empty_bin` + `spec.md` AC-03/AC-04/AC-05 | high |
| `BlindCountSubmitResult.{outcome,taskId,discrepancyAdjustmentId,freezeHoldsReleased,manualHoldRemainedActive,advancedCampaignIds}` | computed non-leaking outcome from `sad.md` §6 Critical flow 1 & Flow US-02 | medium |
| `BlindRecountReclaimInput.{reasonCode,reasonExplanation}` | `data-model.md` → `warehouse_tasks.{last_reclaim_reason_code,last_reclaim_reason_explanation}` (incl. `stalled_recount`, `<= 500`) | high |
| `DiscrepancyAdjustment.*` | `data-model.md` → `discrepancy_adjustments` (all 24 columns + joined `bins.canonical_address`) | high |
| `DiscrepancyAdjustment.{unmatchedCount,hasNonZeroVariance}` | computed summary counts from `unmatched_findings` / `discrepancy_adjustment_lines` (omitted on redacted auditor DTO) | medium |
| `DiscrepancyAdjustmentRedacted.*` | `data-model.md` → `discrepancy_adjustments` redacted projection omitting variance, outcome tags, prior-view, and actor fields (`ADR-0005`, `AC-11`) | high |
| `DiscrepancyAdjustmentPage.{items,has_next,has_prev,next_cursor}` | derived (cursor pagination wrapper convention) | high |
| `DiscrepancyAdjustmentLine.*` | `data-model.md` → `discrepancy_adjustment_lines` (all 12 columns) + joined `skus.code`, `batches.code`, `isBatchOnHold`, `isBatchExpiredAtReview` | high |
| `AuditorSubmittedRawLine.*` | `data-model.md` → `discrepancy_adjustment_lines` filtered to `counted_quantity > 0` omitting expected/variance/outcome (`spec.md` AC-11) | high |
| `UnmatchedFinding.*` | `data-model.md` → `unmatched_findings` (all 15 columns) | high |
| `QuarantineBinOption.{id,canonicalAddress}` | existing schema — `bins.{id,canonical_address}` filtered to active unfrozen `quarantine` Zone (`spec.md` AC-06/AC-07) | high |
| `AuditAdvisoryWarnings.{exceedsBinMaxWeight,staticBinPrimarySkuMismatch}` | computed advisory flags from `bins.max_weight_kg` & `putaway_rules` (`spec.md` AC-06/AC-07, non-blocking) | medium |
| `DiscrepancyAdjustmentDetail.{canSelfApprove,requiresSoleSupervisorOverride}` | computed dynamically from `countOtherActiveRoleHoldersInTx` (`ADR-0006`, `AC-08`) | medium |
| `UnmatchedFindingRelinkInput.{linkedSkuId,linkedBatchId}` | `data-model.md` → `unmatched_findings.{linked_sku_id,linked_batch_id}` | high |
| `DiscrepancyAdjustmentApproveInput.*` | `data-model.md` → `discrepancy_adjustments.{default_quarantine_bin_id,self_approval_reason_code,self_approval_explanation}` + per-row `target_quarantine_bin_id` overrides (`additionalProperties: false` blocks partial-line approval) | high |
| `DiscrepancyAdjustmentApproveResult.{ledgerEntryIds,freezeHoldsReleased,manualHoldRemainedActive,advancedCampaignIds,advisoryWarnings}` | computed settlement summary from `settleAuditDiscrepancyInTx` (`ADR-0004`) | medium |
| `DiscrepancyAdjustmentRejectInput.*` | `data-model.md` → `discrepancy_adjustments.{rejection_reason_code,rejection_reason_explanation}` (`<= 500`) | high |
| `DiscrepancyAdjustmentRejectResult.{adjustment,nextRecountTask}` | `data-model.md` → `discrepancy_adjustments` + newly spawned `warehouse_tasks` (`attempt + 1`, `source_origin = 'recount_rejection'`) | high |
| `audit_balance_view_logs` (`# internal-side-effect`) | No public HTTP endpoint — upserted strictly server-side on non-redacted balance-bearing reads (`inventory`, `inbound`, `outbound`, non-redacted `getCycleCountCampaign`, `listDiscrepancyAdjustments`, `getDiscrepancyAdjustment`) per `ADR-0005` | high |
| `Error.{code,message,details}` | `src/shared/errors/index.ts` → `APP_ERROR_CODES` & `AppError` | high |

## Section B — Drift findings (4-point checklist)

| # | Check | Tier | Status | Notes |
|---|---|---|---|---|
| 1 | **Endpoint ↔ data-model** | core | ✓ | All 17 operations across 15 paths map directly to `data-model.md` entities (`bin_freeze_holds`, `warehouse_tasks`, `cycle_count_campaigns`, `cycle_count_campaign_bins`, `discrepancy_adjustments`, `discrepancy_adjustment_lines`, `unmatched_findings`). `audit_balance_view_logs` is intentionally internal-only (no client-mutable endpoint) so callers cannot bypass prior-view tracking (`# internal-side-effect`). |
| 2 | **Error code ↔ repo error definition** | core | ✓ | All 9 emitted error codes (`CONFLICT`, `FORBIDDEN`, `INSUFFICIENT_STOCK`, `LOCATION_FROZEN`, `NOT_FOUND`, `RATE_LIMITED`, `TASK_ALREADY_CLAIMED`, `UNAUTHORIZED`, `VALIDATION_ERROR`) match `APP_ERROR_CODES` in `src/shared/errors/index.ts` verbatim (`badCodes=0`). Deviation from neutral `module.error_name` template default aligns with `docs/architecture-map.md`, `inbound-receiving`, and `outbound-fulfillment`. |
| 3 | **Validation ↔ constraint** | core | ✓ | Every `minLength`, `maxLength` (`120` codes/titles/search, `500` notes/explanations, `4` aisle bounds), `pattern` (`^[A-Z0-9]{1,4}$`), `minimum` (`1` qty/attempt, `0` expected/counted), `maximum` (`100` bins/launch & cursor limit), `enum`, and OpenAPI 3.1 nullability (`type: [T, "null"]` / `oneOf`, `nullableHits=0`) matches `data-model.md`. Stricter manual subset `ManualFreezeReasonCode` (5 codes, excluding `short_pick_discrepancy`) follows Step 3 `warehouse-topology` ADR-0006. |
| 4 | **OpenAPI ↔ sequence** | supporting | ✓ | Every `sad.md` §6 Critical flow 1–2 and `US-01`..`US-06` `alt`/`else` branch maps to an explicit HTTP status & `Error` envelope (`400`, `401`, `403`, `404` hide-existence, `409` lifecycle/race/stale-token/allocated/unblock, `429` rate-limit). |

## Structural YAML verification

- Paths: `15` (`0` duplicates) · Operations: `17` (`0` duplicate `operationId`s) · Schemas: `63` (`0` duplicates) · `$ref` targets: `80` (`0` missing)
- OpenAPI 3.1 compliance: `nullable: true` hits = `0` · Odd indentation = `0` · Tabs = `0` · Real PII hits = `0`
- Local runtime note: `python` / `node` CLI parsers were unavailable on the sandbox `PATH`; run `npx @stoplight/spectral-cli lint docs/features/cycle-counts-audit/contracts/openapi.yaml` (or wire Spectral into CI) when running outside the sandbox.

## Back-feed coverage cross-check (`spec.md` §4/§5 ↔ `openapi.yaml`)

| Story / AC | Mapped operation(s) |
|---|---|
| `US-01` (`AC-01`, `AC-02`) | `listCycleCountCampaigns`, `launchCycleCountCampaign`, `getCycleCountCampaign`, `cancelCampaignBinCount` |
| `US-02` (`AC-03`, `AC-04`, `AC-05`) | `listBlindRecountTasks`, `claimBlindRecountTask`, `listBlindCountSimulateScanCatalog`, `submitBlindCount` |
| `US-03` (`AC-06`, `AC-07`, `AC-08`) | `listDiscrepancyAdjustments`, `getDiscrepancyAdjustment`, `relinkUnmatchedFinding`, `approveDiscrepancyAdjustment`, `rejectDiscrepancyAdjustment`, `claimBlindRecountTask` (Claim-time `attempt + 1` exclusion) |
| `US-04` (`AC-09`, `AC-10`) | `reclaimBlindRecountTask`, `listBinFreezeHolds`, `layerManualFreezeHold`, `releaseManualFreezeHold` |
| `US-05` (`AC-11`, `AC-13(e)`) | Redacted DTOs + search exclusion on `listCycleCountCampaigns`, `getCycleCountCampaign`, `listDiscrepancyAdjustments`, `getDiscrepancyAdjustment`; server-side `audit_balance_view_logs` upsert; `Active Task/Cart Banner` & revocation guards via existing shell + `src/instrumentation.ts` |
| `US-06` (`AC-11`, `AC-12`) | All 3 queue/directory reads (`listCycleCountCampaigns`, `listBlindRecountTasks`, `listDiscrepancyAdjustments`) with 8–10 s idle/visibility-gated polling + `401`/`403`/`404`/`429` across all 17 operations |
| `AC-13` (`a`–`f`) | (a) overlap link in `launchCycleCountCampaign`; (b) `settleAuditDiscrepancyInTx` in `approveDiscrepancyAdjustment`; (c) `expected` redirect in `launchCycleCountCampaign` + `setBinOccupancyProvider` in `src/instrumentation.ts`; (d) `setActiveWorkProvider` in `src/instrumentation.ts`; (e) server-side `audit_balance_view_logs` upsert + `Active Task/Cart Banner`; (f) `TASK_ALREADY_CLAIMED` single-active-task-per-worker in `claimBlindRecountTask` |

**Core failures:** `0` · **Flags:** `0` (deviation note: `APP_ERROR_CODES` matches repo convention instead of `module.error_name`; `ManualFreezeReasonCode` uses the stricter 5-code Step 3 subset; `audit_balance_view_logs` is internal-only).
