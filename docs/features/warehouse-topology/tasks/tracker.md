# Tracker — warehouse-topology

> Status of every task in the epic. `implement` updates **Status** and **Step** after every
> subagent it runs (and commits them with the task), so this table shows where the run is right now.
> Status: `todo` · `in_progress` · `blocked` · `review` · `done`.
> Step: `SELECT` · `RED` · `GREEN` · `REFACTOR` · `GATE` · `REVIEW` · `COMMIT` (`—` before the task starts).
> A `blocked` row carries its reason in Step, e.g. `GATE — lint red after 3 retries`.

| # | Task | Layer | Owner | Estimate | Blocked by | Status | Step |
|---|---|---|---|---|---|---|---|
| T1 | Promote topology SQL migrations (01–04) and add Drizzle schema | migration | Nazarii Lesniak | S | — | done | COMMIT |
| T2 | Implement topology domain invariants, snake-route generator, and freeze unions | domain | Nazarii Lesniak | M | — | done | COMMIT |
| T3 | Extend warehouses facade with lockWarehouseForUpdate and 9-role topology nav | wiring | Nazarii Lesniak | S | — | done | COMMIT |
| T4 | Build 4 new shared UI primitives, register in design system, and add uk/en microcopy | ui | Nazarii Lesniak | M | — | done | COMMIT |
| T5 | Implement Drizzle topology repositories and sliding-window bulk rate-limit repository | infra | Nazarii Lesniak | M | T1, T2 | done | COMMIT |
| T6 | Implement Zone CRUD, individual Bin CRUD, and read-only topology query use cases | app | Nazarii Lesniak | M | T2, T3, T5 | done | COMMIT |
| T7 | Implement BinOccupancyPort, Bulk Bin Generator, Bin lifecycle, and Soft Freeze use cases | app | Nazarii Lesniak | M | T2, T3, T5 | done | COMMIT |
| T8 | Wire topology service, public facade, Zod schemas, Server Actions, and error mapping | ports | Nazarii Lesniak | M | T6, T7 | done | COMMIT |
| T9 | Build SCR-02 (Zone Form), SCR-04 (Bin Form), and SCR-05 (Bulk Bin Generator) dialogs | ui | Nazarii Lesniak | M | T4, T8 | done | COMMIT |
| T10 | Build SCR-06 (Lifecycle & Zone Delete Confirm) and SCR-07 (Soft Freeze / Unblock) dialogs | ui | Nazarii Lesniak | M | T4, T8 | done | COMMIT |
| T11 | Build SCR-01 (Topology Directory) and SCR-03 (Bin Detail & Freeze History) pages | ui | Nazarii Lesniak | M | T3, T4, T8, T9, T10 | done | COMMIT |
| T12 | Add PostgreSQL 18 concurrency/security integration tests and desktop + mobile Playwright E2E suite | tests | Nazarii Lesniak | M | T1, T11 | in_progress | RED |

**Total:** 12 tasks, ~6–7 person-days (4 parallel waves).
