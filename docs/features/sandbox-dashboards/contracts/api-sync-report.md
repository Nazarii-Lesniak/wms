---
status: Complete
owner: "Nazarii Lesniak"
updated_at: "2026-12-25"
feature: "sandbox-dashboards"
feature_size: "M"
---

# API sync & drift report — sandbox-dashboards

> **Input status:** `data-model.md` found (2 altered aggregates `warehouses` & `auth_rate_limits`, 4 composite analytics indexes, 1 coordinated audit table `audit_balance_view_logs`, 3 staged migration pairs `01`–`03`) · `sad.md` (`target_surfaces: [backend-service, web-frontend]`, §6 `Critical flow 1`–`2` + `US-01`..`US-06`) found · `spec.md` (§4 `US-01`–`US-06`, §5 `AC-01`–`AC-20`) found · `ux-flows.md` (`SCR-01`–`SCR-07`) found · `CONTEXT.md` found · `src/shared/errors/index.ts` found · `src/modules/warehouses/domain/roles.ts` found.
> **Size & route:** size `M` + route `standard` (from `.size`/`.route`).
> **Async / events:** None — all flows are synchronous request-response over ACID PostgreSQL 18 transactions (plus client-side 9 s / 90 s gated polling on `SCR-04`); `contracts/events.md` is not required.
> **Idempotency-Key:** Not required — zero async actors or message queues. `provisionSandboxWarehouse` is natively idempotent via `uq_warehouses_one_sandbox_per_owner` (`201` on create, `200` on existing/concurrent double-launch); `resetSandboxWarehouse` is guarded by exclusive `pg_try_advisory_xact_lock` + durable `auth_rate_limits` cooldowns (`409` on active lock, `429` on cooldown).
> **Decisions locked during `sdd:api`:**
> - `spec.md` §8 #2 (due before `sdd:api`) — **Owner confirmed defaults:** `Sandbox Reset` cooldown = `1 / 60 s` (`sandbox_reset_short`) and `10 / 24 h` (`sandbox_reset_daily`) per `Account Holder` (never consumed by initial creation, failed lock/cooldown, or `Danger Zone` deletion); Analytical Dashboard manual Refresh cooldown = `1 / 5 s` (`analytics_manual_refresh`) per `(warehouse, user)` (never consumed by initial load or filter changes). *Note: per `sdd-api` non-mutation rule, `spec.md` was left untouched; tick §8 #2 during review or next spec sync.*
> - **URL, field-casing & error convention:** Owner confirmed matching live Steps 6–8 Route Handlers (`/api/sandbox` + `/api/w/{warehouseId}/{sandbox,analytics}/*`, `camelCase` JSON properties, `APP_ERROR_CODES` in `Error.code` + snake_case `module.error_name` in `Error.details.reason`).
> **Pagination note:** Zero unbounded collection-list endpoints exist in `sandbox-dashboards` (`GET /api/sandbox` returns singleton status, `GET /overview` returns a singleton role-discriminated summary, and `GET /dashboard` returns a single cohesive snapshot bounded by the `100` `Bin` / `200` `SKU` benchmark envelope so unit isolation and `analytics_manual_refresh` cooldown stay atomic).

## Section A — Field-origins table

