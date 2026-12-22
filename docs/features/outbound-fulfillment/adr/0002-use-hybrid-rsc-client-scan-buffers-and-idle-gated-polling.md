---
status: Accepted
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-12-21"
feature_size: "L"
ticket: "Step 7 — outbound-fulfillment"
---

# 0002 — Use hybrid RSC shell, client-local scan buffers, and idle-gated TanStack Query polling

- **Status:** Accepted
- **Date:** 2026-12-21
- **Deciders:** Architect, Nazarii Lesniak

## Context

`outbound-fulfillment` serves high-frequency floor terminals (`SCR-04` Picking, `SCR-05` Checker Verification, `SCR-06` Packer Parceling, `SCR-08` Loader Dispatch, `SCR-10` Putback) alongside live multi-role queues (`SCR-01` Outbound Orders Directory, `SCR-03` Picking & Putback Task Queue). We must choose how UI pages render initial data, refresh queues within Neon Free's 100 CU-hrs/mo compute budget, and track multi-item scan progress during verification and truck loading.

## Decision drivers

- Spec §6 NFR: 0 background queue polling requests while the browser tab is hidden or idle > 90 seconds; active polling interval 8–10 seconds.
- Spec §6 NFR: p95 ≤ 200 ms directory/queue browse (up to 2,000 records), p95 ≤ 300 ms writes, CLS ≤ 0.1, touch targets ≥ 44px on mobile.
- Next.js 16 rule (`AGENTS.md`): never use `use cache` on authenticated or `warehouse_id`-scoped reads.
- Spec AC-07 and AC-11: track `Checker` verification and `Loader / Shipper` parcel scans locally until one atomic confirmation.

## Considered options

1. **Hybrid RSC shell (`force-dynamic`) + Client Components + idle/visibility-gated TanStack Query polling + React state scan buffers for `SCR-05`/`SCR-08`** — Server Components load initial tenant-scoped state (`force-dynamic`), Client Components compose `src/shared/ui/` primitives and `src/shared/polling/useIdleVisibilityGate(90_000)`, and `SCR-05`/`SCR-08` buffer scan counts in React state until one atomic server confirmation.
2. **`sessionStorage`-persisted client scan buffers + Next.js `router.refresh()` manual/timer refresh** — Persist `SCR-05`/`SCR-08` client-local scan buffers in `sessionStorage` keyed by `(warehouseId, orderId)` so partial scans survive a tab reload, and use `router.refresh()` on an interval instead of TanStack Query polling.

## Decision outcome

**Chosen:** Option 1. Hybrid RSC + idle-gated TanStack Query reuses Step 6's proven `src/shared/polling/` infrastructure, keeps Neon Free compute idle when tabs are inactive, and avoids dozens of unnecessary intermediate DB transactions during `Checker` and `Loader / Shipper` scans while preserving strict atomic server validation on final submit.

## Consequences

**Positive**
- Zero extra DB writes during item-by-item checking or multi-parcel scanning; instant client feedback on every scan.
- Direct reuse of `PollingQueryProvider`, `useIdleVisibilityGate(90_000)`, `BarcodeScanInput`, and `src/shared/ui/` primitives.

**Negative**
- Reloading or closing the browser tab mid-verification in `SCR-05` or mid-loading in `SCR-08` clears unsubmitted local scan progress (requiring re-scan before final confirmation).

**Neutral**
- Picking scans in `SCR-04` still commit per stop directly to PostgreSQL because physical stock moves from `Storage` into `cart_user_<id>` immediately at each shelf stop.

## Links

- Spec: [[../spec.md]]
- SAD: [[../sad.md]] §4
- Related ADR: [[0001-deploy-fullstack-dual-surface-monolith]], [[0008-model-shipping-parcels-as-flat-order-children-and-reuse-shared-labels]]
