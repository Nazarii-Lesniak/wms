---
feature: cycle-counts-audit
date: 2026-12-25
pass: 2
base_commit: dd8bd37
head_commit: 8017d20
full_base_commit: 7a50977
feature_size: M
route: standard
gate: CHANGES REQUESTED
---

# Code Review (Pass 2) — `cycle-counts-audit` (2026-12-25)

## Scope

- **Branch:** `feat/cycle-counts-audit`
- **Re-review diff range:** `dd8bd37..8017d20` (4 fix commits: `e7db772`, `c1c989f`, `398241f`, `8017d20`)
- **Diff stat (Pass 2):** 34 files changed, 1,660 insertions(+), 268 deletions(-)
- **Full feature diff range:** `7a50977..8017d20` (155 files changed, 17,514 insertions(+), 251 deletions(-))
- **Reviewers:** 2 independent clean-context passes (Backend & Contract Re-Reviewer, UI/i18n/E2E Re-Reviewer)

## Pass 1 Finding Verification (`F-01`–`F-12`)

- **Backend & Contracts (`REVIEW_CLEAN`):** `F-01`, `F-02`, `F-03`, `F-04`, `F-05`, `F-11`, `F-12` — **7/7 RESOLVED** with matching unit tests and zero regressions.
- **UI, i18n & E2E:** `F-10` (UI `DataTable` + mobile cards + per-row overrides) — **RESOLVED**; partial gaps remain on `F-06`, `F-07`, `F-08`, `F-09` plus 1 newly surfaced Stage-1 wiring gap (`F-16`).

## Findings & Resolutions

- **[F-13] [stage-1] `CampaignDetailClient` passes synthetic `holds` to `FreezeHoldDialog`, breaking manual-hold visibility and release** — `src/modules/audit/presentation/campaign-detail-client.tsx:163-185` (`src/app/[locale]/w/[warehouseId]/audit/campaigns/[campaignId]/page.tsx:19-44`); AC: `AC-09`, `AC-10`; problem: `CampaignDetailClient` builds a synthetic `cycle_count`-only `holds` array instead of loading real `bin_freeze_holds`, so active manual holds cannot be seen or released from `SCR-01` campaign detail; suggested: load real active holds per bin in `AuditCampaignDetailPage` via `listBinFreezeHolds` and pass them into `CampaignDetailClient` -> `FreezeHoldDialog` — **Resolution: Fix now**
- **[F-14] [stage-1] `BlindCountTerminalClient` `SKU Packaging` selector has no data at runtime (`listSimulateScanCatalog` omits `packagings`)** — `src/modules/audit/infrastructure/audit-query-repository.ts:690-750` (`src/app/[locale]/w/[warehouseId]/audit/recounts/[taskId]/page.tsx:73`, `src/modules/audit/presentation/blind-count-terminal-client.tsx:177-182,380-391`); AC: `AC-03`; problem: `listSimulateScanCatalog` queries only `skus` and never joins/attaches active `skuPackagings`, so the `SKU Packaging` dropdown only ever renders `Base UoM (×1)` at runtime; suggested: load active `skuPackagings` (`id`, `name`, `baseUomMultiplier`) in `listSimulateScanCatalog` so packaging selection and live `Base UoM` conversion preview work at runtime — **Resolution: Fix now**
- **[F-15] [stage-1] E2E suite never exercises `SCR-06` (`AdjustmentReviewClient`) and uses a vacuous auditor-secrecy network assertion** — `tests/e2e/cycle-counts-audit.spec.ts:164-200`; AC: `AC-04`, `AC-06`, `AC-11`; problem: empty-bin submission auto-closes with zero variance so `SCR-06` is never visited, and the `/api/w/.../audit` response listener captures `0` responses because pages use SSR + Server Actions; suggested: submit a variance/unmatched finding to create a `Pending Review` adjustment, visit and exercise `SCR-06`, and assert auditor secrecy against rendered DOM plus real `/api/w/${warehouseId}/audit/...` responses (`expect(auditorApiResponses.length).toBeGreaterThan(0)`) — **Resolution: Fix now**
- **[F-16] [stage-1] `staticBinWarning` and `weightLimitWarning` advisories are never populated by `getDiscrepancyAdjustment`** — `src/modules/audit/infrastructure/audit-query-repository.ts:274-300` (`src/modules/audit/application/queries.ts:183-220`, `src/modules/audit/presentation/adjustment-review-client.tsx:272-277`); AC: `AC-06`, `AC-07`; problem: `AdjustmentReviewClient` renders advisory banners when `detail.staticBinWarning` or `detail.weightLimitWarning` is true, but `getDiscrepancyAdjustment` never computes or returns those flags; suggested: compute `staticBinWarning` and `weightLimitWarning` in `getDiscrepancyAdjustment` for non-auditor roles via the topology advisory port and include them in the returned detail DTO — **Resolution: Fix now**
- **[F-17] [stage-2] Hardcoded English validation errors and raw enum strings remain in audit presentation components** — `src/modules/audit/presentation/freeze-hold-dialog.tsx:44,70`, `src/modules/audit/presentation/launch-campaign-dialog.tsx:38,43,46,49,52`, `src/modules/audit/presentation/reclaim-recount-dialog.tsx:25`, `src/modules/audit/presentation/blind-count-terminal-client.tsx:66,70,87,246`, `src/modules/audit/presentation/adjustment-review-client.tsx:66,299,338`, `src/modules/audit/presentation/campaign-detail-client.tsx:115`; AC: `AC-11`; problem: client payload builders return hardcoded English strings rendered directly into error alerts in `uk` locale, and `bin.linkStatus` / `line.qualityStatus` render raw enum identifiers without `t(...)`; suggested: localize all client validation errors and `linkStatus`/`qualityStatus` labels via `messages/uk.json` and `messages/en.json` — **Resolution: Fix now**

## Gate Verdict

**`CHANGES REQUESTED`** — 5 findings (4 Stage-1, 1 Stage-2) marked **Fix now**; 0 deferred; 0 dismissed. Return to `/sdd:implement cycle-counts-audit` to resolve `F-13`–`F-17` through the TDD loop, then re-review the changed surface.
