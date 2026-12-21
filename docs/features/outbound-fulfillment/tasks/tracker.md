# Tracker — outbound-fulfillment

> Status of every task in the epic. `implement` updates **Status** and **Step** after every
> subagent it runs (and commits them with the task), so this table shows where the run is right now.
> Status: `todo` · `in_progress` · `blocked` · `review` · `done`.
> Step: `SELECT` · `RED` · `GREEN` · `REFACTOR` · `GATE` · `REVIEW` · `COMMIT` (`—` before the task starts).
> A `blocked` row carries its reason in Step, e.g. `GATE — lint red after 3 retries`.

| # | Task | Layer | Owner | Estimate | Blocked by | Status | Step |
|---|---|---|---|---|---|---|---|
| T1 | Promote outbound-fulfillment SQL migrations and Drizzle schemas | migration | Backend Lead | M | — | done | COMMIT |
| T2 | Implement outbound and tasks domain state machines and invariants | domain | Backend Lead | M | — | done | COMMIT |
| T3 | Extend shared LabelPrintDialog with shipping_parcel 1/N..N/N mode | ui | Frontend Lead | S | — | done | COMMIT |
| T4 | Extend auth, inventory, topology, and warehouses cross-module facades | infra | Backend Lead | M | T1, T2 | done | COMMIT |
| T5 | Build outbound Drizzle repositories and extend tasks repositories | infra | Backend Lead | M | T1, T2 | done | COMMIT |
| T6 | Implement outbound order CRUD, FEFO/FIFO allocation, cancel, and VIP use cases | app | Backend Lead | M | T2, T4, T5 | done | COMMIT |
| T7 | Implement outbound picking and atomic Short-Pick recovery use cases | app | Backend Lead | M | T2, T4, T5 | done | COMMIT |
| T8 | Implement Checker verify/discrepancy, supervisor hold, Packer, and Shipped use cases | app | Backend Lead | M | T2, T4, T5 | done | COMMIT |
| T9 | Extend tasks application use cases for pick, two-mode reclaim, and Putback | app | Backend Lead | M | T2, T4, T5 | done | COMMIT |
| T10 | Wire outbound AC-16 IoC ports in src/instrumentation.ts and public barrel | wiring | Tech Lead | S | T4, T5, T6, T7, T8, T9 | done | COMMIT |
| T11 | Implement outbound and tasks Route Handlers and Server Actions | ports | Backend Lead | M | T6, T7, T8, T9 | done | COMMIT |
| T12 | Build Outbound Orders Directory (SCR-01), Create/Edit (SCR-02), and Supervisor Dialog (SCR-09) | ui | Frontend Lead | M | T3, T10, T11 | done | COMMIT |
| T13 | Build Snake-Route Picking Terminal (SCR-04) | ui | Frontend Lead | M | T10, T11 | done | COMMIT |
| T14 | Build Checker (SCR-05), Packer (SCR-06/SCR-07), and Loader/Shipper (SCR-08) terminals | ui | Frontend Lead | M | T3, T10, T11 | done | COMMIT |
| T15 | Extend Picking & Putback Queue (SCR-03) and build Putback Terminal (SCR-10) | ui | Frontend Lead | M | T3, T10, T11 | done | COMMIT |
| T16 | Add PostgreSQL 18 concurrency integration suite and Playwright desktop/mobile E2E tests | tests | QA / Tech Lead | M | T10, T11, T12, T13, T14, T15 | done | COMMIT |

**Total:** 16 tasks, ~11 person-days.
