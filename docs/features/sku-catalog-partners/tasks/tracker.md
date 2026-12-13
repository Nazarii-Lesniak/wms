# Tracker — sku-catalog-partners

> Status of every task in the epic. `implement` updates **Status** and **Step** after every
> subagent it runs (and commits them with the task), so this table shows where the run is right now.
> Status: `todo` · `in_progress` · `blocked` · `review` · `done`.
> Step: `SELECT` · `RED` · `GREEN` · `REFACTOR` · `GATE` · `REVIEW` · `COMMIT` (`—` before the task starts).
> A `blocked` row carries its reason in Step, e.g. `GATE — lint red after 3 retries`.

| # | Task | Layer | Owner | Estimate | Blocked by | Status | Step |
|---|---|---|---|---|---|---|---|
| T1 | Promote catalog SQL migrations (01–08) and add Drizzle schema | migration | Nazarii Lesniak | S | — | done | COMMIT |
| T2 | Implement catalog domain normalization, capabilities, invariants, and error helpers | domain | Nazarii Lesniak | M | — | done | COMMIT |
| T3 | Expose topology Bin canonical address lookup, 9-role catalog/partners nav, and Action upload limit | wiring | Nazarii Lesniak | S | — | done | COMMIT |
| T4 | Materialize shared StoragePort, raster header-byte validator, and UploadThing adapter | infra | Nazarii Lesniak | M | — | done | COMMIT |
| T5 | Build 3 new shared UI primitives, register in design system, and add uk/en microcopy | ui | Nazarii Lesniak | M | — | done | COMMIT |
| T6 | Implement Drizzle category, SKU, barcode registry, and packaging repositories | infra | Nazarii Lesniak | M | T1, T2 | done | COMMIT |
| T7 | Implement Drizzle batch, append-only hold event, partner, and upload rate-limit repositories | infra | Nazarii Lesniak | M | T1, T2 | done | COMMIT |
| T8 | Define CatalogUsagePort and implement SKU Category, SKU lifecycle, quota, and thumbnail use cases | app | Nazarii Lesniak | M | T2, T4, T6 | done | COMMIT |
| T9 | Implement SKU Packaging conversion use cases and barcode registry checks | app | Nazarii Lesniak | M | T2, T6, T8 | done | COMMIT |
| T10 | Implement Batch registration and Supervisor Batch Hold use cases | app | Nazarii Lesniak | M | T2, T7, T8 | done | COMMIT |
| T11 | Implement unified Partners and read-only catalog query use cases | app | Nazarii Lesniak | M | T2, T6, T7, T8 | done | COMMIT |
| T12 | Wire catalog service root, public facade, Zod schemas, Server Actions, and error mapping | ports | Nazarii Lesniak | M | T3, T4, T8, T9, T10, T11 | done | COMMIT |
| T13 | Build SCR-03 (SKU Create/Edit Form) and SCR-04 (SKU Categories Manager) dialogs | ui | Nazarii Lesniak | M | T5, T12 | done | COMMIT |
| T14 | Build SCR-05 (Packaging Form), SCR-06 (Batch Form), and SCR-07 (Batch Hold Dialog) dialogs | ui | Nazarii Lesniak | M | T5, T12 | done | COMMIT |
| T15 | Build SCR-08 (Partners Directory) page and SCR-09 (Partner Form) dialog | ui | Nazarii Lesniak | M | T3, T5, T12 | done | COMMIT |
| T16 | Build SCR-01 (Catalog & SKU List) and SCR-02 (SKU Detail & Sub-resources) pages | ui | Nazarii Lesniak | M | T3, T5, T12, T13, T14, T15 | done | COMMIT |
| T17 | Add PostgreSQL 18 concurrency/security integration tests and desktop + mobile Playwright E2E suite | tests | Nazarii Lesniak | M | T1, T15, T16 | in_progress | RED |

**Total:** 17 tasks, ~9–11 person-days (6 parallel waves).