| schema_path | origin | confidence |
|---|---|---|
| `AppErrorCode` | `src/shared/errors/index.ts` → `APP_ERROR_CODES` (11 exact literals) | high |
| `Error.{code,message,details}` | `src/shared/errors/index.ts` → `AppError` + `details.reason` (`module.error_name`) | high |
| `Locale` | `src/shared/i18n/routing.ts` / `auth-warehouses-shell` (`uk` default, `en`) | high |
| `OperationalRole` | `src/modules/warehouses/domain/roles.ts` → `OPERATIONAL_ROLES` (9 exact literals) | high |
| `ManagementRole` | subset of `OPERATIONAL_ROLES`: `system_administrator`, `warehouse_manager` (`spec.md` AC-08, AC-19) | high |
| `FloorRole` | subset of `OPERATIONAL_ROLES`: 6 floor/operator roles (`spec.md` AC-09) | high |
| `BaseUom` | existing schema — `src/shared/db/schema/catalog.ts` → `chk_skus_base_uom` (9 literals) | high |
| `TaskType` | existing schema — `src/shared/db/schema/tasks.ts` → `chk_warehouse_tasks_task_type` (4 literals) | high |
| `TaskStatus` | existing schema — `src/shared/db/schema/tasks.ts` → `chk_warehouse_tasks_status` (5 literals) | high |
| `FreezeHoldReasonCode` | existing schema — `src/shared/db/schema/topology.ts` → `chk_bin_freeze_holds_reason_code` (6 literals) | high |
| `LedgerReasonCode` | existing schema — `src/shared/db/schema/inventory.ts` → `chk_stock_ledger_entries_reason_code` (17 literals) | high |
| `SelfApprovalBadge` | existing schema — `src/shared/db/schema/audit.ts` → `chk_discrepancy_adjustments_self_approval_badge` (2 literals) | high |
| `SelfApprovalReasonCode` | existing schema — `src/shared/db/schema/audit.ts` → `chk_discrepancy_adjustments_self_approval_reason` (3 literals) | high |
| `SandboxWarehouseSummary.{id,name,timezone,isSandbox,sandboxSeededAt,createdAt,updatedAt}` | `data-model.md` → `warehouses` (staged migration `01`; `name` 2..80, `timezone` <= 64, nullable `sandbox_seeded_at`) | high |
| `SandboxWarehouseSummary.ageDays` | computed in warehouse timezone from `COALESCE(sandbox_seeded_at, created_at)` (`data-model.md`, `spec.md` AC-08) | medium |
| `SandboxStatusResponse.{exists,warehouse}` | `data-model.md` → `warehouses` lookup via `uq_warehouses_one_sandbox_per_owner` | high |
| `SandboxProvisionRequest.locale` | `src/shared/i18n/routing.ts` (builds localized `redirectPath`) | high |
| `SandboxProvisionResponse.{created,initialActiveRole,unrestrictedRoleSwitcher,redirectPath}` | derived from `sad.md` §6 `US-01` & `spec.md` AC-01/AC-02 (`warehouse_manager` initial role) | medium |
| `SandboxBaselineSummary.*` | computed summary of `buildDeterministicSandboxBaseline` (`spec.md` AC-01, §6 `<= 512000` bytes / 0 external images) | medium |
| `SandboxReconciliationSummary.*` | computed cross-context verification (`spec.md` AC-03, `sad.md` §6 `US-01`/`US-02b`) | medium |
| `SandboxResetPreflightResponse.{warehouseId,warehouseName,sandboxSeededAt,ageDays,ageNudgeThresholdDays,requiresVerbatimName}` | `data-model.md` → `warehouses` + `spec.md` AC-04/AC-08 (`requiresVerbatimName: false`, default nudge `14` days pending `spec.md` §8 #3) | high |
| `SandboxActiveWorkWarning.*` | existing schema — `warehouse_tasks` (`status = 'in_progress'`) + `stock_quants` (`location_type = 'cart_user'`) (`AC-04`) | high |
| `SandboxResetPreflightResponse.isResetInProgress` | runtime probe of PostgreSQL advisory lock (`ADR-0003`, `AC-07`) | medium |
| `SandboxCooldownStatus.*` | `data-model.md` → `auth_rate_limits` scopes `sandbox_reset_short` (60s) & `sandbox_reset_daily` (10/24h) (`spec.md` §8 #2 resolved) | high |
| `SandboxResetRequest.locale` | `src/shared/i18n/routing.ts` (builds localized `redirectPath`) | high |
| `SandboxResetResponse.{warehouse,activeRole,clearActiveWorkBanner,clearClientCache,redirectPath,baselineSummary,reconciliation,cooldown}` | `sad.md` §6 `Critical flow 1` & `US-02b` (`AC-03`, `AC-04`) | medium |
| `WarehouseInvitationCreateInput.grantedRoles` | existing schema — `warehouse_invitations.granted_roles` (`cardinality >= 1`) & `staff-actions.ts` | high |
| `WarehouseInvitationCreatedResponse.{invitationId,invitePath}` | `src/modules/warehouses/presentation/staff-actions.ts` (`createPendingInvitationAction`) | high |
| `DirectAddMemberInput.{identifier,grantedRoles}` | `src/modules/warehouses/presentation/staff-actions.ts` (`directAddWarehouseMemberAction`) | high |
| `DirectAddMemberResponse.membershipId` | existing schema — `warehouse_memberships.id` | high |
| `DangerZoneDeleteRequest.{confirmationName,locale}` | `src/modules/warehouses/presentation/staff-actions.ts` (`deleteWarehouseInDangerZoneAction`, verbatim `name` <= 80) | high |
| `DangerZoneDeleteResponse.{deletedWarehouseId,nextWarehouseId,redirectPath}` | `src/modules/warehouses/presentation/staff-actions.ts` (`deleteWarehouseInDangerZoneAction`) | high |
| `OverviewPollingConfig.{enabled,intervalMs,idleTimeoutMs}` | `src/shared/polling/use-idle-visibility-gate.ts` (`9_000 ms` / `90_000 ms`, `AC-11`) | high |
| `DashboardPollingConfig.enabled` | `ADR-0002` / `spec.md` AC-16 (`false` — zero background polling) | high |
| `ManagementOverviewResponse.taskCounts.*` | `data-model.md` → `warehouse_tasks` grouped via `idx_warehouse_tasks_warehouse_type_status_completed` | high |
| `AsnProgressCounts.*` | existing schema — `src/shared/db/schema/inbound.ts` → `chk_asns_status` (7 literals) | high |
| `OutboundOrderProgressCounts.*` | existing schema — `src/shared/db/schema/outbound.ts` → `chk_outbound_orders_status` (8 literals) + `hold_kind` + `is_vip` | high |
| `ManagementOverviewResponse.stockSummary.*` | existing schema — `skus`, `bins`, `zones`, `stock_quants` via `@/modules/inventory` facade (`ADR-0004`) | high |
| `ManagementOverviewResponse.frozenBins.*` | `data-model.md` → `bin_freeze_holds` (`hold_origin`, `reason_code`) via `idx_bin_freeze_holds_warehouse_origin_placed` | high |
| `ManagementOverviewResponse.shortageAlerts.*` | existing schema — `outbound_discrepancies` (`resolution_status = 'open'`, `discrepancy_kind`) + `outbound_orders.is_short_shipped` | high |
| `ManagementOverviewResponse.pendingDiscrepancyAdjustmentCount` | existing schema — `discrepancy_adjustments` (`status = 'pending_review'`) | high |
| `SandboxAgeNotice.*` | `data-model.md` → `warehouses.{is_sandbox,sandbox_seeded_at,created_at}` (`AC-08`; owner-only in management view) | high |
| `ManagementOverviewResponse.quickActions` | role-filtered shortcuts from `src/modules/warehouses/domain/roles.ts` (`AC-08`) | medium |
| `FloorOverviewResponse.{roleQueue,activeWork,shortcuts}` | `spec.md` AC-09 + `asns`, `outbound_orders`, `warehouse_tasks`, `stock_quants` (`cart_user`) | high |
| `AuditorOverviewResponse.recountQueue.*` | `data-model.md` → `warehouse_tasks` (`task_type = 'blind_recount'`) + `bins.canonical_address` (`AC-10`, strictly redacted) | high |
| `AnalyticsFiltersState.{periodDays,deadStockDays,selectedBaseUom,availableBaseUoms}` | `spec.md` AC-12/AC-13/AC-18 (`7|30|90`, `30|60|90`, `skus.base_uom`) | high |
| `AnalyticsHistorySpan.*` | `data-model.md` → `MIN(stock_ledger_entries.created_at)` fallback `warehouses.created_at` (`AC-14`) | high |
| `AnalyticsRefreshCooldown.{cooldownSeconds,retryAfterSeconds}` | `data-model.md` → `auth_rate_limits` scope `analytics_manual_refresh` (`1 / 5 s`, `spec.md` §8 #2 resolved) | high |
| `ZoneFillRateItem.*` | existing schema — `zones`, `bins`, `stock_quants` via `@/modules/inventory` (`AC-12`; `fillRatePercent: null` when empty) | high |
| `AbcClassificationItem.*` | computed Pareto over `stock_ledger_entries` (`movement_kind = 'dispatch'`) & `outbound_orders` (`shipped_at`) (`idx_stock_ledger_entries_warehouse_movement_created`, `idx_outbound_orders_warehouse_shipped_at`, `AC-13`) | medium |
| `DeadStockLotItem.*` | `stock_quants` (`good`, `Storage`) + `skus` + `batches.{batch_number,expiry_date,is_held}` + `bins.canonical_address` + dispatch exclusion (`AC-15`) | high |
| `DailyFlowPoint.*` | computed daily calendar series in warehouse timezone from `stock_ledger_entries` (`receipt`, `dispatch`, `quarantine_return_to_supplier`) (`AC-16`) | medium |
| `AnalyticalDashboardResponse.exceptions.*` | `outbound_discrepancies` + `bin_freeze_holds` (`hold_origin = 'short_pick'`, active + resolved) via `idx_bin_freeze_holds_warehouse_origin_placed` (`AC-17`) | high |
| `AnalyticalDashboardResponse.cycleCountAccuracy.*` | `warehouse_tasks` (`blind_recount`) + `discrepancy_adjustments` + `unmatched_findings` via `idx_warehouse_tasks_warehouse_type_status_completed` (`AC-17`) | high |
| `AnalyticalDashboardResponse.shrinkageAndSurplus.*` | `stock_ledger_entries` (`movement_kind = 'adjustment'`, `reason_code`) scoped to `selectedBaseUom` (`AC-17`) | high |
| `SelfApprovedRecordSummary.*` | existing schema — `discrepancy_adjustments.{id,self_approval_badge,self_approval_reason_code,resolved_at}` + `bins.canonical_address` (`AC-17`) | high |
| `audit_balance_view_logs` (`# internal-side-effect`) | No HTTP endpoint — conditional 10-min upsert invoked server-side strictly on `getOperationalOverview` (`viewKind: "management"`) and `getAnalyticalDashboard` (`ADR-0005`, `AC-20`) | high |

## Section B — Drift findings (4-point checklist)

| # | Check | Tier | Status | Notes |
|---|---|---|---|---|
| 1 | **Endpoint ↔ data-model** | core | ✓ | All 9 operations across 8 paths map directly to `data-model.md` altered/indexed entities (`warehouses`, `auth_rate_limits`, `stock_ledger_entries`, `warehouse_tasks`, `bin_freeze_holds`, `outbound_orders`) and coordinated read-only existing tables. `audit_balance_view_logs` is intentionally internal-only (`# internal-side-effect`), and `SCR-05` solo indicator / legacy extra-member display reads existing SSR `warehouses` settings loaders with zero new HTTP endpoint. |
| 2 | **Error code ↔ repo error definition** | core | ✓ | All emitted `Error.code` values (`VALIDATION_ERROR`, `UNAUTHORIZED`, `FORBIDDEN`, `NOT_FOUND`, `CONFLICT`, `QUOTA_EXCEEDED`, `RATE_LIMITED`, `INTERNAL_ERROR`) exist verbatim in `APP_ERROR_CODES` (`src/shared/errors/index.ts`). Machine reasons live in `Error.details.reason` using snake_case `module.error_name` (`sandbox.*`, `analytics.*`, `warehouses.*`), matching Steps 6–8 (`inbound-receiving`, `outbound-fulfillment`, `cycle-counts-audit`). |
| 3 | **Validation ↔ constraint** | core | ✓ | Every `minLength`, `maxLength` (`80` warehouse name, `64` timezone/batch, `40` skuCode, `32` canonicalAddress, `8` zoneCode, `120` skuName, `255` identifier/paths), `pattern` (exact PostgreSQL regex parity), `minimum` / `maximum` (`60` s, `10` daily, `5` s refresh, `512000` bytes baseline, `0..100`%), `enum` (exact 9 roles, 9 `base_uom`, 4 `task_type`, 5 `task_status`, 6 `hold` reasons, 17 `ledger` reasons, 2 self-approval badges, `7|30|90`, `30|60|90`), and OpenAPI 3.1 nullability (`type: [T, "null"]` / `oneOf`, zero `nullable: true`) matches `data-model.md` and live Drizzle schemas. |
| 4 | **OpenAPI ↔ sequence** | supporting | ✓ | Every `sad.md` §6 flow (`US-01`, `Critical flow 1`, `US-02a`, `US-02b`, `US-03a`, `Critical flow 2`, `US-04`, `US-05`, `US-06`) and `alt`/`else` branch maps to an explicit status code and `Error` envelope (`200`/`201`, `400`, `401`, `403`, `404` hide-existence, `409` advisory-lock conflict, `429` + `Retry-After`, `500` atomic rollback). Cross-cutting shared-lock rejection on Sandbox floor mutations (`US-02b`) is documented in `info.description` because those endpoints belong to Steps 5–8 modules. |

**Core failures:** `0` · **Flags:** `0` (deviation notes recorded above: live Steps 6–8 `/api/w/{warehouseId}/*` + `camelCase` + `APP_ERROR_CODES` + `details.reason` convention instead of `/api/v1` template default; singleton/snapshot responses omit cursor pagination wrapper; `audit_balance_view_logs` is internal-only).

## Back-feed coverage cross-check (`spec.md` §4/§5 ↔ `openapi.yaml`)

| Story / AC | Mapped operation(s) / contract anchor |
|---|---|
| `US-01` / `AC-01` | `getCurrentSandboxStatus`, `provisionSandboxWarehouse` (`201`, `baselineSummary`, `externalImageAssetsCount: 0`, `initialActiveRole: "warehouse_manager"`) |
| `US-01` / `AC-02` | `provisionSandboxWarehouse` (`200`, `created: false`, `uq_warehouses_one_sandbox_per_owner`) |
| `US-01` / `AC-03` | `provisionSandboxWarehouse`, `resetSandboxWarehouse` (`reconciliation` asserting 0 drift, `<= 1` owner task, 0 missing holds/commitments) |
| `US-02` / `AC-04` | `getSandboxResetPreflight` (`requiresVerbatimName: false`, `activeWorkWarning`), `resetSandboxWarehouse` (`clearActiveWorkBanner: true`, `clearClientCache: true`, `activeRole: "warehouse_manager"`) |
| `US-02` / `AC-05` | `getSandboxResetPreflight`, `resetSandboxWarehouse` (`404` non-member, `403 sandbox.owner_required`, `403 sandbox.not_sandbox_warehouse`) |
| `US-02` / `AC-06` | `createSandboxBlockedInvitationDelta`, `directAddSandboxBlockedMemberDelta` (`403 sandbox.invite_blocked`), `deleteWarehouseInDangerZoneDelta` (verbatim name, owner-only) |
| `US-02` / `AC-07` | `resetSandboxWarehouse` (`409 sandbox.reset_in_progress`, `429 sandbox.reset_cooldown_active` + `Retry-After`), `provisionSandboxWarehouse` & `deleteWarehouseInDangerZoneDelta` (cooldown-exempt), shared-lock floor-mutation note in `info.description` |
| `US-03` / `AC-08` | `getOperationalOverview` (`viewKind: "management"`, role-limited `quickActions`, owner-only `sandboxAgeNotice`) |
| `US-03` / `AC-09` | `getOperationalOverview` (`viewKind: "floor"`, `FloorRoleQueue` per 6 roles, `activeWork`, `shortcuts`) |
| `US-03` / `AC-10` | `getOperationalOverview` (`viewKind: "auditor"`, strictly redacted `recountQueue`) |
| `US-03` / `AC-11` | `getOperationalOverview` (`polling: { enabled: true, intervalMs: 9000, idleTimeoutMs: 90000 }`) |
| `US-04` / `AC-12` | `getAnalyticalDashboard` (`spaceUtilization`, `fillRatePercent: null` for empty `Storage` `Zone`, `softFrozenBinCount`) |
| `US-04` / `AC-13` | `getAnalyticalDashboard` (`abcClassification`, single `baseUom` default & filter, `zeroVolumeActiveSkuCount`, `A`/`B`/`C`) |
| `US-04` / `AC-14` | `getAnalyticalDashboard` (`history.isShortForPeriod`, `history.isShortForDeadStock`, `abcClassification.hasShippedVolume: false`) |
| `US-04` / `AC-15` | `getAnalyticalDashboard` (`deadStock.actionableLots` vs `deadStock.excludedLots` for `Batch Hold` / expired) |
| `US-05` / `AC-16` | `getAnalyticalDashboard` (`polling.enabled: false`, `flowTrends` daily series with `quarantineReturnToSupplierQuantity` separate) |
| `US-05` / `AC-17` | `getAnalyticalDashboard` (`exceptions`, `cycleCountAccuracy`, `shrinkageAndSurplus` scoped to `baseUom`, `selfApprovals`) |
| `US-05` / `AC-18` | `getAnalyticalDashboard` (`400 analytics.unsupported_filter`, `429 analytics.refresh_cooldown_active` + `Retry-After` when `refresh=true`) |
| `US-06` / `AC-19` | `getAnalyticalDashboard` (`404` non-member hide-existence, `403 analytics.management_role_required` for 7 non-management roles) |
| `US-06` / `AC-20` | `getOperationalOverview` + `getAnalyticalDashboard` (server-side 10-min deduped `audit_balance_view_logs` exclusively for `management`; `resetSandboxWarehouse` preserves logs; client `queryClient.clear()` per `ADR-0002`) |

## Upstream open questions referenced (none blocking `api`)

- `spec.md` §8 #1 (seeded `SKU`/`Partner` names and bilingual `uk`/`en` microcopy) — due before `sdd:implement` UI tasks.
- `spec.md` §8 #2 (cooldown ceilings) — **resolved in this session** (`60 s / 10 per 24 h` reset, `5 s` manual refresh).
- `spec.md` §8 #3 (age-nudge banner threshold, default `14` days) — due before `sdd:screens` (parameterized in `SandboxResetPreflightResponse.ageNudgeThresholdDays` and `SandboxAgeNotice.thresholdDays`).

## Structural YAML verification

- Paths: `8` (`0` duplicates) · Operations: `9` (`0` duplicate `operationId`s) · Schemas: `55` (`0` duplicates) · `$ref` targets: `129` (`0` missing)
- OpenAPI 3.1 compliance: `nullable: true` hits = `0` · Odd indentation = `0` · Tabs = `0` · Real PII hits = `0` · Bad `APP_ERROR_CODES` = `0`
- Run `npx @stoplight/spectral-cli lint docs/features/sandbox-dashboards/contracts/openapi.yaml` (and consider adding Spectral to CI checks).
