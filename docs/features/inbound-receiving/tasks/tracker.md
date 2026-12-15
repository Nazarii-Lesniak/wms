# Tracker — inbound-receiving

> Status of every task in the epic. `implement` updates **Status** and **Step** after every
> subagent it runs (and commits them with the task), so this table shows where the run is right now.
> Status: `todo` · `in_progress` · `blocked` · `review` · `done`.
> Step: `SELECT` · `RED` · `GREEN` · `REFACTOR` · `GATE` · `REVIEW` · `COMMIT` (`—` before the task starts).
> A `blocked` row carries its reason in Step, e.g. `GATE — lint red after 3 retries`.

| # | Task | Layer | Owner | Estimate | Blocked by | Status | Step |
|---|---|---|---|---|---|---|---|
| T1 | Promote inbound-receiving SQL migrations and Drizzle schemas | migration | Backend Lead | M | — | done | COMMIT |
| T2 | Implement inbound and tasks domain state machines and invariants | domain | Backend Lead | M | — | done | COMMIT |
| T3 | Build shared browser-local label generator and idle/visibility polling hook | ui | Frontend Lead | M | — | done | COMMIT |
| T4 | Extend auth, catalog, topology, and inventory cross-module facades | infra | Backend Lead | M | T1, T2 | done | COMMIT |
| T5 | Build inbound and tasks Drizzle repositories with SKIP LOCKED | infra | Backend Lead | M | T1, T2 | done | COMMIT |
| T6 | Implement inbound application use cases and public barrel | app | Backend Lead | M | T4, T5 | done | COMMIT |
| T7 | Implement tasks application use cases and public barrel | app | Backend Lead | M | T4, T5 | done | COMMIT |
| T8 | Wire Composition Root in src/instrumentation.ts and warehouses guards | wiring | Tech Lead | S | T6, T7 | done | COMMIT |
| T9 | Implement inbound, tasks, and label-metadata Route Handlers and Server Actions | ports | Backend Lead | M | T6, T7 | done | COMMIT |
| T10 | Build Inbound ASNs Directory (SCR-01) and ASN Create/Edit Form (SCR-02) | ui | Frontend Lead | M | T3, T8, T9 | done | COMMIT |
| T11 | Build Dock Receiving (SCR-03), Discrepancy (SCR-05), and Quarantine (SCR-06) | ui | Frontend Lead | L | T3, T8, T9 | done | COMMIT |
| T12 | Build Putaway Queue (SCR-07), Execution (SCR-08), and Reclaim Dialog (SCR-09) | ui | Frontend Lead | M | T3, T8, T9 | done | COMMIT |
| T13 | Add PostgreSQL 18 concurrency integration suite and Playwright E2E tests | tests | QA / Tech Lead | M | T8, T9, T10, T11, T12 | done | COMMIT |

**Total:** 13 tasks, ~8.5 person-days.
