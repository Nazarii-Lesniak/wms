# Tracker — inventory-ledger

> Status of every task in the epic. `implement` updates **Status** and **Step** after every
> subagent it runs (and commits them with the task), so this table shows where the run is right now.
> Status: `todo` · `in_progress` · `blocked` · `review` · `done`.
> Step: `SELECT` · `RED` · `GREEN` · `REFACTOR` · `GATE` · `REVIEW` · `COMMIT` (`—` before the task starts).
> A `blocked` row carries its reason in Step, e.g. `GATE — lint red after 3 retries`.

| # | Task | Layer | Owner | Estimate | Blocked by | Status | Step |
|---|---|---|---|---|---|---|---|
| T1 | Promote inventory-ledger SQL migrations and Drizzle schema | migration | Backend Lead | M | — | done | COMMIT |
| T2 | Implement inventory domain invariants, capacity math, putaway cascade, and FEFO/FIFO selector | domain | Backend Lead | L | — | done | COMMIT |
| T3 | Build Stock Quant, Ledger, Putaway Rule, and Expected Commitment Drizzle repositories | infra | Backend Lead | L | T1, T2 | done | COMMIT |
| T4 | Implement PostgreSQL sliding-window write rate limiter and read/query repositories | infra | Backend Lead | M | T1, T2 | done | COMMIT |
| T5 | Implement Putaway Rule CRUD and lifecycle use cases | app | Backend Lead | M | T2, T3, T4 | done | COMMIT |
| T6 | Implement Lost & Found adjustments and Manual Bin-to-Bin Move use cases | app | Backend Lead | L | T2, T3, T4 | done | COMMIT |
| T7 | Implement FEFO/FIFO Allocation, Release, and Read-Only Preview use cases | app | Backend Lead | M | T2, T3, T4 | done | COMMIT |
| T8 | Implement Putaway Suggestion, Expected Commitment, Soft Freeze Redirect, and Virtual Posting use cases | app | Backend Lead | L | T2, T3, T4 | done | COMMIT |
| T9 | Implement Inventory cross-context IoC adapters and wire dual-tier facade + instrumentation | wiring | Tech Lead | M | T5, T6, T7, T8 | done | COMMIT |
| T10 | Wire sibling hooks in warehouses roles, topology occupancy/freeze redirect, and catalog usage checks | ports | Tech Lead | M | T9 | done | COMMIT |
| T11 | Implement Inventory Zod schemas, error mapping, Server Actions, and uk/en i18n catalog | ports | Fullstack Lead | M | T9 | done | COMMIT |
| T12 | Build Inventory Stock & Reconciliation page (SCR-01) and Stock Ledger History page (SCR-02) | ui | Frontend Lead | M | T10, T11 | done | COMMIT |
| T13 | Build Manual Move (SCR-03), Lost & Found Adjustment (SCR-04), and FEFO Preview (SCR-08) dialogs | ui | Frontend Lead | M | T11 | done | COMMIT |
| T14 | Build Putaway Rules Directory (SCR-05) and Rule Create/Edit/Lifecycle dialogs (SCR-06, SCR-07) | ui | Frontend Lead | M | T11 | done | COMMIT |
| T15 | Add PostgreSQL 18 integration, concurrency, and cross-context lock test suite | tests | QA / Backend Lead | L | T10 | done | COMMIT |
| T16 | Add Playwright desktop and mobile (Pixel 7) E2E tests for SCR-01..SCR-08 | tests | QA / Frontend Lead | M | T12, T13, T14 | done | COMMIT |
| T17 | Fix FEFO equal-expiry tie-break and enforce PostgreSQL INT4 bounds in domain | domain | Backend Lead | S | — | done | COMMIT |
| T18 | Fix putaway FOR UPDATE locking, Soft Freeze batch locks, receipt commitment validation, and category reactivation | app | Backend Lead | M | T17 | done | COMMIT |
| T19 | Fix query cursors, UUID param validation, OpenAPI DTO alignment, and non-abbreviated names | infra | Backend Lead | M | T18 | done | COMMIT |
| T20 | Enforce INT4 Zod bounds, align Server Actions/search parsers, and localize all uk/en inventory microcopy | ports | Fullstack Lead | M | T19 | done | COMMIT |
| T21 | Bring SCR-01..SCR-08 UI to full manifest parity, 3-way barcode scan, and component state test coverage | ui | Frontend Lead | L | T20 | done | COMMIT |
| T22 | Fix integration and Playwright E2E role switches, assertions, and AC-02 coverage | tests | QA / Fullstack Lead | M | T18, T21 | done | COMMIT |
| T23 | Rename _loc and _wh_ SQL index names to full non-abbreviated identifiers | migration | Backend Lead | S | — | done | COMMIT |
| T24 | Serialize freeze/putaway/rule locks, re-check Soft Freeze capacity, prevent phantom zero quants, and check post-addition INT4 overflow | app | Backend Lead | M | T23 | done | COMMIT |
| T25 | Fix microsecond cursors, locationId ledger filter, ::bigint sums, and nested UUID service guards | infra | Backend Lead | M | T24 | done | COMMIT |
| T26 | Translate domain fieldErrors in error-mapping and complete uk/en i18n keys | ports | Fullstack Lead | S | T25 | done | COMMIT |
| T27 | Add FormDialog noValidate, PutawayRuleFormDialog Number() parsing, localized loadingLabel, and missing component tests | ui | Frontend Lead | M | T26 | done | COMMIT |
| T28 | Fix softFreezeBin role and E2E dynamic rule steps, and expand PG 18 integration coverage | tests | QA / Fullstack Lead | M | T24, T25, T27 | done | COMMIT |
| T29 | Rename chk_stock_quants_cart_user_no_alloc_expected SQL CHECK constraint | migration | Backend Lead | S | — | done | COMMIT |
| T30 | Harden Soft Freeze mixing/INT4/rollback, unweighed putaway candidates, FEFO/expected atomicity, and SKU warehouse locks | app | Backend Lead | M | T29 | done | COMMIT |
| T31 | Check expected_commitments in occupancy/batch guards, add ledger batch search, and reject rollover cursor dates | infra | Backend Lead | M | T30 | done | COMMIT |
| T32 | Fix SCR-08 excluded-lots error DataTable, SCR-02 batch/location filters, SCR-06 edit SKU default, and SCR-07 fallback reset | ui | Frontend Lead | M | T31 | done | COMMIT |
| T33 | Make Soft Freeze/cursor integration assertions unconditional, expand PG 18 coverage, and scope E2E SCR-02 locators | tests | QA / Fullstack Lead | M | T30, T31, T32 | done | COMMIT |
| T34 | Rename abbreviated TypeScript identifiers and apply Biome check formatting | wiring | Tech Lead | S | T33 | done | COMMIT |
| T35 | Fix Soft Freeze Pass 2 Tier 4 mixing re-check and add lockWarehouseForUpdate in updateBin | app | Backend Lead | S | — | done | COMMIT |
| T36 | Bound priorityRank to MAX_POSTGRES_INT4 in decodePutawayRuleCursor | infra | Backend Lead | S | T35 | done | COMMIT |
| T37 | Remove unguarded conditional assertions and fix Playwright strict-mode locator | tests | QA / Fullstack Lead | S | T35, T36 | done | COMMIT |
| T38 | Rename residual abbreviated TypeScript identifiers and repair tracker.md table | wiring | Tech Lead | S | T37 | done | COMMIT |
| T39 | Reject year 0000 in parseStrictUtcIsoTimestamp to prevent PostgreSQL SQLSTATE 22008 | infra | Backend Lead | S | T36 | done | COMMIT |

**Total:** 39 tasks.
