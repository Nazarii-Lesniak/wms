---
feature: cycle-counts-audit
date: 2026-12-25
pass: 3
base_commit: cfaf06c
head_commit: ed43d3e
full_base_commit: 7a50977
feature_size: M
route: standard
gate: CHANGES REQUESTED
---

# Code Review (Pass 3) — `cycle-counts-audit` (2026-12-25)

## Scope

- **Branch:** `feat/cycle-counts-audit`
- **Re-review diff range:** `cfaf06c..ed43d3e` (4 fix commits: `305abc2`, `a7132bb`, `c371eac`, `ed43d3e`)
- **Diff stat (Pass 3):** 16 files changed, 474 insertions(+), 56 deletions(-)
- **Full feature diff range:** `7a50977..ed43d3e` (157 files changed, 17,970 insertions(+), 251 deletions(-))
- **Reviewer:** 1 independent clean-context pass (Pass 3 Clean-Context Reviewer)

## Pass 2 Finding Verification (`F-13`–`F-17`)

- **F-14 (`AC-03`):** **RESOLVED** — `listSimulateScanCatalog` loads active `skuPackaging` rows scoped by `warehouseId`, `skuIds`, `isActive = true` and attaches them via `attachPackagingsToSimulateScanCatalog`.
- **F-16 (`AC-06`, `AC-07`):** **RESOLVED** — `getDiscrepancyAdjustment` evaluates `staticBinWarning` and `weightLimitWarning` inside a transaction for non-auditor roles only, preserving auditor secrecy.
- **F-17 (`AC-11`):** **RESOLVED** — 1:1 `uk`/`en` key parity across `messages/en.json` and `messages/uk.json`; all 6 modified presentation components localize client validation errors and enum labels via `t(...)`.
- **F-13 (`AC-09`, `AC-10`):** **OPEN (`F-18`)** — `listBinFreezeHolds` adapter in `service.ts` fails to unwrap `res.value.holds`.
- **F-15 (`AC-04`, `AC-06`, `AC-11`):** **OPEN (`F-19`)** — `BlindCountTerminalClient` never renders `unmatchedFindings` in JSX, breaking draft visibility and the E2E assertion.

## Findings & Resolutions

- **[F-18] [stage-1] `listBinFreezeHolds` returns an unwrapped `BinFreezeHoldsResponse` object instead of its `holds` array, crashing `AuditCampaignDetailPage` at runtime** — `src/modules/audit/service.ts:220-223` (`src/app/[locale]/w/[warehouseId]/audit/campaigns/[campaignId]/page.tsx:54-61`); AC: `AC-09`, `AC-10`; problem: `listTopologyBinFreezeHolds` returns `Result<{ binId, isFrozen, activeRecountTaskId, pendingAdjustmentId, holds }, AppError>` (`src/modules/topology/application/soft-freeze-use-cases.ts:569-575`), but `src/modules/audit/service.ts:222` casts `res.value as unknown as readonly Record<string, unknown>[]` without accessing `.holds`, causing `(holdsResult.value as ...).map(...)` in `AuditCampaignDetailPage` (and `.filter(...)` in `audit.integration.test.ts:283` and `GET /api/w/[warehouseId]/audit/bins/[binId]/freeze-holds`) to receive a non-array object and throw `TypeError: holdsResult.value.map is not a function` whenever a `warehouse_manager` opens a campaign detail page with bins; suggested: return `res.ok ? (res.value.holds as unknown as readonly Record<string, unknown>[]) : []` in `src/modules/audit/service.ts:222`, tighten the return type of `listBinFreezeHolds` to a typed hold array instead of `Record<string, unknown>[]`, and add a unit test covering the `service.ts` adapter against a `BinFreezeHoldsResponse` object — **Resolution: Fix now**
- **[F-19] [stage-1] `BlindCountTerminalClient` never renders logged `unmatchedFindings`, breaking the new E2E assertion and leaving auditors without draft feedback on `SCR-04`** — `src/modules/audit/presentation/blind-count-terminal-client.tsx:267-268,450-507` (`tests/e2e/cycle-counts-audit.spec.ts:193-195`); AC: `AC-04`, `AC-06`; problem: clicking `Log Unmatched Finding` appends to `unmatchedFindings` state and clears `findingSkuCode` to `""`, but `unmatchedFindings` is never rendered in JSX, so `await expect(page.getByText("UNLISTED-E2E-01")).toBeVisible()` at `tests/e2e/cycle-counts-audit.spec.ts:195` fails unconditionally at runtime and auditors cannot see or remove logged unmatched findings before submitting; suggested: render the `unmatchedFindings` draft list (showing finding kind, `scannedSkuCode`, optional `scannedBatchCode`, `quantity`, and a remove button, mirroring `countedLines` at lines `421-447`) inside the Unmatched Finding section of `BlindCountTerminalClient` — **Resolution: Fix now**

## Gate Verdict

**`CHANGES REQUESTED`** — 2 Stage-1 findings (`F-18`, `F-19`) marked **Fix now**; 0 deferred; 0 dismissed (`F-14`, `F-16`, `F-17` from Pass 2 verified **RESOLVED**). Return to `/sdd:implement cycle-counts-audit` to resolve `F-18`–`F-19` through the TDD loop, then re-review the changed surface.
