---
feature: cycle-counts-audit
date: 2026-12-25
pass: 4
base_commit: c5f05ba
head_commit: 38cb192
full_base_commit: 7a50977
feature_size: M
route: standard
gate: PASS
---

# Code Review (Pass 4) — `cycle-counts-audit` (2026-12-25)

## Scope

- **Branch:** `feat/cycle-counts-audit`
- **Re-review diff range:** `c5f05ba..38cb192` (2 fix commits: `c06fb66`, `38cb192`)
- **Diff stat (Pass 4):** 8 files changed, 141 insertions(+), 13 deletions(-)
- **Full feature diff range:** `7a50977..38cb192` (159 files changed, 18,136 insertions(+), 251 deletions(-))
- **Reviewer:** 1 independent clean-context pass (Pass 4 Clean-Context Reviewer)

## Pass 3 Finding Verification (`F-18`–`F-19`)

- **F-18 (`AC-09`, `AC-10`):** **RESOLVED** — `extractTopologyBinFreezeHolds` in `src/modules/audit/service.ts:55-59,228-231` unwraps `result.value.holds` (returning `[]` on error), `listBinFreezeHolds` is tightened to `readonly BinFreezeHoldDto[]` across `ports.ts` and `adjustment-use-cases.ts`, unsafe casts were removed in both `AuditCampaignDetailPage` and `TopologyBinDetailPage`, all other callers verified, and unit tests added in `src/modules/audit/service.test.ts`.
- **F-19 (`AC-04`, `AC-06`, `AC-11`):** **RESOLVED** — `BlindCountTerminalClient` renders the logged `unmatchedFindings` draft list with localized finding kind, `scannedSkuCode`, optional `scannedBatchCode`, quantity, and a 44px `min-h-11` localized Remove button persisting to `localStorage`; E2E selector `page.getByText("UNLISTED-E2E-01")` and `uk`/`en` i18n parity verified; unit test added in `src/modules/audit/presentation/recounts-ui.test.ts`.

## Findings & Resolutions

- **[F-20] [stage-2] Content-derived React `key` on `unmatchedFindings` list collides when an auditor logs two identical unmatched findings** — `src/modules/audit/presentation/blind-count-terminal-client.tsx:519-521`; AC: n/a; problem: `handleAddUnmatched` (`blind-count-terminal-client.tsx:255-277`) appends entries without deduplication while the rendered `<li>` uses a purely content-derived key (`${finding.findingKind}-${finding.scannedSkuCode}-${finding.scannedBatchCode ?? "none"}-${finding.quantity}-${finding.note ?? "none"}`), which causes duplicate React keys and reconciliation warnings if an auditor logs two identical unmatched findings; suggested: disambiguate duplicate content keys deterministically (occurrence counter per base key during render, or a client-only draft ID stripped on submit) without raw array index keys — **Resolution: Defer** (logged in `docs/features/cycle-counts-audit/spec.md` §8 Open questions; owner: Nazarii Lesniak, due: post-MVP)

## Gate Verdict

**`PASS`** — Stage 1 is clean (`F-18` and `F-19` verified **RESOLVED** with zero regressions across the full AC chain `AC-01`–`AC-11`); 1 non-blocking Stage-2 finding (`F-20`) resolved as **Defer** and recorded in `spec.md` §8. Ready for `/sdd:ship cycle-counts-audit`.
