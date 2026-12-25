---
status: Draft
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-12-23"
feature_size: "M"
---

# Data model — cycle-counts-audit

> **Convention source:** `docs/architecture-map.md`, `sad.md` (§4, §5, §6, §8), `adr/0002`–`0006`, and live `migrations/0001`–`0042` + `src/shared/db/schema/*.ts`.
> **Persistence conventions followed:** PostgreSQL `18`, app-generated RFC 9562 UUIDv7 `id UUID PRIMARY KEY`, composite tenant-safe FKs `(warehouse_id, <fk>_id)` referencing `UNIQUE (warehouse_id, id)` on parent tables, `TIMESTAMPTZ NOT NULL DEFAULT NOW()` audit timestamps, native PostgreSQL arrays (`UUID[]`) rather than `JSONB`, named `uq_*` / `fk_*` / `chk_*` / `idx_*` constraints, and `char_length(btrim(...)) <= 500` on free-text notes (`<= 120` on external scanned codes).
> **No `stock_ledger_entries` DDL change required:** `stock_ledger_entries` already allows `movement_kind = 'adjustment'`, `reason_code = 'cycle_count_variance'`, and `bin -> bin` `Storage -> Quarantine` moves with `quality_status IN ('defect', 'quarantine')` (corroborated in `src/modules/inventory/application/outbound-transfers.ts:935-952`).

## ER diagram

```mermaid
erDiagram
    bins ||--o{ bin_freeze_holds : carries
    bins ||--o{ warehouse_tasks : targets
    bins ||--o{ discrepancy_adjustments : settles
    cycle_count_campaigns ||--|{ cycle_count_campaign_bins : includes
    cycle_count_campaign_bins }o--|| bins : audits
    cycle_count_campaign_bins }o--o| warehouse_tasks : tracks
    cycle_count_campaign_bins }o--o| discrepancy_adjustments : awaits
    warehouse_tasks ||--o| discrepancy_adjustments : produces
    discrepancy_adjustments ||--o{ discrepancy_adjustment_lines : compares
    discrepancy_adjustments ||--o{ unmatched_findings : escalates
    warehouses ||--o{ audit_balance_view_logs : records

    bin_freeze_holds {
        uuid id PK
        uuid warehouse_id FK
        uuid bin_id FK
        varchar hold_origin
        varchar reason_code
        boolean is_active
        uuid placed_by_user_id FK
        timestamptz placed_at
        uuid released_by_user_id FK
        timestamptz released_at
    }

    warehouse_tasks {
        uuid id PK
        uuid warehouse_id FK
        varchar task_type
        varchar status
        varchar source_origin
        uuid source_bin_id FK
        uuid assigned_to_user_id FK
        uuid claim_token
        integer attempt_number
        uuid prior_auditor_user_id FK
    }

    cycle_count_campaigns {
        uuid id PK
        uuid warehouse_id FK
        varchar title
        varchar selection_mode
        boolean is_sku_scoped
        uuid target_zone_id FK
        varchar status
        integer total_bins_count
        integer completed_bins_count
        integer cancelled_bins_count
        uuid created_by_user_id FK
    }

    cycle_count_campaign_bins {
        uuid id PK
        uuid warehouse_id FK
        uuid campaign_id FK
        uuid bin_id FK
        varchar link_status
        uuid warehouse_task_id FK
        uuid discrepancy_adjustment_id FK
        boolean is_shared_link
    }

    discrepancy_adjustments {
        uuid id PK
        uuid warehouse_id FK
        uuid bin_id FK
        uuid warehouse_task_id FK
        integer attempt_number
        varchar status
        uuid counted_by_user_id FK
        boolean confirmed_empty_bin
        boolean prior_balance_viewed_flag
        uuid default_quarantine_bin_id FK
        uuid resolved_by_user_id FK
        varchar approval_reason_code
        varchar self_approval_badge
        varchar rejection_reason_code
        uuid next_recount_task_id FK
    }

    discrepancy_adjustment_lines {
        uuid id PK
        uuid warehouse_id FK
        uuid discrepancy_adjustment_id FK
        uuid sku_id FK
        uuid batch_id FK
        varchar quality_status
        integer expected_quantity
        integer counted_quantity
        integer variance_quantity
        varchar outcome_tag
        uuid target_quarantine_bin_id FK
    }

    unmatched_findings {
        uuid id PK
        uuid warehouse_id FK
        uuid discrepancy_adjustment_id FK
        varchar finding_kind
        varchar scanned_sku_code
        varchar scanned_batch_code
        integer quantity
        uuid linked_sku_id FK
        uuid linked_batch_id FK
        uuid relinked_by_user_id FK
        uuid target_quarantine_bin_id FK
    }

    audit_balance_view_logs {
        uuid warehouse_id PK
        uuid user_id PK
        timestamptz last_viewed_at
    }
```

## Entities

### `bin_freeze_holds` (`topology` module — ADR-0002)

