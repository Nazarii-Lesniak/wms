# Tracker — sandbox-dashboards

> Status of every task in the epic. `implement` updates **Status** and **Step** after every
> subagent it runs (and commits them with the task), so this table shows where the run is right now.
> Status: `todo` · `in_progress` · `blocked` · `review` · `done`.
> Step: `SELECT` · `RED` · `GREEN` · `REFACTOR` · `GATE` · `REVIEW` · `COMMIT` (`—` before the task starts).
> A `blocked` row carries its reason in Step, e.g. `GATE — lint red after 3 retries`.

| # | Task | Layer | Owner | Estimate | Blocked by | Status | Step |
|---|---|---|---|---|---|---|---|
| T1 | Promote migration 01 (`warehouses.sandbox_seeded_at` + unique sandbox index) and sync Drizzle schema | migration | Nazarii Lesniak | S | — | done | COMMIT |
| T2 | Promote migration 02 (`auth_rate_limits` scopes) and sync Drizzle schema | migration | Nazarii Lesniak | S | T1 | done | COMMIT |
| T3 | Promote migration 03 (4 composite analytics indexes) | migration | Nazarii Lesniak | S | T2 | done | COMMIT |
| T4 | Implement `sandbox` deterministic ~95-day baseline builder, cooldown constants, and errors | domain | Nazarii Lesniak | M | — | done | COMMIT |
| T5 | Implement `analytics` domain rules, strict filter validation, and role-discriminated DTOs | domain | Nazarii Lesniak | M | — | done | COMMIT |
| T6 | Extend `audit` balance-view logger with 10-minute conditional upsert | infra | Nazarii Lesniak | S | — | done | COMMIT |
| T7 | Add typed `sandbox` wipe, seed, and reconcile facade to `@/modules/inventory` | infra | Nazarii Lesniak | M | — | done | COMMIT |
| T8 | Add indexed read-only `analytics` projection facade to `@/modules/inventory` | infra | Nazarii Lesniak | M | T3 | done | COMMIT |
| T9 | Enforce solo-sandbox member guards and centralize shared advisory-lock helper in `warehouses` | infra | Nazarii Lesniak | M | T1 | done | COMMIT |
| T10 | Build `sandbox` wipe orchestrator, advisory-lock, and `auth_rate_limits` cooldown adapters | infra | Nazarii Lesniak | M | T1, T2, T7 | done | COMMIT |
| T11 | Implement `sandbox` status, provision, preflight, and reset use-cases and facade | app | Nazarii Lesniak | M | T1, T4, T7, T9, T10 | done | COMMIT |
| T12 | Implement `analytics` read repository, refresh cooldown, and Overview/Dashboard use-cases | app | Nazarii Lesniak | M | T2, T3, T5, T8 | done | COMMIT |
| T13 | Add Route Handlers for `/api/sandbox`, `/api/w/[warehouseId]/sandbox/*`, and `/api/w/[warehouseId]/analytics/*` | ports | Nazarii Lesniak | M | T11, T12 | done | COMMIT |
| T14 | Wire `instrumentation.ts` hook, lifted `PollingQueryProvider`, nav access, and bilingual copy keys | wiring | Nazarii Lesniak | M | T6, T12 | done | COMMIT |
| T15 | Build `MetricCard`, SVG/CSS chart primitives, `ConfirmDialog` mobile sheet, and update `design-system.md` | ui | Nazarii Lesniak | M | — | done | COMMIT |
| T16 | Build `SCR-01` Onboarding, `SCR-02` Switcher cache clear, and `SCR-03` Sandbox Reset dialog UI | ui | Nazarii Lesniak | M | T11, T13, T14, T15 | done | COMMIT |
| T17 | Build `SCR-05` solo Settings/Staff and `SCR-06` Danger Zone conflict UI | ui | Nazarii Lesniak | M | T9, T14, T16 | done | COMMIT |
| T18 | Build `SCR-04` Operational Overview UI with 9 s / 90 s idle-gated polling | ui | Nazarii Lesniak | M | T13, T14, T15 | done | COMMIT |
| T19 | Build `SCR-07` Analytical Dashboard UI with URL filters and manual refresh | ui | Nazarii Lesniak | M | T13, T14, T15 | done | COMMIT |
| T20 | Verify cross-module integration, 100/200/10k latency benchmark, and Playwright desktop/mobile E2E | tests | Nazarii Lesniak | M | T3, T13, T14, T16, T17, T18, T19 | done | COMMIT |

**Total:** 20 tasks, ~10–12 person-days (single-engineer estimate; parallelizable across waves).
