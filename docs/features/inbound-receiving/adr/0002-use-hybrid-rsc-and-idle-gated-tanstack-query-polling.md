---
status: Accepted
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead"]
updated_at: "2026-12-15"
feature_size: "M"
ticket: "roadmap-step-6-inbound-receiving"
---

# 0002 — Use hybrid RSC and idle-gated TanStack Query polling for web UI

- **Status:** Accepted
- **Date:** 2026-12-15
- **Deciders:** Nazarii Lesniak, Architect

## Context

`inbound-receiving` requires both fast initial page loads for ASN directories and live, interactive operational workflows (USB/camera barcode dock receiving, local PDF label preview, and a shared `Putaway Task` queue). At the same time, spec §6 mandates 0 background polling requests while the browser tab is hidden or idle for > 90 seconds, with an active polling interval of 8–10 seconds, to protect Neon Free's 100 CU-hrs/month and 5-minute scale-to-zero budget.

## Decision drivers

- Spec §6 NFR: 0 background queue polling requests while tab is hidden or user idle > 90s; active polling interval 8–10s.
- Spec §6 NFR: p95 ≤ 200 ms for ASN list and `Putaway Task` queue browse/filter (up to 2,000 tasks); CLS ≤ 0.1 and touch targets ≥ 44px on mobile.
- `AGENTS.md`: never opt authenticated or `warehouse_id`-scoped reads into `use cache`.
- `docs/design-system.md`: compose existing `src/shared/ui/` primitives (`BarcodeScanInput`, `ActiveCartBanner`, `DataTable`, `FilterBar`, `FormDialog`, `ConfirmDialog`).

## Considered options

1. **Hybrid RSC shell + Client Components + TanStack Query with `src/shared/polling/` `useIdleVisibilityGate(90_000)`** — Server Components (`force-dynamic`) load initial data and auth context; interactive terminals and live queues hydrate Client Components powered by `@tanstack/react-query` `5.108+` with visibility/idle gating.
2. **Pure Server Components + Server Actions with manual refresh only** — Eliminate client polling and rely on manual reload/router refresh.
3. **Server-Sent Events (SSE) / WebSockets for live queue updates** — Maintain persistent connections from browsers to push task-queue changes immediately.

## Decision outcome

**Chosen:** Option 1 (Hybrid RSC + Client Components + idle/visibility-gated TanStack Query polling). It satisfies AC-12 and the `$0` Neon CU-hr budget simultaneously, reuses already-installed `@tanstack/react-query`, and establishes `src/shared/polling/` for Step 7 (`outbound-picking`).

## Consequences

**Positive**
- Guarantees 0 background database wake-ups on idle/hidden tabs, allowing Neon Free to scale to zero.
- Reuses existing `src/shared/ui/` primitives without introducing a second styling or component system.

**Negative**
- Introduces `QueryClientProvider` and `src/shared/polling/` client state management overhead across workspace routes.
- Queue updates have an 8–10 second visibility lag between concurrent pickers (mitigated by server-side `FOR UPDATE SKIP LOCKED` on claim).

**Neutral**
- Step 7 (`outbound-picking`) and Step 8 (`audit`) will reuse the same `src/shared/polling/` hook without re-implementing idle/visibility gating.

## Links

- Spec: [[../spec.md]]
- SAD: [[../sad.md]] §4
- Related ADR: [[0001-declare-fullstack-backend-and-web-frontend-surfaces]]