Independent origin-tagged `Freeze Hold` records allowing `manual`, `short_pick`, and `cycle_count` holds to coexist on the same `Bin` while atomically maintaining cached `bins.is_frozen = EXISTS(active holds)`. Migration `01` also widens `bin_freeze_events.chk_bin_freeze_events_action_reason` to add `'cycle_count_cancelled'` for `action = 'unblock'`, and backfills active holds for currently frozen `bins`.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PRIMARY KEY` | App-generated UUIDv7 (backfill reuses `bins.id` for deterministic idempotency) |
| `warehouse_id` | `UUID` | `NOT NULL`, `FK -> warehouses(id) ON DELETE CASCADE` | Tenant boundary |
| `bin_id` | `UUID` | `NOT NULL`, composite `FK (warehouse_id, bin_id) -> bins(warehouse_id, id) ON DELETE CASCADE` | Target `Bin` |
| `hold_origin` | `VARCHAR(16)` | `NOT NULL`, `CHECK IN ('manual', 'short_pick', 'cycle_count')` | Origin ownership tag |
| `reason_code` | `VARCHAR(48)` | `NOT NULL`, `CHECK` matching freeze reason catalog | `'damaged_rack_safety_hazard'`, `'quality_contamination_hold'`, `'inventory_discrepancy_cycle_count'`, `'blocked_access_maintenance'`, `'short_pick_discrepancy'`, `'other'` |
| `note` | `TEXT` | `NULL`, `CHECK (note IS NULL OR char_length(btrim(note)) <= 500)`; required when `reason_code = 'other'` | Bounded operator/supervisor note |
| `is_active` | `BOOLEAN` | `NOT NULL DEFAULT TRUE` | `TRUE` while hold keeps `Bin` frozen |
| `placed_by_user_id` | `UUID` | `NULL`, `FK -> users(id) ON DELETE SET NULL` | Actor who placed hold |
| `placed_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Hold placement timestamp |
| `released_by_user_id` | `UUID` | `NULL`, `FK -> users(id) ON DELETE SET NULL` | Actor who released hold (`NULL` while `is_active = TRUE`) |
| `released_at` | `TIMESTAMPTZ` | `NULL` | Non-null iff `is_active = FALSE` |
| `release_reason_code` | `VARCHAR(48)` | `NULL`, `CHECK` matching unblock reason catalog | `'issue_resolved_repaired'`, `'count_audit_verified'`, `'freeze_placed_in_error'`, `'cycle_count_cancelled'`, `'other'` |
| `release_note` | `TEXT` | `NULL`, `CHECK (release_note IS NULL OR char_length(btrim(release_note)) <= 500)`; required when `release_reason_code = 'other'` | Bounded release explanation |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Creation timestamp |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Last mutation timestamp |

**Aggregate root:** `bins` (`topology`).
**Access patterns:** Active hold lookup & auto-unfreeze recompute per `Bin` → `idx_bin_freeze_holds_warehouse_bin_active` on `(warehouse_id, bin_id, is_active, hold_origin)`; single active `manual` hold guard → `uq_bin_freeze_holds_active_manual_per_bin` partial unique index; actor FK indexes → `idx_bin_freeze_holds_placed_by`, `idx_bin_freeze_holds_released_by`.
**Constraints:** `UNIQUE (warehouse_id, id)`; partial `UNIQUE (warehouse_id, bin_id) WHERE hold_origin = 'manual' AND is_active = TRUE`; `CHECK` pairing `is_active = FALSE` with `released_at IS NOT NULL AND release_reason_code IS NOT NULL`.

---

### `warehouse_tasks` — audit extensions (`tasks` module — ADR-0003)

Existing root table extended in place (non-breaking additive columns + widened `CHECK` constraints) to support campaign-launched recounts, rejected `attempt + 1` recounts, `claim_token` draft invalidation, and `stalled_recount` reclaim reason.

| Column (new / altered) | Type | Constraints | Notes |
|---|---|---|---|
| `source_origin` (widened) | `VARCHAR(32)` | `NOT NULL`, `CHECK` for `blind_recount`: `IN ('short_pick_freeze', 'cycle_count_campaign', 'recount_rejection')` | Previously restricted strictly to `'short_pick_freeze'` |
| `claim_token` (new) | `UUID` | `NULL` | App-generated UUIDv7 rotated on every claim and supervisor reclaim; required (`NOT NULL`) when `task_type = 'blind_recount' AND status = 'in_progress'` |
| `attempt_number` (new) | `INTEGER` | `NOT NULL DEFAULT 1`, `CHECK (attempt_number >= 1)` | Incremented on `Discrepancy Adjustment` rejection (`attempt + 1`); `>= 2` when `source_origin = 'recount_rejection'` |
| `prior_auditor_user_id` (new) | `UUID` | `NULL`, `FK -> users(id) ON DELETE RESTRICT` | Required (`NOT NULL`) when `source_origin = 'recount_rejection'` for dynamic Claim-time self-claim exclusion (ADR-0006) |
| `last_reclaim_reason_code` (widened) | `VARCHAR(32)` | `NULL`, `CHECK IN ('worker_off_shift', 'lost_device', 'role_changed', 'stalled_cart', 'stalled_recount', 'other')` | Adds `'stalled_recount'` alongside existing task reclaim codes |

