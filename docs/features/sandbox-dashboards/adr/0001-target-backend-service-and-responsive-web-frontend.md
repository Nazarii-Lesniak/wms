---
status: Accepted
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-12-25"
feature_size: "M"
ticket: "Step 9 — sandbox-dashboards"
---

# 0001 — Target backend-service and responsive web-frontend surfaces

- **Status:** Accepted
- **Date:** 2026-12-25
- **Deciders:** Architect, Nazarii Lesniak

## Context

`sandbox-dashboards` spans both transactional server-side workflows (`Sandbox Warehouse` creation, atomic `Sandbox Reset`, durable cooldowns, indexed analytical aggregations, server-side `Inventory Auditor` redaction) and 7 human-facing responsive UI screens (`SCR-01` through `SCR-07` in `ux-flows.md`). Per the shared target-surfaces contract, `design` must declare the C4 container surfaces once in `sad.md` frontmatter so `sequences`, `api`, `screens`, `tasks`, `plan-tests`, and `review` generate matching artifacts without re-deriving surface scope.

## Decision drivers

- `spec.md` §4 / `ux-flows.md` require 100% flow parity on `375px` mobile and `>= 1024px` desktop (`docs/design-system.md` posture `responsive-both`) across all 9 roles.
- `spec.md` §6.1 mandates strict server-side authorization, `Inventory Auditor` redaction, and durable serverless-safe cooldowns.
- Strict `$0/month` hosting ceiling favors a single deployable over separate mobile build/distribution pipelines.

## Considered options

1. **`[backend-service, web-frontend]`** — Deliver server-side domain modules/Route Handlers/Server Actions (`backend-service`) paired with responsive browser UI (`web-frontend`) serving both desktop and mobile floor browsers within the existing Next.js 16 App Router deployable.
2. **`[backend-service]` only (split UI to a later feature)** — Ship sandbox lifecycle and analytics endpoints first and defer all `SCR-01`–`SCR-07` UI views to a separate feature pass.
3. **`[backend-service, web-frontend, mobile-app]`** — Build a separate native mobile client for floor Operational Overview alongside desktop web dashboards.

## Decision outcome

**Chosen:** Option 1 (`[backend-service, web-frontend]`). It delivers the complete 5-minute solo evaluator walkthrough (`US-01`–`US-06`) and all 7 responsive screens (`SCR-01`–`SCR-07`) inside the existing Next.js 16 App Router monolith at `$0` hosting cost while honoring `docs/design-system.md`'s `responsive-both` posture.

## Consequences

**Positive**
- Single deployable unit on Vercel Free with zero extra infrastructure or native app distribution overhead.
- Downstream stages (`sequences`, `api`, `screens`, `tasks`, `plan-tests`, `review`) cleanly enable both backend contracts/tests and `ui` layer tasks + Playwright desktop/mobile E2E tiers.

**Negative**
- Multi-surface scope increases task count across backend and `ui` layers (monitored via `spec.md` §1 ¶4 decision override before `sdd:tasks`).

**Neutral**
- If a native scanner app is ever added in a future phase, `backend-service` JSON endpoints can serve it without rewriting domain services.

## Links

- Spec: [[../spec.md]]
- SAD: [[../sad.md]] §4
- Related ADR: [[0002-use-hybrid-rsc-tanstack-query-and-zero-dep-svg-charts]]
