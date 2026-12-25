# Tracker — cycle-counts-audit

> Status of every task in the epic. `implement` updates **Status** and **Step** after every
> subagent it runs (and commits them with the task), so this table shows where the run is right now.
> Status: `todo` · `in_progress` · `blocked` · `review` · `done`.
> Step: `SELECT` · `RED` · `GREEN` · `REFACTOR` · `GATE` · `REVIEW` · `COMMIT` (`—` before the task starts).
> A `blocked` row carries its reason in Step, e.g. `GATE — lint red after 3 retries`.

| # | Task | Layer | Owner | Estimate | Blocked by | Status | Step |
|---|---|---|---|---|---|---|---|
| T1 | Promote freeze-hold and task-audit migrations with Drizzle schema | migration | Nazarii Lesniak | S | — | done | COMMIT |
| T2 | Promote audit schema migrations and Drizzle definitions | migration | Nazarii Lesniak | M | T1 | done | COMMIT |
| T3 | Implement audit domain rules, reason codes, and Zod schemas | domain | Nazarii Lesniak | M | — | done | COMMIT |
| T4 | Implement origin-tagged bin freeze holds in topology | infra | Nazarii Lesniak | M | T1 | done | COMMIT |
| T5 | Extend tasks module for blind recount campaigns and reclaim | infra | Nazarii Lesniak | M | T1 | done | COMMIT |
| T6 | Add inventory audit settlement facade and auditor read redaction | app | Nazarii Lesniak | M | T1, T3 | done | COMMIT |
| T7 | Add warehouses SoD counter, auditor revoke guard, and nav access | app | Nazarii Lesniak | S | T3 | done | COMMIT |
| T8 | Build audit Drizzle repositories, redacted queries, and test fixtures | infra | Nazarii Lesniak | M | T2, T3 | done | COMMIT |
| T9 | Implement campaign launch/cancel and blind recount use cases | app | Nazarii Lesniak | M | T3, T4, T5, T6, T7, T8 | done | COMMIT |
| T10 | Implement adjustment settlement, freeze-hold facades, and audit service | app | Nazarii Lesniak | M | T6, T7, T8, T9 | done | COMMIT |
| T11 | Wire cross-module IoC hooks and non-redacted prior-view logging | wiring | Nazarii Lesniak | S | T4, T5, T6, T10 | done | COMMIT |
| T12 | Expose campaign and recount API routes, Server Actions, and error map | ports | Nazarii Lesniak | M | T10 | done | COMMIT |
| T13 | Expose adjustment and freeze-hold API routes and Server Actions | ports | Nazarii Lesniak | M | T10, T12 | done | COMMIT |
| T14 | Add bilingual audit copy, idle-gated polling hook, and draft store | ui | Nazarii Lesniak | S | T10 | done | COMMIT |
| T15 | Build SCR-01 Campaigns Directory and SCR-02 Launch Campaign Dialog | ui | Nazarii Lesniak | M | T12, T14, T18 | done | COMMIT |
| T16 | Build SCR-03 Recount Queue and SCR-04 Blind Count Execution Terminal | ui | Nazarii Lesniak | M | T12, T14, T18 | done | COMMIT |
| T17 | Build SCR-05 Adjustments Queue and SCR-06 Review & Settlement UI | ui | Nazarii Lesniak | M | T13, T14 | done | COMMIT |
| T18 | Build SCR-07 Reclaim & Freeze Hold Dialog and Bin detail hold panel | ui | Nazarii Lesniak | M | T13, T14 | done | COMMIT |
| T19 | Add PostgreSQL 18 concurrency, hold-coexistence, and secrecy tests | tests | Nazarii Lesniak | M | T11, T15, T16, T17, T18 | done | COMMIT (NON-red PG18 offline) |
| T20 | Add Playwright desktop and mobile E2E tests for cycle-counts-audit | tests | Nazarii Lesniak | M | T11, T15, T16, T17, T18 | done | COMMIT (NON-red E2E offline) |

**Total:** 20 tasks, ~11–13 person-days (solo sequential; ~5–6 days critical path with parallel lanes).
