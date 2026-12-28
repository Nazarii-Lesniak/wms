# Tracker — locale-domains-copy-audit

> Status of every task in the epic. `implement` updates **Status** and **Step** after every
> subagent it runs (and commits them with the task), so this table shows where the run is right now.
> Status: `todo` · `in_progress` · `blocked` · `review` · `done`.
> Step: `SELECT` · `RED` · `GREEN` · `REFACTOR` · `GATE` · `REVIEW` · `COMMIT` (`—` before the task starts).
> A `blocked` row carries its reason in Step, e.g. `GATE — lint red after 3 retries`.

| # | Task | Layer | Owner | Estimate | Blocked by | Status | Step |
|---|---|---|---|---|---|---|---|
| T1 | Split monolithic locale catalogs into 12 domain files and add shared i18n loader | wiring | Nazarii Lesniak | M | — | done | COMMIT |
| T2 | Remove decorative public/dialog badges and rewrite public bilingual copy | ui | Nazarii Lesniak | S | T1 | done | COMMIT |
| T3 | Audit and rewrite workspace domain locale catalogs with canonical WMS terms | ui | Nazarii Lesniak | M | T1 | done | COMMIT |
| T4 | Align root CONTEXT.md glossary with canonical UK and EN display labels | docs | Nazarii Lesniak | S | — | done | COMMIT |
| T5 | Sync text-coupled unit and Playwright E2E tests and run full verification | tests | Nazarii Lesniak | M | T2, T3, T4 | done | COMMIT |

**Total:** 5 tasks, ~2 person-days.