**Aggregate root:** `warehouse_tasks` (`tasks`, existing root).
**Access patterns:** Existing `uq_warehouse_tasks_open_blind_recount_per_bin` and `uq_warehouse_tasks_single_active_per_worker` remain authoritative; new FK index `idx_warehouse_tasks_prior_auditor_user` on `(prior_auditor_user_id) WHERE prior_auditor_user_id IS NOT NULL`.
**Constraints:** `chk_warehouse_tasks_source_origin_ref` widened; `chk_warehouse_tasks_attempt_number_positive`; `chk_warehouse_tasks_recount_rejection_attempt`; `chk_warehouse_tasks_in_progress_blind_recount_token`; `chk_warehouse_tasks_reclaim_reason_code` widened.

---

### `cycle_count_campaigns` (`audit` module — ADR-0003, ADR-0005)

Manual cycle-count batch header launched by `Warehouse Manager / Supervisor` or `WMS Operator / Dispatcher` targeting selected `Storage` `Bin`s, a `Storage` `Zone` / aisle range, or a `SKU` union (`on_hand > 0`), capped at `100` `Storage` `Bin`s per launch.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PRIMARY KEY` | App-generated UUIDv7 |
| `warehouse_id` | `UUID` | `NOT NULL`, `FK -> warehouses(id) ON DELETE CASCADE` | Tenant boundary |
| `title` | `VARCHAR(120)` | `NOT NULL`, `CHECK (char_length(btrim(title)) BETWEEN 1 AND 120)` | Redacted for `Inventory Auditor` when `is_sku_scoped = TRUE` |
| `selection_mode` | `VARCHAR(24)` | `NOT NULL`, `CHECK IN ('bins', 'zone_range', 'sku_union')` | Launch target strategy |
| `is_sku_scoped` | `BOOLEAN` | `NOT NULL DEFAULT FALSE` | Must equal `(selection_mode = 'sku_union')`; drives server-side redaction |
| `target_zone_id` | `UUID` | `NULL`, composite `FK (warehouse_id, target_zone_id) -> zones(warehouse_id, id) ON DELETE RESTRICT` | Required for `zone_range`, `NULL` otherwise |
| `target_aisle_from` | `VARCHAR(4)` | `NULL`, `CHECK` matching `^[A-Z0-9]{1,4}$` | Optional lower aisle bound for `zone_range` |
| `target_aisle_to` | `VARCHAR(4)` | `NULL`, `CHECK` matching `^[A-Z0-9]{1,4}$` | Optional upper aisle bound for `zone_range` |
| `target_sku_ids` | `UUID[]` | `NOT NULL DEFAULT '{}'::UUID[]` | Non-empty for `sku_union`, empty otherwise; never returned to `Inventory Auditor` |
| `status` | `VARCHAR(24)` | `NOT NULL DEFAULT 'in_progress'`, `CHECK IN ('in_progress', 'completed', 'cancelled')` | `cancelled` if all bins cancelled; `completed` if remaining bins settle |
| `total_bins_count` | `INTEGER` | `NOT NULL`, `CHECK (total_bins_count BETWEEN 1 AND 100)` | Enforces 100-bin per-launch cap |
| `completed_bins_count` | `INTEGER` | `NOT NULL DEFAULT 0`, `CHECK (completed_bins_count >= 0)` | Settled `Bin` count |
| `cancelled_bins_count` | `INTEGER` | `NOT NULL DEFAULT 0`, `CHECK (cancelled_bins_count >= 0)` | Cancelled/detached `Bin` count (`completed + cancelled <= total`) |
| `created_by_user_id` | `UUID` | `NOT NULL`, `FK -> users(id) ON DELETE RESTRICT` | Campaign launcher |
| `completed_at` | `TIMESTAMPTZ` | `NULL` | Non-null iff `status = 'completed'` |
| `cancelled_at` | `TIMESTAMPTZ` | `NULL` | Non-null iff `status = 'cancelled'` |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Launch timestamp |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Last status/counter update |

**Aggregate root:** `cycle_count_campaigns` (root).
**Access patterns:** Campaign directory list & filter (`SCR-01`, Flow US-06) → `idx_cycle_count_campaigns_warehouse_status_created` on `(warehouse_id, status, created_at DESC, id DESC)`; FK indexes → `idx_cycle_count_campaigns_warehouse_target_zone`, `idx_cycle_count_campaigns_created_by`.
**Constraints:** `UNIQUE (warehouse_id, id)`; `CHECK (is_sku_scoped = (selection_mode = 'sku_union'))`; `CHECK (completed_bins_count + cancelled_bins_count <= total_bins_count)`; `CHECK` matching status timestamps and selection-mode shape.

---

### `cycle_count_campaign_bins` (`audit` module — ADR-0003)

Join rows linking a `Cycle Count Campaign` to each targeted `Storage` `Bin` and its active `Blind Recount Task` or `Pending Review` `Discrepancy Adjustment` (supporting overlap linking and detach-only cancellation).

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PRIMARY KEY` | App-generated UUIDv7 |
| `warehouse_id` | `UUID` | `NOT NULL`, `FK -> warehouses(id) ON DELETE CASCADE` | Tenant boundary |
| `campaign_id` | `UUID` | `NOT NULL`, composite `FK (warehouse_id, campaign_id) -> cycle_count_campaigns(warehouse_id, id) ON DELETE CASCADE` | Owning campaign |
| `bin_id` | `UUID` | `NOT NULL`, composite `FK (warehouse_id, bin_id) -> bins(warehouse_id, id) ON DELETE RESTRICT` | Targeted `Storage` `Bin` |
| `link_status` | `VARCHAR(24)` | `NOT NULL DEFAULT 'active'`, `CHECK IN ('active', 'completed', 'cancelled', 'detached')` | `detached` when cancelling a shared link without cancelling the underlying task |
| `warehouse_task_id` | `UUID` | `NULL`, composite `FK (warehouse_id, warehouse_task_id) -> warehouse_tasks(warehouse_id, id) ON DELETE RESTRICT` | Active or settled `Blind Recount Task` |
| `discrepancy_adjustment_id` | `UUID` | `NULL`, composite `FK (warehouse_id, discrepancy_adjustment_id) -> discrepancy_adjustments(warehouse_id, id) ON DELETE RESTRICT` | Linked `Pending Review` or settled `Discrepancy Adjustment` |
| `is_shared_link` | `BOOLEAN` | `NOT NULL DEFAULT FALSE` | `TRUE` when linked to a pre-existing `Short-Pick` or other campaign's task/adjustment |
| `had_allocated_warning` | `BOOLEAN` | `NOT NULL DEFAULT FALSE` | Captures launch-time `allocated > 0` advisory |
| `had_expected_warning` | `BOOLEAN` | `NOT NULL DEFAULT FALSE` | Captures launch-time `expected > 0` advisory |
| `settled_at` | `TIMESTAMPTZ` | `NULL` | Populated when `link_status = 'completed'` |
| `cancelled_by_user_id` | `UUID` | `NULL`, `FK -> users(id) ON DELETE RESTRICT` | Populated when `link_status IN ('cancelled', 'detached')` |
| `cancelled_at` | `TIMESTAMPTZ` | `NULL` | Populated when `link_status IN ('cancelled', 'detached')` |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Creation timestamp |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Last status transition |

