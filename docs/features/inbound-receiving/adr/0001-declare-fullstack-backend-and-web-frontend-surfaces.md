---
status: Accepted
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead"]
updated_at: "2026-12-15"
feature_size: "M"
ticket: "roadmap-step-6-inbound-receiving"
---

# 0001 — Declare fullstack backend-service and web-frontend target surfaces

- **Status:** Accepted
- **Date:** 2026-12-15
- **Deciders:** Nazarii Lesniak, Architect

## Context

`inbound-receiving` introduces two vertical domain modules (`src/modules/inbound`, `src/modules/tasks`) alongside 9 bilingual responsive operational screens (`SCR-01`–`SCR-09` in `ux-flows.md`). We must declare the canonical `target_surfaces` in `sad.md` frontmatter so §5 containers and all downstream stages (`sequences`, `api`, `screens`, `tasks`, `plan-tests`, `review`) align on what is being built.

## Decision drivers

- `ux-flows.md` defines 9 interactive screens (`SCR-01`–`SCR-09`) with `responsive-both` parity across mobile (`< 768px`) and desktop (`>= 1024px`).
- Strict `$0/mo` hosting ceiling (Vercel Free + Neon Free PostgreSQL 18) favors a single deployable Next.js monolith without separate background worker infrastructure.
- Consistency with Step 5 (`inventory-ledger`), which declared `["backend-service", "web-frontend"]`.

## Considered options

1. **`["backend-service", "web-frontend"]` (fullstack inside the Next.js monolith)** — One deployable hosting both the server-side domain/API handlers and the bilingual responsive web UI.
2. **`["backend-service"]` only** — Build only the domain/API layer and defer UI screens to a separate feature.
3. **`["backend-service", "web-frontend", "worker"]`** — Add a separate background worker surface for putaway task generation, soft-freeze redirection, and stalled-task cleanup.

## Decision outcome

**Chosen:** Option 1 (`["backend-service", "web-frontend"]`). All inbound and putaway workflows are synchronous operational mutations inside the Next.js monolith, and the feature is only complete when warehouse staff can execute receiving, label printing, and putaway on mobile and desktop browsers.

## Consequences

**Positive**
- Single deployment artifact on Vercel Free (`$0/mo`), zero worker orchestration overhead.
- Downstream `tasks`, `screens`, and `plan-tests` automatically include the `ui` layer and component/e2e-through-UI test tiers.

**Negative**
- Doubles the testing surface per feature (backend unit/integration/contract plus frontend component and desktop+mobile E2E).

**Neutral**
- If future steps introduce long-running asynchronous jobs (e.g., bulk EDI imports), a `worker` surface can be added in a later feature without changing Step 6 contracts.

## Links

- Spec: [[../spec.md]]
- SAD: [[../sad.md]] §4
- Related ADR: [[0002-use-hybrid-rsc-and-idle-gated-tanstack-query-polling]]
