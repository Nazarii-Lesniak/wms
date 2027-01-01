# Tracker — global-ux-shell-dashboards-labels

> Status of every task in the epic. `implement` updates **Status** and **Step** after every
> subagent it runs (and commits them with the task), so this table shows where the run is right now.
> Status: `todo` · `in_progress` · `blocked` · `review` · `done`.
> Step: `SELECT` · `RED` · `GREEN` · `REFACTOR` · `GATE` · `REVIEW` · `COMMIT` (`—` before the task starts).
> A `blocked` row carries its reason in Step, e.g. `GATE — lint red after 3 retries`.

| # | Task | Layer | Owner | Estimate | Blocked by | Status | Step |
|---|---|---|---|---|---|---|---|
| T1 | Add LocalTimestamp and standardize shared form, filter, modal, and table primitives | ui | Nazarii Lesniak | M | — | done | COMMIT |
| T2 | Upgrade ConfirmDialog with permanent-delete autofocus and pre-check blocker support | ui | Nazarii Lesniak | S | — | done | COMMIT |
| T3 | Refactor ActiveWorkProviderPort to structured ActiveWorkItem[] and wire task + cart lookup | wiring | Nazarii Lesniak | M | — | done | COMMIT |
| T4 | Extend Operational Overview projections and add role-gated instant-scan lookup | app | Nazarii Lesniak | M | — | done | COMMIT |
| T5 | Align Workspace Shell header/sidebar and upgrade localized multi-role ActiveCartBanner | ui | Nazarii Lesniak | M | T1, T3 | done | COMMIT |
| T6 | Preserve /settings on warehouse switch and enforce Settings metadata/quota UX | ui | Nazarii Lesniak | S | — | done | COMMIT |
| T7 | Rebuild Operational Overview dashboards for all 9 roles and remove 9s copy | ui | Nazarii Lesniak | L | T1, T4 | done | COMMIT |
| T8 | Rebuild LabelPrintDialog, SVG preview, and PDF layout into 820px 2-column print tool | ui | Nazarii Lesniak | M | T1 | done | COMMIT |
| T9 | Run bilingual parity, WCAG contrast, integration secrecy/scan, and desktop/mobile E2E verification | tests | Nazarii Lesniak | M | T1, T2, T3, T4, T5, T6, T7, T8 | done | COMMIT |

**Total:** 9 tasks, ~4.5 person-days.