**Aggregate root:** `cycle_count_campaigns`.
**Access patterns:** Campaign progress detail (`SCR-01`) → `idx_cycle_count_campaign_bins_warehouse_campaign_status`; campaign advancement on task close or adjustment approval (Flows US-02, US-03) → `idx_cycle_count_campaign_bins_warehouse_task`, `idx_cycle_count_campaign_bins_warehouse_adjustment`; Bin overlap check (Flow US-01) → `idx_cycle_count_campaign_bins_warehouse_bin`; FK index → `idx_cycle_count_campaign_bins_cancelled_by`.
**Constraints:** `UNIQUE (warehouse_id, id)`; `UNIQUE (warehouse_id, campaign_id, bin_id)`; `CHECK` requiring at least one of `warehouse_task_id` or `discrepancy_adjustment_id` when `link_status = 'active'`.

---

### `discrepancy_adjustments` (`audit` module — ADR-0004, ADR-0005, ADR-0006)

Whole-`Bin` supervisor review header created when a blind count submission has any non-zero variance (even ±1 `Base UoM`) or any `Unmatched Finding`. Enforces at most one `pending_review` adjustment per `Bin` and records immutable settlement/rejection metadata and audit badges.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PRIMARY KEY` | App-generated UUIDv7 |
| `warehouse_id` | `UUID` | `NOT NULL`, `FK -> warehouses(id) ON DELETE CASCADE` | Tenant boundary |
| `bin_id` | `UUID` | `NOT NULL`, composite `FK (warehouse_id, bin_id) -> bins(warehouse_id, id) ON DELETE RESTRICT` | Audited `Storage` `Bin` |
| `warehouse_task_id` | `UUID` | `NOT NULL`, composite `FK (warehouse_id, warehouse_task_id) -> warehouse_tasks(warehouse_id, id) ON DELETE RESTRICT` | Source `Blind Recount Task` (`UNIQUE (warehouse_id, warehouse_task_id)`) |
| `attempt_number` | `INTEGER` | `NOT NULL`, `CHECK (attempt_number >= 1)` | Mirrors source task's `attempt_number` |
| `status` | `VARCHAR(24)` | `NOT NULL DEFAULT 'pending_review'`, `CHECK IN ('pending_review', 'approved', 'rejected')` | Single-winner terminal state |
| `counted_by_user_id` | `UUID` | `NOT NULL`, `FK -> users(id) ON DELETE RESTRICT` | `Account Holder` who submitted the count (used for SoD) |
| `counted_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Count submission timestamp |
| `confirmed_empty_bin` | `BOOLEAN` | `NOT NULL DEFAULT FALSE` | True if auditor submitted 0 lines via empty-`Bin` confirmation |
| `prior_balance_viewed_flag` | `BOOLEAN` | `NOT NULL DEFAULT FALSE` | Stamps *"expected stock may have been viewed"* badge |
| `prior_balance_viewed_at` | `TIMESTAMPTZ` | `NULL` | Snapshot of `audit_balance_view_logs.last_viewed_at` if within lookback window |
| `same_auditor_recount_badge` | `BOOLEAN` | `NOT NULL DEFAULT FALSE` | True when sole auditor or Sandbox auditor claimed `attempt + 1` |
| `default_quarantine_bin_id` | `UUID` | `NULL`, composite `FK (warehouse_id, default_quarantine_bin_id) -> bins(warehouse_id, id) ON DELETE RESTRICT` | Adjustment-level default `Quarantine` `Bin` used on approval |
| `resolved_by_user_id` | `UUID` | `NULL`, `FK -> users(id) ON DELETE RESTRICT` | Approving or rejecting `Warehouse Manager / Supervisor` |
| `resolved_at` | `TIMESTAMPTZ` | `NULL` | Resolution timestamp |
| `approval_reason_code` | `VARCHAR(32)` | `NULL`, `CHECK (approval_reason_code IS NULL OR approval_reason_code = 'cycle_count_variance')` | Automatically stamped `'cycle_count_variance'` when `status = 'approved'` |
| `self_approval_badge` | `VARCHAR(32)` | `NULL`, `CHECK IN ('sole_supervisor_self_approved', 'sandbox_self_approved')` | Permanent audit badge when `counted_by_user_id = resolved_by_user_id` |
| `self_approval_reason_code` | `VARCHAR(48)` | `NULL`, `CHECK IN ('sole_active_supervisor_override', 'emergency_stock_release', 'other')` | Required when `self_approval_badge = 'sole_supervisor_self_approved'` |
| `self_approval_explanation` | `TEXT` | `NULL`, `CHECK` `<= 500`; required non-empty for `sole_supervisor_self_approved` | Mandatory explanation for sole-supervisor override in `Custom Warehouse` |
| `rejection_reason_code` | `VARCHAR(32)` | `NULL`, `CHECK IN ('count_suspected_error', 'unmatched_finding_typo', 'bin_condition_changed', 'partial_shelf_missed', 'other')` | Mandatory when `status = 'rejected'` |
| `rejection_reason_explanation` | `TEXT` | `NULL`, `CHECK` `<= 500`; required non-empty when `rejection_reason_code = 'other'` | Optional note (mandatory for `'other'`) |
| `next_recount_task_id` | `UUID` | `NULL`, composite `FK (warehouse_id, next_recount_task_id) -> warehouse_tasks(warehouse_id, id) ON DELETE RESTRICT` | Mandatory `attempt + 1` `Blind Recount Task` created on `rejected` |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Creation timestamp |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Resolution update timestamp |

