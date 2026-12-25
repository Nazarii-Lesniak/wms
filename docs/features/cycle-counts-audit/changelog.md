# Changelog — `cycle-counts-audit`

## `cycle-counts-audit` — Blind cycle counts, origin-tagged Freeze Holds & supervisor audit adjustments

**What:** Adds end-to-end physical-to-system inventory accuracy control (`SCR-01`..`SCR-07`) across bilingual (`uk` default, `en`) desktop and mobile surfaces:
- **Manual `Cycle Count Campaign` launches & deduplicated linkage (`SCR-01`, `SCR-02`):** Launch campaigns targeting selected `Storage` `Bin` locations, a `Storage` `Zone`/aisle range, or `Storage` `Bin` locations holding selected `SKU` items (`on_hand > 0`), with active `allocated`/`expected` warnings, a 100-`Bin` cap, deduplicated linking to existing `Blind Recount Task` or `Pending Review` `Discrepancy Adjustment` records, and safe cancellation of `open` campaign-origin counts (detaching shared links without cancelling shared tasks or unrelated holds).
- **Strictly blind full-`Bin` counting (`SCR-03`, `SCR-04`):** Claim `Short-Pick`, campaign, or rejected `attempt + 1` `Blind Recount Task` records from the shared `FOR UPDATE SKIP LOCKED` queue under the single-active-task-per-worker invariant; scan via `USB` keyboard-wedge, mobile camera, or general-catalog 1-tap `Simulate Scan` with live `SKU Packaging` -> `Base UoM` conversion preview; hold drafts strictly client-side in `localStorage` keyed by claim token (zero server writes per scan); require unconditional empty-`Bin` confirmation when zero items are scanned; capture `Unmatched Finding` items (`defect_in_storage`, `quarantine_in_storage`, `unknown_batch`, `inactive_or_unlisted_sku`) with a visible draft list and 44px mobile Remove controls; and auto-close zero-variance counts while releasing only audit/`short_pick` holds.
- **Whole-`Bin` `Discrepancy Adjustment` review & atomic settlement (`SCR-05`, `SCR-06`):** Review matched, shorted, omitted-as-`0`, surplus, swapped-`Batch`, `Batch Hold`/warehouse-local expiry badges, `static`-bin and weight-limit advisory warnings, and *"expected stock may have been viewed"* prior-access notices; re-link newly registered/activated catalog `SKU`/`Batch` records onto `Unmatched Finding` rows before settlement; enforce `Account Holder`-level segregation of duties (with `sandbox self-approved` and sole-active-supervisor `Reason Code` + note exceptions); approve atomically with live `on_hand` drift verification, `on_hand >= allocated` protection, compensating `lost_and_found` `Stock Ledger` entries stamped `cycle_count_variance`, and `Quarantine` Zone routing for damaged/suspect findings and surplus expired/`Batch Hold` lots; or reject with a mandatory `Reason Code` spawning a mandatory `attempt + 1` recount.
- **Stalled recount reclaim & origin-tagged `Freeze Hold` coexistence (`SCR-07`):** Reclaim stalled `in_progress` `Blind Recount Task` records (rotating/invalidating the claim token while preserving active holds), layer independent `manual` supervisor `Freeze Hold` records onto audit-frozen `Bin` locations (blocking duplicate manual holds), block premature full-`Bin` unblock while counts or pending adjustments remain unresolved, and allow manual-only release without clearing audit holds.
- **Server-side blind-count secrecy & cross-context guards:** Redact `SKU`-scoped campaign titles/filters, expected `SKU` lists, `Stock Quant`/`Stock Ledger` balances, outcome tags, and all variance amounts for active `Inventory Auditor` sessions (excluding redacted fields from SQL search/filter predicates), log non-redacted prior balance access per `(warehouse_id, user_id)`, guard role revocation/member removal/voluntary departure on `in_progress` recounts, and pause queue polling when tab hidden or idle > 90 seconds.

