# Tracker — ui-ux-overhaul-and-guide

> Status of every task in the epic. `implement` updates **Status** and **Step** after every
> subagent it runs (and commits them with the task), so this table shows where the run is right now.
> Status: `todo` · `in_progress` · `blocked` · `review` · `done`.
> Step: `SELECT` · `RED` · `GREEN` · `REFACTOR` · `GATE` · `REVIEW` · `COMMIT` (`—` before the task starts).

| # | Task | Layer | Owner | Estimate | Blocked by | Status | Step |
|---|---|---|---|---|---|---|---|
| T1 | Promote migration 0054 dropping warehouses.timezone and update warehouses schema and CRUD | migration | Nazarii Lesniak | M | — | done | COMMIT |
| T2 | Refactor auth sign-up to 3 fields with pre-Better-Auth auto-username and OAuth allowlist | app | Nazarii Lesniak | M | — | done | COMMIT |
| T3 | Extend shared UI primitives and add SettingsSectionCard | ui | Nazarii Lesniak | M | — | done | COMMIT |
| T4 | Standardize 6 operational modules to UTC and clean Sandbox Reset copy | app | Nazarii Lesniak | L | T1 | done | COMMIT |
| T5 | Register 13th guide i18n catalog, rename Recount Queue copy, and add guide domain filter | wiring | Nazarii Lesniak | M | T3 | done | COMMIT |
| T6 | Overhaul public pages, 1-step pricing modal, and compact skeleton-free auth screens | ui | Nazarii Lesniak | M | T2, T3 | done | COMMIT |
| T7 | Upgrade viewport-locked WorkspaceShell, localStorage sidebar, and centered CommandPalette | ui | Nazarii Lesniak | L | T3, T5 | done | COMMIT |
| T8 | Embed Account Settings in workspace shell with deterministic /account resolver and 0-warehouse fallback | ui | Nazarii Lesniak | M | T2, T3, T7 | done | COMMIT |
| T9 | Redesign Warehouse Settings with 9-role Switcher and timezone-free Onboarding | ui | Nazarii Lesniak | M | T1, T3, T4, T7 | done | COMMIT |
| T10 | Fix Topology alphabetical 2-col Zone cards, left-aligned Bin table, and Inventory toolbar/filter | ui | Nazarii Lesniak | M | T3, T4 | done | COMMIT |
| T11 | Build searchable 2-column WMS Glossary and role-scoped A-to-Z System Guide pages | ui | Nazarii Lesniak | M | T5, T7 | done | COMMIT |
| T12 | Add desktop+mobile Playwright E2E coverage and run full CI verification gate | tests | Nazarii Lesniak | M | T4, T6, T7, T8, T9, T10, T11 | done | COMMIT |

**Total:** 12 tasks, ~8 person-days.
