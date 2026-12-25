# Epic — sandbox-dashboards

> **Spec:** [spec.md](../spec.md) · **Design:** [sad.md](../sad.md) · **Data model:** [data-model.md](../data-model.md) · **API:** [openapi.yaml](../contracts/openapi.yaml) · **Screens:** [screens.md](../screens.md) · **ADRs:** [adr/](../adr/)

## Goal

Deliver Step 9 (`sandbox-dashboards`) by shipping an on-demand, strictly solo, 1-click resettable `Sandbox Warehouse` seeded deterministically with ~95 days of zero-discrepancy data (0 external uploaded image assets) alongside bilingual (`uk` default, `en`), mobile-and-desktop dashboards that separate live shift execution (**Operational Overview**, 9 s / 90 s idle-gated polling with strict `Inventory Auditor` redaction) from period-based management analytics (**Analytical Dashboard**, manual refresh only). Together these capabilities satisfy `spec.md` §2 Goals: fast 5-minute solo evaluation across all 9 roles, truthful physical-unit analytics (`Fill Rate`, unit-isolated `ABC Classification`, age-gated `Dead Stock`, boundary flows, honest exception/accuracy/shrinkage breakdowns), and strict tenant/blind-count/compute-ceiling protection on `$0` hosting.

- **Size override check (`spec.md` §1 ¶4):** Retained size `M` and route `standard` as a single epic with **20 atomic tasks** (at the upper edge of `sdd-tasks`'s 8–20 range due to `[backend-service, web-frontend]` dual-surface scope per `surfaces.md`), sequenced cleanly into **Phase A (`sandbox`)**, **Phase B (`dashboards` / `analytics`)**, **shared UI & integration waves** so upstream artifacts stay unified without splitting feature folders.

## Scope

- **In:** Staged additive SQL migrations `01`–`03` (promoted to live `migrations/0051`–`0053`), `src/modules/sandbox`, `src/modules/analytics`, narrow typed facade extensions in `src/modules/inventory`, solo-sandbox guards and shared advisory-lock helper in `src/modules/warehouses`, 10-minute conditional balance-view upsert in `src/modules/audit`, Route Handlers under `src/app/api/sandbox` and `src/app/api/w/[warehouseId]/{sandbox,analytics}/*`, `src/instrumentation.ts` wiring, lifted `<PollingQueryProvider>` in `src/app/[locale]/w/[warehouseId]/layout.tsx`, `messages/{uk,en}.json` bilingual copy (pending owner sign-off per `spec.md` §8 #1), 4 new shared UI components (`MetricCard`, `ZoneFillBarChart`, `AbcParetoChart`, `DailyFlowChart`) + `ConfirmDialog` mobile bottom-sheet styling, `SCR-01`–`SCR-07` UI screens, integration/benchmark tests, and Playwright desktop + mobile E2E tests.
- **Out:** Financial valuation metrics (revenue ABC, COGS, monetary write-offs), automated recurring resets or signup pre-provisioning, modifying Step 7 outbound `Short-Pick` write paths or adding per-unit `Short-Pick` event tables, 3D charts / widget builders / scheduled reports / CSV-Excel BI exports, and Analytical Dashboard access for `WMS Operator / Dispatcher` or floor roles (`spec.md` §3).

## Task map

```mermaid
flowchart LR
    T1["T1 migration: 01 warehouses"] --> T2["T2 migration: 02 rate_limits"]
    T2 --> T3["T3 migration: 03 indexes"]
    T4["T4 domain: sandbox"]
    T5["T5 domain: analytics"]
    T6["T6 infra: audit dedup"]
    T7["T7 infra: inv sandbox facade"]
    T3 --> T8["T8 infra: inv analytics facade"]
    T1 --> T9["T9 infra: warehouses solo+lock"]
    T1 --> T10["T10 infra: sandbox adapters"]
    T2 --> T10
    T7 --> T10
    T1 --> T11["T11 app: sandbox use-cases"]
    T4 --> T11
    T7 --> T11
    T9 --> T11
    T10 --> T11
    T2 --> T12["T12 app: analytics use-cases"]
    T3 --> T12
    T5 --> T12
    T8 --> T12
    T11 --> T13["T13 ports: Route Handlers"]
    T12 --> T13
    T6 --> T14["T14 wiring: hooks+layout+i18n"]
    T12 --> T14
    T15["T15 ui: KPI+SVG primitives"]
    T11 --> T16["T16 ui: SCR-01/02/03 sandbox"]
    T13 --> T16
    T14 --> T16
    T15 --> T16
    T9 --> T17["T17 ui: SCR-05/06 settings"]
    T14 --> T17
    T16 --> T17
    T13 --> T18["T18 ui: SCR-04 overview"]
    T14 --> T18
    T15 --> T18
    T13 --> T19["T19 ui: SCR-07 dashboard"]
    T14 --> T19
    T15 --> T19
    T3 --> T20["T20 tests: int+bench+e2e"]
    T13 --> T20
    T14 --> T20
    T16 --> T20
    T17 --> T20
    T18 --> T20
    T19 --> T20
```

> **Serialized lanes (overlapping `files_hint` or `layer: migration`):** `T1 → T2 → T3` (ordered migrations `0051`–`0053`), `T7` & `T8` (share `src/modules/inventory/index.ts`), `T11` & `T16` (share `src/modules/sandbox/index.ts`), and `T18` & `T19` (share `src/modules/analytics/index.ts` because `src/app/` cannot deep-import `@/modules/*/*`).

## Tasks

See [tracker.md](./tracker.md) for status. Machine contract: [tasks.json](../tasks.json).

| # | Task | Layer | Blocked by | DoD (short) |
|---|---|---|---|---|
| T1 | Promote migration 01 (`warehouses.sandbox_seeded_at` + unique sandbox index) and sync Drizzle schema | migration | — | Staged pair promoted to `0051`, applies and reverts cleanly, Drizzle `warehouses` schema matches DB. |
| T2 | Promote migration 02 (`auth_rate_limits` scopes) and sync Drizzle schema | migration | T1 | Staged pair promoted to `0052`, applies and reverts cleanly, Drizzle `authRateLimits` CHECK matches DB. |
| T3 | Promote migration 03 (4 composite analytics indexes) | migration | T2 | Staged pair promoted to `0053`, applies and reverts cleanly, all 4 indexes present in PostgreSQL. |
| T4 | Implement `sandbox` deterministic ~95-day baseline builder, cooldown constants, and errors | domain | — | Pure unit tests verify counts, 2+ `Base UoM`s, 0 uploads, ≤ 500 KB footprint, and zero-sum ledger. |
| T5 | Implement `analytics` domain rules, strict filter validation, and role-discriminated DTOs | domain | — | Pure unit tests cover `7/30/90`, `30/60/90`, `Fill Rate`, Pareto ABC, `Dead Stock`, flows, accuracy, shrinkage, and roles. |
| T6 | Extend `audit` balance-view logger with 10-minute conditional upsert | infra | — | Integration test verifies 10-min DB dedup for management roles and no write for `inventory_auditor`. |
| T7 | Add typed `sandbox` wipe, seed, and reconcile facade to `@/modules/inventory` | infra | — | Integration test confirms transactional wipe/seed/reconcile passes Biome single-owner inventory rule. |
| T8 | Add indexed read-only `analytics` projection facade to `@/modules/inventory` | infra | T3 | Queries return accurate `Fill Rate`, ABC, `Dead Stock`, flows, and shrinkage within `@/modules/inventory`. |
| T9 | Enforce solo-sandbox member guards and centralize shared advisory-lock helper in `warehouses` | infra | T1 | Invite/direct-add blocked on Sandbox, legacy members untouched, `acquireSandboxMutationSharedLockInTx` tested. |
| T10 | Build `sandbox` wipe orchestrator, advisory-lock, and `auth_rate_limits` cooldown adapters | infra | T1, T2, T7 | Adapter tests prove child-to-parent wipe preserves identity/audit logs, exclusive lock rejects conflict, commit-only cooldown works. |
| T11 | Implement `sandbox` status, provision, preflight, and reset use-cases and facade | app | T1, T4, T7, T9, T10 | Use-case tests cover `AC-01`–`AC-05`, `AC-07` idempotency, ownership checks, rollback, and reconciliation. |
| T12 | Implement `analytics` read repository, refresh cooldown, and Overview/Dashboard use-cases | app | T2, T3, T5, T8 | Use-case tests cover `AC-08`–`AC-20` redaction, strict validation, short history, and 5 s manual-refresh cooldown. |
| T13 | Add Route Handlers for `/api/sandbox`, `/api/w/[warehouseId]/sandbox/*`, and `/api/w/[warehouseId]/analytics/*` | ports | T11, T12 | Route tests verify exact status codes, `Retry-After` headers, `APP_ERROR_CODES`, and `details.reason` strings. |
| T14 | Wire `instrumentation.ts` hook, lifted `PollingQueryProvider`, nav access, and bilingual copy keys | wiring | T6, T12 | Hook registered, provider lifted above `WorkspaceShellClient`, `"analytics"` enabled, `uk`/`en` keys match (owner-approved copy). |
| T15 | Build `MetricCard`, SVG/CSS chart primitives, `ConfirmDialog` mobile sheet, and update `design-system.md` | ui | — | Component tests pass (`tabular-nums`, `sr-only` fallbacks, fixed aspect), all 4 new components registered. |
| T16 | Build `SCR-01` Onboarding, `SCR-02` Switcher cache clear, and `SCR-03` Sandbox Reset dialog UI | ui | T11, T13, T14, T15 | `SCR-01`–`SCR-03` match `screens.md` states, role switch calls `queryClient.clear()`, no verbatim name on Reset. |
| T17 | Build `SCR-05` solo Settings/Staff and `SCR-06` Danger Zone conflict UI | ui | T9, T14, T16 | `SCR-05` shows solo badge/legacy extras without eviction, blocks invites, `SCR-06` enforces verbatim name & `409` notice. |
| T18 | Build `SCR-04` Operational Overview UI with 9 s / 90 s idle-gated polling | ui | T13, T14, T15 | `SCR-04` renders `management`/`floor`/`auditor` views, pauses polling hidden/idle > 90 s, shows owner-only age nudge. |
| T19 | Build `SCR-07` Analytical Dashboard UI with URL filters and manual refresh | ui | T13, T14, T15 | `SCR-07` has 0 background polling, 5 s disabled refresh cooldown, all 6 sections, caveat, and self-approval badges. |
| T20 | Verify cross-module integration, 100/200/10k latency benchmark, and Playwright desktop/mobile E2E | tests | T3, T13, T14, T16, T17, T18, T19 | All 20 ACs green, p95 ≤ 250 ms / ≤ 600 ms / ≤ 1,500 ms, `CLS <= 0.1`, ≥ 44 px targets, 0 idle/analytics polling. |

## Risks / Hard rules

- **Single-owner inventory boundary (`sad.md` §2, `ADR-0004`):** Never import `@/shared/db/schema/inventory` outside `src/modules/inventory/infrastructure/**` or `src/shared/db/**`; `sandbox` and `analytics` consume `@/modules/inventory` facade exports only.
- **No `use cache` on tenant/auth reads (`AGENTS.md`, `sad.md` §8):** Never opt authenticated or `warehouse_id`-scoped queries into shared caches.
- **Strict `$0` hosting & polling safety (`spec.md` §6, `ADR-0002`):** `Sandbox Warehouse` baseline consumes `0` external UploadThing image assets (`≤ 500 KB` logical rows); Operational Overview pauses polling when hidden or idle `> 90 s`; Analytical Dashboard runs `0` automatic background polling requests.
- **Blind-count secrecy & role-switch cache safety (`ADR-0005`, `AC-10`, `AC-20`):** Redact `Inventory Auditor` and omit management metrics for the 6 floor roles **server-side**; call `queryClient.clear()` immediately on role/warehouse switch; log `audit_balance_view_logs` exclusively for `warehouse_manager` and `system_administrator` (10-min DB conditional upsert, preserved across `Sandbox Reset`).
- **Centralized shared advisory lock (`sad.md` §11, `ADR-0003`):** Future migrations adding `ON DELETE RESTRICT` child tables must update `Sandbox Reset` wipe order (enforced by `T20` full lifecycle test); floor write paths share `acquireSandboxMutationSharedLockInTx` (zero overhead on `Custom Warehouse`).
- **Owner copy gate (`spec.md` §8 #1, `AGENTS.md`):** Seeded `SKU`/`Partner` names and bilingual `messages/uk.json` / `messages/en.json` copy require owner approval before finalizing UI tasks (`T14`, `T16`–`T19`).