**Why:** Delivers Step 8 of the WMS roadmap ([spec](spec.md) §1/§2) to prevent confirmation bias, accidentally unfrozen damaged racks, phantom unscanned lots, self-approved write-offs, and stale double-posted adjustments on the `$0` Vercel + Neon stack. Key architectural decisions:
- [ADR-0001](adr/0001-dual-surface-nextjs-app-router-and-client-draft-terminal.md) — dual-surface Next.js App Router delivery and client-side claim-token draft terminal
- [ADR-0002](adr/0002-origin-tagged-bin-freeze-holds-with-cached-is-frozen.md) — independent origin-tagged `bin_freeze_holds` with atomically cached `bins.is_frozen`
- [ADR-0003](adr/0003-extend-warehouse-tasks-and-link-campaigns-via-join-table.md) — extend `warehouse_tasks` (`blind_recount`) and link campaigns via `cycle_count_campaign_bins`
- [ADR-0004](adr/0004-whole-bin-atomic-discrepancy-settlement-with-on-hand-baseline-check.md) — whole-`Bin` atomic `settleAuditDiscrepancyInTx` with `on_hand`-only baseline check
- [ADR-0005](adr/0005-server-side-auditor-redaction-and-coarse-prior-view-ledger.md) — server-side `Inventory Auditor` redaction and coarse `(warehouse_id, user_id)` prior-view ledger
- [ADR-0006](adr/0006-account-holder-sod-and-dynamic-claim-time-recount-exclusion.md) — `Account Holder`-level SoD and dynamic claim-time `attempt + 1` recount exclusion

**How to use:**
- UI routes: `/{locale}/w/{warehouseId}/audit`, `/audit/campaigns/{campaignId}`, `/audit/recounts`, `/audit/recounts/{taskId}`, `/audit/adjustments`, `/audit/adjustments/{adjustmentId}`, and `/topology/bins/{binId}` (active hold panel).
- REST endpoints (see [openapi.yaml](contracts/openapi.yaml)):
  - `GET/POST /api/w/{warehouseId}/audit/campaigns`, `GET /api/w/{warehouseId}/audit/campaigns/{campaignId}`, and `POST .../bins/{campaignBinId}/cancel`
  - `GET /api/w/{warehouseId}/audit/recounts`, `POST .../{taskId}/claim`, `GET .../{taskId}/simulate-scan-catalog`, `POST .../{taskId}/submit`, and `POST .../{taskId}/reclaim`
  - `GET /api/w/{warehouseId}/audit/adjustments`, `GET .../{adjustmentId}`, `POST .../{adjustmentId}/unmatched-findings/{findingId}/relink`, `POST .../{adjustmentId}/approve`, and `POST .../{adjustmentId}/reject`
  - `GET/POST /api/w/{warehouseId}/audit/bins/{binId}/freeze-holds` and `POST .../{holdId}/release`
  - Audit mutations are also exposed via Next.js Server Actions for in-app screens.

**Operational notes:**
- **Migrations:** Promotes 8 paired transactional raw SQL migrations (`0043`–`0050`) into `migrations/` (no `stock_ledger_entries` DDL changes required):
  - `0043_create_bin_freeze_holds`
  - `0044_alter_warehouse_tasks_for_audit`
  - `0045_create_cycle_count_campaigns`
  - `0046_create_discrepancy_adjustments`
  - `0047_create_cycle_count_campaign_bins`
  - `0048_create_discrepancy_adjustment_lines`
  - `0049_create_unmatched_findings`
  - `0050_create_audit_balance_view_logs`
  Run `pnpm db:migrate` on deploy.
- **Feature flag / config:** None. Production runtime requires `BETTER_AUTH_SECRET` (≥ 32 characters) as enforced by Better Auth fail-closed guard.
- **Rollback:** Run `pnpm db:rollback` to revert `0050` down to `0043` in reverse order and revert the deploy.

**Acceptance criteria delivered:** `AC-01`..`AC-13` (1 non-blocking Stage-2 follow-up `F-20` deferred post-MVP in [spec.md](spec.md) §8). Final clean-context review verdict: `PASS` ([review-2026-12-25-pass4.md](_review/review-2026-12-25-pass4.md)).