**Aggregate root:** `discrepancy_adjustments` (root).
**Access patterns:** Single pending adjustment per `Bin` + overlap/unblock guard (Flows US-01, US-04) → `uq_discrepancy_adjustments_pending_per_bin` on `(warehouse_id, bin_id) WHERE status = 'pending_review'`; review queue & history browse (`SCR-05`, Flow US-06) → `idx_discrepancy_adjustments_warehouse_status_created` on `(warehouse_id, status, created_at DESC, id DESC)`; FK indexes on `counted_by_user_id`, `resolved_by_user_id`, `default_quarantine_bin_id`, `next_recount_task_id`.
**Constraints:** `UNIQUE (warehouse_id, id)`; `UNIQUE (warehouse_id, warehouse_task_id)`; partial `UNIQUE (warehouse_id, bin_id) WHERE status = 'pending_review'`; strict state-shape `CHECK` constraints for `pending_review` / `approved` / `rejected` and sole-supervisor override fields.

---

### `discrepancy_adjustment_lines` (`audit` module — ADR-0004, ADR-0005)

Per-`(SKU, Batch, Quality Status)` baseline-vs-counted snapshot rows inside one whole-`Bin` `Discrepancy Adjustment`. Omitted expected tuples are stored explicitly with `counted_quantity = 0`. Redacted in full for active `Inventory Auditor` sessions (who see only their own raw count lines).

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PRIMARY KEY` | App-generated UUIDv7 |
| `warehouse_id` | `UUID` | `NOT NULL`, `FK -> warehouses(id) ON DELETE CASCADE` | Tenant boundary |
| `discrepancy_adjustment_id` | `UUID` | `NOT NULL`, composite `FK -> discrepancy_adjustments(warehouse_id, id) ON DELETE CASCADE` | Owning whole-`Bin` adjustment |
| `sku_id` | `UUID` | `NOT NULL`, composite `FK (warehouse_id, sku_id) -> skus(warehouse_id, id) ON DELETE RESTRICT` | Catalog `SKU` |
| `batch_id` | `UUID` | `NULL`, composite `FK (warehouse_id, batch_id) -> batches(warehouse_id, id) ON DELETE RESTRICT` | Nullable for non-batch-tracked `SKU` |
| `quality_status` | `VARCHAR(16)` | `NOT NULL`, `CHECK IN ('good', 'defect', 'quarantine')` | Quality bucket |
| `expected_quantity` | `INTEGER` | `NOT NULL`, `CHECK (expected_quantity >= 0)` | Live `Stock Quant` `on_hand` baseline at submission |
| `counted_quantity` | `INTEGER` | `NOT NULL`, `CHECK (counted_quantity >= 0)` | Auditor's counted integer `Base UoM` (`0` for omitted tuples) |
| `variance_quantity` | `INTEGER` | `NOT NULL`, `CHECK (variance_quantity = counted_quantity - expected_quantity)` | Signed variance (`0` for matched lines) |
| `outcome_tag` | `VARCHAR(24)` | `NOT NULL`, `CHECK IN ('matched', 'shorted', 'missing_in_full', 'surplus')` | Redacted for `Inventory Auditor` |
| `target_quarantine_bin_id` | `UUID` | `NULL`, composite `FK (warehouse_id, target_quarantine_bin_id) -> bins(warehouse_id, id) ON DELETE RESTRICT` | Optional per-row `Quarantine` `Bin` override for expired/`Batch Hold` surplus |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Snapshot timestamp |

**Aggregate root:** `discrepancy_adjustments`.
**Access patterns:** Load whole-`Bin` review lines (`SCR-06`, Flow US-03) → `idx_discrepancy_adjustment_lines_warehouse_adjustment`; FK indexes on `(warehouse_id, sku_id)`, `(warehouse_id, batch_id)`, `(warehouse_id, target_quarantine_bin_id)`.
**Constraints:** `UNIQUE NULLS NOT DISTINCT (warehouse_id, discrepancy_adjustment_id, sku_id, batch_id, quality_status)` (matching `stock_quants`); `CHECK` enforcing exact `variance_quantity` and `outcome_tag` consistency.

---

### `unmatched_findings` (`audit` module — ADR-0004)

Exception rows logged during blind counting (`defect_in_storage`, `quarantine_in_storage`, `unknown_batch`, `inactive_or_unlisted_sku`) that block zero-variance auto-close and support inline supervisor catalog re-linking before whole-`Bin` approval.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PRIMARY KEY` | App-generated UUIDv7 |
| `warehouse_id` | `UUID` | `NOT NULL`, `FK -> warehouses(id) ON DELETE CASCADE` | Tenant boundary |
| `discrepancy_adjustment_id` | `UUID` | `NOT NULL`, composite `FK -> discrepancy_adjustments(warehouse_id, id) ON DELETE CASCADE` | Owning whole-`Bin` adjustment |
| `finding_kind` | `VARCHAR(32)` | `NOT NULL`, `CHECK IN ('defect_in_storage', 'quarantine_in_storage', 'unknown_batch', 'inactive_or_unlisted_sku')` | Exception classification |
| `scanned_sku_code` | `VARCHAR(120)` | `NULL`, `CHECK (scanned_sku_code IS NULL OR char_length(btrim(scanned_sku_code)) BETWEEN 1 AND 120)` | Raw barcode/SKU code captured at shelf |
| `scanned_batch_code` | `VARCHAR(120)` | `NULL`, `CHECK (scanned_batch_code IS NULL OR char_length(btrim(scanned_batch_code)) BETWEEN 1 AND 120)` | Raw batch code captured at shelf |
| `quantity` | `INTEGER` | `NOT NULL`, `CHECK (quantity >= 1)` | Integer `Base UoM` found |
| `note` | `TEXT` | `NULL`, `CHECK (note IS NULL OR char_length(btrim(note)) <= 500)` | Auditor observation (escaped on render) |
| `linked_sku_id` | `UUID` | `NULL`, composite `FK (warehouse_id, linked_sku_id) -> skus(warehouse_id, id) ON DELETE RESTRICT` | Pre-linked if known SKU, or set by supervisor re-link |
| `linked_batch_id` | `UUID` | `NULL`, composite `FK (warehouse_id, linked_batch_id) -> batches(warehouse_id, id) ON DELETE RESTRICT` | Pre-linked if known Batch, or set by supervisor re-link |
| `relinked_by_user_id` | `UUID` | `NULL`, `FK -> users(id) ON DELETE RESTRICT` | Supervisor who re-linked newly registered/activated catalog item |
| `relinked_at` | `TIMESTAMPTZ` | `NULL` | Re-link timestamp |
| `target_quarantine_bin_id` | `UUID` | `NULL`, composite `FK (warehouse_id, target_quarantine_bin_id) -> bins(warehouse_id, id) ON DELETE RESTRICT` | Optional per-row `Quarantine` `Bin` override |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Capture timestamp |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Re-link update timestamp |

