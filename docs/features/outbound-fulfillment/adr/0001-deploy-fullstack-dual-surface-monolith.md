---
status: Accepted
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-12-21"
feature_size: "L"
ticket: "Step 7 — outbound-fulfillment"
---

# 0001 — Deploy outbound-fulfillment as fullstack dual-surface Next.js monolith

- **Status:** Accepted
- **Date:** 2026-12-21
- **Deciders:** Architect, Nazarii Lesniak

## Context

`outbound-fulfillment` (Step 7) introduces both server-side fulfillment orchestration (`Outbound Order` lifecycle, `FEFO / FIFO Allocation`, `Short-Pick` recovery, `Putback Task` spawning, and terminal `Shipped` write-off) and 10 responsive bilingual (`uk`/`en`) operational screens (`SCR-01`–`SCR-10` in `ux-flows.md`). We must declare the canonical `target_surfaces` in `sad.md` frontmatter so §5 containers and all downstream SDD stages (`sequences`, `data-model`, `api`, `screens`, `tasks`, `plan-tests`, `review`) align on a single deployment and runtime boundary.

## Decision drivers

- Strict `$0/mo` hosting ceiling (Vercel Free + Neon Free PostgreSQL 18 + UploadThing Free) from `docs/adr/0001`.
- 100% mobile (`< 768px`) and desktop (`>= 1024px`) operational parity (`responsive-both` posture in `docs/design-system.md`).
- Zero operational need for a separate background worker process or native mobile binary in MVP.

## Considered options

1. **Dual-surface Next.js monolith (`["backend-service", "web-frontend"]`)** — Co-locate synchronous outbound server modules (`src/modules/outbound`, extended `tasks`/`inventory`) and responsive App Router UI (`SCR-01`–`SCR-10`) inside the existing Vercel Free Next.js monolith.
2. **Dual-surface monolith with serverless deferred callbacks (`after()` / Vercel Cron) for secondary recovery** — Run `Short-Pick` alternate-bin reallocation or `Putback Task` generation asynchronously after HTTP response via Next.js `after()` within the same `$0` Vercel deployment.
3. **Separate mobile-only web route shell + desktop web shell** — Build two separate frontend route trees and UI layouts (one dedicated handheld scanner web app and one desktop back-office app) inside the same Next.js deployment.

## Decision outcome

**Chosen:** Option 1 (`["backend-service", "web-frontend"]`). Co-locating both surfaces inside the existing Next.js 16 monolith meets the `$0/mo` ceiling, reuses `src/shared/ui/` and `src/shared/labels/` across desktop and mobile viewports, and keeps every floor mutation synchronous and strongly consistent.

## Consequences

**Positive**
- Zero extra hosting services, deployment pipelines, or API-versioning drift between UI and backend.
- Fullstack Playwright desktop + mobile (`Pixel 7`) E2E verification runs against one deployable unit.

**Negative**
- Mobile barcode scanning relies on browser Web APIs (`BarcodeDetector` + USB keyboard-wedge + 1-tap `Simulate Scan`) rather than native hardware scanner SDKs.

**Neutral**
- Extracting a dedicated mobile client or worker later remains possible because `outbound` domain and application logic stay isolated behind public module facades and Route Handlers.

## Links

- Spec: [[../spec.md]]
- SAD: [[../sad.md]] §4
- Related ADR: [[0002-use-hybrid-rsc-client-scan-buffers-and-idle-gated-polling]]
