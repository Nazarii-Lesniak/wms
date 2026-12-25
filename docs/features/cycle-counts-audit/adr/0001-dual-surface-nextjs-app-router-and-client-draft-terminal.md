---
status: Accepted
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-12-23"
feature_size: "M"
ticket: "Step 8 (cycle-counts-audit)"
---

# 0001 — Deliver audit via dual-surface Next.js App Router with client-side claim-token drafts

- **Status:** Accepted
- **Date:** 2026-12-23
- **Deciders:** Architect, Nazarii Lesniak

## Context

`cycle-counts-audit` requires 7 responsive mobile/desktop screens (`SCR-01`..`SCR-07` in `ux-flows.md`) including rapid USB-wedge/camera/Simulate Scan blind counting (`SCR-04`) under a strict `$0` Neon Free compute ceiling and `≤ 60 write requests/min` rate limit. We must declare `target_surfaces` and decide where unsubmitted blind-count scan drafts live.

## Decision drivers

- `spec.md` §6 NFR: p95 ≤ 350 ms audit writes, p95 ≤ 200 ms browse/filter, 0 background polling when hidden or idle > 90 s, 0 cron jobs.
- `spec.md` §6.1: `≤ 60 write requests per minute per (Account Holder, warehouse)` rate limit.
- `docs/design-system.md`: `responsive-both` posture across mobile (`< 768px`) and desktop (`>= 1024px`).

## Considered options

1. **Dual-surface Next.js App Router (`backend-service` + `web-frontend`) with client-side `localStorage` drafts keyed by `(warehouseId, taskId, claimToken)`** — Thin routes under `src/app/[locale]/w/[warehouseId]/audit/`, Server Components + Server Actions + Route Handlers, TanStack Query 8–10 s idle-gated polling, zero server writes per scan; supervisor reclaim bumps `claimToken` to invalidate stale drafts.
2. **Server-persisted draft table written on every barcode scan** — Enables cross-device resume mid-count, but fires a Neon DB write on every USB-wedge scan, tripping the `60 writes/min` rate limit and burning Neon Free CU-hrs.
3. **Separate standalone SPA frontend outside Next.js App Router** — Duplicates authentication, `next-intl` routing, and Workspace Shell navigation without operational benefit.

## Decision outcome

**Chosen:** Option 1. Matches Steps 2–7 conventions (`outbound-fulfillment` Checker/Loader client-local verification), eliminates per-scan database load, survives accidental browser reloads on the same device, and cleanly invalidates stale drafts upon supervisor reclaim via `claimToken`.

## Consequences

**Positive**
- Zero server writes during rapid barcode scanning; respects Neon Free CU-hrs and rate limits.
- Reuses `WorkspaceShell`, `ActiveCartBanner`, `BarcodeScanInput`, and `next-intl` directly.

**Negative**
- An auditor cannot start scanning on one phone and finish the same unsubmitted draft on a second device without submitting or reclaiming first.

**Neutral**
- `target_surfaces: ["backend-service", "web-frontend"]` is locked in `sad.md` frontmatter for downstream `sequences`, `api`, `screens`, `tasks`, and `plan-tests`.

## Links

- Spec: [[../spec.md]]
- SAD: [[../sad.md]] §4, §5
- Related ADR: [[0003-extend-warehouse-tasks-and-link-campaigns-via-join-table]]