**Aggregate root:** `discrepancy_adjustments`.
**Access patterns:** Load findings for whole-`Bin` review & re-link (`SCR-06`, Flow US-03) → `idx_unmatched_findings_warehouse_adjustment`; FK indexes on `(warehouse_id, linked_sku_id)`, `(warehouse_id, linked_batch_id)`, `(relinked_by_user_id)`, `(warehouse_id, target_quarantine_bin_id)`.
**Constraints:** `UNIQUE (warehouse_id, id)`; `CHECK` pairing `relinked_by_user_id` and `relinked_at`; `CHECK` ensuring `scanned_sku_code IS NOT NULL OR linked_sku_id IS NOT NULL`.

---

### `audit_balance_view_logs` (`audit` module — ADR-0005)

Coarse per-`(warehouse_id, user_id)` timestamp ledger upserted on non-redacted balance-bearing views (never on redacted `Inventory Auditor` routes) to stamp *"expected stock may have been viewed"* on blind counts submitted within the 24-hour default lookback window.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `warehouse_id` | `UUID` | `NOT NULL`, `FK -> warehouses(id) ON DELETE CASCADE` | Composite PK part 1 |
| `user_id` | `UUID` | `NOT NULL`, `FK -> users(id) ON DELETE CASCADE` | Composite PK part 2 (`Account Holder`) |
| `last_viewed_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Upserted on non-redacted balance view |

**Aggregate root:** `audit_balance_view_logs` (standalone lookup, O(1) rows per member per warehouse).
**Access patterns:** Upsert on non-redacted balance view & lookup on blind count submit (Flows US-02, US-05) → `PRIMARY KEY (warehouse_id, user_id)`; FK index `idx_audit_balance_view_logs_user_id` on `(user_id)`.
**Constraints:** `PRIMARY KEY (warehouse_id, user_id)`.

## Indexes

| Index | Columns | Query it serves |
|---|---|---|
| `uq_bin_freeze_holds_active_manual_per_bin` | `(warehouse_id, bin_id) WHERE hold_origin = 'manual' AND is_active = TRUE` | Enforces at most one active `manual` `Freeze Hold` per `Bin` (Flow US-04, AC-09) |
| `idx_bin_freeze_holds_warehouse_bin_active` | `(warehouse_id, bin_id, is_active, hold_origin)` | Checks active holds, releases `cycle_count`/`short_pick` only, and recomputes `bins.is_frozen` (Flows US-01..US-04) |
| `idx_bin_freeze_holds_placed_by` | `(placed_by_user_id) WHERE placed_by_user_id IS NOT NULL` | FK index on `placed_by_user_id -> users(id)` |
| `idx_bin_freeze_holds_released_by` | `(released_by_user_id) WHERE released_by_user_id IS NOT NULL` | FK index on `released_by_user_id -> users(id)` |
| `idx_warehouse_tasks_prior_auditor_user` | `(prior_auditor_user_id) WHERE prior_auditor_user_id IS NOT NULL` | FK index on `prior_auditor_user_id -> users(id)` (Flow US-02 Claim-time exclusion) |
| `idx_cycle_count_campaigns_warehouse_status_created` | `(warehouse_id, status, created_at DESC, id DESC)` | Cursor-paginated campaign directory browse & status filter (`SCR-01`, Flow US-06) |
| `idx_cycle_count_campaigns_warehouse_target_zone` | `(warehouse_id, target_zone_id) WHERE target_zone_id IS NOT NULL` | FK index on `(warehouse_id, target_zone_id) -> zones(warehouse_id, id)` |
| `idx_cycle_count_campaigns_created_by` | `(created_by_user_id)` | FK index on `created_by_user_id -> users(id)` |
| `idx_cycle_count_campaign_bins_warehouse_campaign_status` | `(warehouse_id, campaign_id, link_status)` | Campaign detail progress & remaining-bin counts (`SCR-01`, Flow US-01) |
| `idx_cycle_count_campaign_bins_warehouse_bin` | `(warehouse_id, bin_id, link_status)` | FK index on `(warehouse_id, bin_id)` + Bin overlap lookup (Flow US-01) |
| `idx_cycle_count_campaign_bins_warehouse_task` | `(warehouse_id, warehouse_task_id) WHERE warehouse_task_id IS NOT NULL` | FK index + advance/detach linked campaigns when a `Blind Recount Task` closes or cancels (Flows US-01, US-02) |
| `idx_cycle_count_campaign_bins_warehouse_adjustment` | `(warehouse_id, discrepancy_adjustment_id) WHERE discrepancy_adjustment_id IS NOT NULL` | FK index + advance linked campaigns when a `Discrepancy Adjustment` is approved (Flow US-03) |
| `idx_cycle_count_campaign_bins_cancelled_by` | `(cancelled_by_user_id) WHERE cancelled_by_user_id IS NOT NULL` | FK index on `cancelled_by_user_id -> users(id)` |
| `uq_discrepancy_adjustments_pending_per_bin` | `(warehouse_id, bin_id) WHERE status = 'pending_review'` | Guarantees at most one `Pending Review` adjustment per `Bin` + unblock/overlap guard (Flows US-01, US-03, US-04) |
| `idx_discrepancy_adjustments_warehouse_status_created` | `(warehouse_id, status, created_at DESC, id DESC)` | Cursor-paginated supervisor review queue & history browse (`SCR-05`, Flow US-06) |
| `idx_discrepancy_adjustments_warehouse_bin` | `(warehouse_id, bin_id, created_at DESC)` | FK index on `(warehouse_id, bin_id)` + Bin audit history lookup |
| `idx_discrepancy_adjustments_counted_by` | `(counted_by_user_id)` | FK index on `counted_by_user_id -> users(id)` |
| `idx_discrepancy_adjustments_resolved_by` | `(resolved_by_user_id) WHERE resolved_by_user_id IS NOT NULL` | FK index on `resolved_by_user_id -> users(id)` |
| `idx_discrepancy_adjustments_default_quarantine_bin` | `(warehouse_id, default_quarantine_bin_id) WHERE default_quarantine_bin_id IS NOT NULL` | FK index on `(warehouse_id, default_quarantine_bin_id) -> bins(warehouse_id, id)` |
| `idx_discrepancy_adjustments_next_recount_task` | `(warehouse_id, next_recount_task_id) WHERE next_recount_task_id IS NOT NULL` | FK index on `(warehouse_id, next_recount_task_id) -> warehouse_tasks(warehouse_id, id)` |
| `idx_discrepancy_adjustment_lines_warehouse_adjustment` | `(warehouse_id, discrepancy_adjustment_id)` | FK index + load all whole-`Bin` comparison lines for `SCR-06` and approval settlement (Flow US-03) |
| `idx_discrepancy_adjustment_lines_warehouse_sku` | `(warehouse_id, sku_id)` | FK index on `(warehouse_id, sku_id) -> skus(warehouse_id, id)` |
| `idx_discrepancy_adjustment_lines_warehouse_batch` | `(warehouse_id, batch_id) WHERE batch_id IS NOT NULL` | FK index on `(warehouse_id, batch_id) -> batches(warehouse_id, id)` |
| `idx_discrepancy_adjustment_lines_quarantine_bin` | `(warehouse_id, target_quarantine_bin_id) WHERE target_quarantine_bin_id IS NOT NULL` | FK index on `(warehouse_id, target_quarantine_bin_id) -> bins(warehouse_id, id)` |
| `idx_unmatched_findings_warehouse_adjustment` | `(warehouse_id, discrepancy_adjustment_id)` | FK index + load all `Unmatched Finding` rows for `SCR-06` and approval gate (Flow US-03) |
| `idx_unmatched_findings_warehouse_linked_sku` | `(warehouse_id, linked_sku_id) WHERE linked_sku_id IS NOT NULL` | FK index on `(warehouse_id, linked_sku_id) -> skus(warehouse_id, id)` |
| `idx_unmatched_findings_warehouse_linked_batch` | `(warehouse_id, linked_batch_id) WHERE linked_batch_id IS NOT NULL` | FK index on `(warehouse_id, linked_batch_id) -> batches(warehouse_id, id)` |
| `idx_unmatched_findings_relinked_by` | `(relinked_by_user_id) WHERE relinked_by_user_id IS NOT NULL` | FK index on `relinked_by_user_id -> users(id)` |
| `idx_unmatched_findings_quarantine_bin` | `(warehouse_id, target_quarantine_bin_id) WHERE target_quarantine_bin_id IS NOT NULL` | FK index on `(warehouse_id, target_quarantine_bin_id) -> bins(warehouse_id, id)` |
| `idx_audit_balance_view_logs_user_id` | `(user_id)` | FK index on `user_id -> users(id)` |

## Test fixtures

Repo convention: pure TypeScript factory builders (`build*` helpers in unit/integration test suites, never placed in `migrations/`). PII guard: all fixture identities use synthetic `example.test` emails (e.g., `auditor-1@example.test`, `supervisor-1@example.test`, `Test Auditor`).

- `buildBinFreezeHold(overrides?)` — constructs an active or released `bin_freeze_holds` record (`hold_origin: "cycle_count"`, deterministic UUIDv7 IDs).
- `buildCycleCountCampaign(overrides?)` — constructs a `cycle_count_campaigns` header (`selection_mode: "bins"`, `total_bins_count: 1`, `status: "in_progress"`).
- `buildCycleCountCampaignBin(overrides?)` — constructs a `cycle_count_campaign_bins` join row linking a campaign `Bin` to an active `warehouse_task_id` or `discrepancy_adjustment_id`.
- `buildDiscrepancyAdjustment(overrides?)` — constructs a whole-`Bin` `discrepancy_adjustments` record in `pending_review` (with optional `prior_balance_viewed_flag`, `self_approval_badge`, or `rejection_reason_code`).
- `buildDiscrepancyAdjustmentLine(overrides?)` — constructs a matched, shorted, missing-in-full, or surplus `discrepancy_adjustment_lines` snapshot row.
- `buildUnmatchedFinding(overrides?)` — constructs a `defect_in_storage`, `quarantine_in_storage`, `unknown_batch`, or `inactive_or_unlisted_sku` finding row for `SCR-06` re-linking and approval tests.
- `buildAuditBalanceViewLog(overrides?)` — constructs a `(warehouse_id, user_id, last_viewed_at)` record for prior-view lookback tests.
