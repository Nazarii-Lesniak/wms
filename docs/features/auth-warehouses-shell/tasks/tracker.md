# Tracker — auth-warehouses-shell

> Status of every task in the epic. `implement` updates **Status** and **Step** after every
> subagent it runs (and commits them with the task), so this table shows where the run is right now.
> Status: `todo` · `in_progress` · `blocked` · `review` · `done`.
> Step: `SELECT` · `RED` · `GREEN` · `REFACTOR` · `GATE` · `REVIEW` · `COMMIT` (`—` before the task starts).
> A `blocked` row carries its reason in Step, e.g. `GATE — lint red after 3 retries`.

| # | Task | Layer | Owner | Estimate | Blocked by | Status | Step |
|---|---|---|---|---|---|---|---|
| T1 | Promote auth core and rate-limit SQL migrations and Drizzle auth schema | migration | Nazarii Lesniak | S | — | done | COMMIT |
| T2 | Promote warehouses, memberships, invitations, and FK SQL migrations and Drizzle schema | migration | Nazarii Lesniak | S | T1 | done | COMMIT |
| T3 | Implement auth domain invariants, rate-limit policy, and extend APP_ERROR_CODES | domain | Nazarii Lesniak | S | — | done | COMMIT |
| T4 | Implement 9-role hierarchy, quota/owner/last-admin invariants, and ActiveWorkProviderPort | domain | Nazarii Lesniak | M | — | done | COMMIT |
| T5 | Populate approved uk/en microcopy catalogs and Light/Dark @theme tokens | ui | Nazarii Lesniak | S | — | done | COMMIT |
| T6 | Install Better Auth 1.7+, wire Drizzle adapter, bidirectional collision hooks, and PG rate-limit repo | infra | Nazarii Lesniak | M | T1, T3 | done | COMMIT |
| T7 | Implement auth use cases and public auth facade | app | Nazarii Lesniak | M | T6 | done | COMMIT |
| T8 | Implement Drizzle repositories for warehouses, memberships, and invitations with SELECT FOR UPDATE | infra | Nazarii Lesniak | M | T2, T4 | done | COMMIT |
| T9 | Implement warehouse lifecycle, shell context, and active-role switch use cases | app | Nazarii Lesniak | M | T7, T8 | done | COMMIT |
| T10 | Implement staff management, rate-limited direct-add, and single-use invitation use cases | app | Nazarii Lesniak | M | T7, T8 | done | COMMIT |
| T11 | Build 13 shared UI primitives in src/shared/ui and register them in docs/design-system.md | ui | Nazarii Lesniak | L | T5 | done | COMMIT |
| T12 | Wire Better Auth HTTP route, src/proxy.ts guards, auth Server Actions, and SCR-01/SCR-02/SCR-09 | ports | Nazarii Lesniak | L | T7, T11 | done | COMMIT |
| T13 | Build SCR-03 (Invite Redemption), SCR-04 (Onboarding), and SCR-10 (Create Warehouse Dialog) | ui | Nazarii Lesniak | M | T9, T10, T11 | done | COMMIT |
| T14 | Build SCR-05 (Adaptive Workspace Shell & Overview) and SCR-06 (Upcoming Module Placeholders) | ui | Nazarii Lesniak | L | T9, T11, T13 | done | COMMIT |
| T15 | Build SCR-07 (Staff & Invitations Management) and SCR-08 (Warehouse Settings, Danger Zone, Leave) | ui | Nazarii Lesniak | L | T9, T10, T11, T14 | done | COMMIT |
| T16 | Add PostgreSQL 18 concurrency/security integration tests and desktop + 360px mobile Playwright E2E suite | tests | Nazarii Lesniak | M | T12, T13, T14, T15 | done | COMMIT |

**Total:** 16 tasks, ~10 person-days.
