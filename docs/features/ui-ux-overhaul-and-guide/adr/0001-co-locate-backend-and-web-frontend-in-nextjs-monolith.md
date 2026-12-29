---
status: Accepted
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-12-29"
feature_size: "L"
ticket: "roadmap-step-13"
---

# 0001 — Co-locate backend-service and web-frontend surfaces inside the Next.js App Router monolith

- **Status:** Accepted
- **Date:** 2026-12-29
- **Deciders:** Nazarii Lesniak (Owner / Tech Lead), Antigravity Architect

## Context

`ui-ux-overhaul-and-guide` spans both server-side domain/persistence changes (dropping `warehouses.timezone` across PostgreSQL and seven domain modules, 3-field credential signup with pre-Better-Auth collision-retried username generation, deterministic `/account` warehouse resolution, and server-side owner/admin authorization inside Warehouse Settings) and 15 responsive-both web UI screens (`SCR-01`–`SCR-15` in `ux-flows.md`). We must declare the feature's `target_surfaces` once in `sad.md` so downstream stages (`sequences`, `data-model`, `api`, `screens`, `tasks`, `plan-tests`, `review`) generate the right backend and frontend artifacts.

## Decision drivers

- Zero-cost hosting constraint (`$0/month` on Vercel Free + Neon Free PostgreSQL 18, `docs/adr/0001`).
- Read/write latency targets (`<= 250 ms` read p95, `<= 300 ms` write p95, `CLS <= 0.1` in `spec.md` §6).
- Multi-tenant security and authorization enforcement on server boundaries (`spec.md` §6.1).
- Reuse of the existing 11 vertical domain modules and 31 `src/shared/ui/*` primitives (`docs/design-system.md`).

## Considered options

1. **Co-locate `[backend-service, web-frontend]` in the Next.js 16 App Router monolith (RSC + Server Actions + Route Handlers + Client Components)** — Server Components render authenticated tenant views and enforce role/membership checks directly against module facades while thin Client Components handle interactive shell, modal, and filter ergonomics.
2. **Co-locate `[backend-service, web-frontend]` as a client-only SPA over REST Route Handlers** — Keep a single Vercel deployment, but fetch all settings, Topology, Inventory, Glossary, and Guide payloads client-side via TanStack Query against `/api/*` endpoints instead of Server Components.

## Decision outcome

**Chosen:** Option 1. Co-locating `[backend-service, web-frontend]` with Next.js App Router Server Components + thin Client Components meets the `<= 250 ms` read p95 and `CLS <= 0.1` targets without client loading waterfalls, enforces tenant membership and active-role scoping on the server before HTML streams, and preserves the `$0/month` single-deployable architecture.

## Consequences

**Positive**
- Downstream SDD stages automatically enable both backend layers (`domain`/`application`/`infrastructure`/`ports`) and frontend layers (`ui` tasks, `screens.md`, component and E2E-through-UI test tiers).
- Zero additional hosting, CORS, or auth-token plumbing overhead.
- Server-side role filtering prevents `Inventory Auditor` blind-count data or unrelated `System Guide` chapters from leaking into initial HTML payloads.

**Negative**
- Multi-surface scope requires coordinating schema, server actions, and desktop/mobile UI updates within one `L`-sized feature branch.
- Server/Client Component serialization boundaries must stay explicit (no non-serializable objects passed across RSC props).

**Neutral**
- `target_surfaces: [backend-service, web-frontend]` is recorded in `sad.md` frontmatter and read without re-derivation by all downstream stages.

## Links

- Spec: [[../spec.md]]
- SAD: [[../sad.md]] §4
- Related ADR: [[0002-use-hybrid-app-router-embedded-account-and-local-sidebar-state]]
