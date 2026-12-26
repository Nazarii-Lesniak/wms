# Tracker — landing-pricing-brand

> Status of every task in the epic. `implement` updates **Status** and **Step** after every
> subagent it runs (and commits them with the task), so this table shows where the run is right now.
> Status: `todo` · `in_progress` · `blocked` · `review` · `done`.
> Step: `SELECT` · `RED` · `GREEN` · `REFACTOR` · `GATE` · `REVIEW` · `COMMIT` (`—` before the task starts).
> A `blocked` row carries its reason in Step, e.g. `GATE — lint red after 3 retries`.

| # | Task | Layer | Owner | Estimate | Blocked by | Status | Step |
|---|---|---|---|---|---|---|---|
| T1 | Add SEO helpers, crawler routes, and proxy noindex + direct invalid-locale 404 | wiring | Tech Lead | M | — | done | COMMIT |
| T2 | Extend `roles.ts` RBAC navigation registry and prepare bilingual `messages/{uk,en}.json` copy | wiring | Nazarii Lesniak | M | — | done | COMMIT |
| T3 | Roll out WCAG-compliant Industrial Slate + Cobalt tokens, `Manrope`/`Inter` fonts, and base layout metadata | ui | Frontend Lead | S | — | done | COMMIT |
| T4 | Build `RackLoopLogo` (SVG + Motion 15) and commit static `public/og/rackloop-{uk,en}.png` | ui | Frontend Lead | M | T3 | done | COMMIT |
| T5 | Build `PublicHeader` (with `< 768 px` mobile menu) and `PublicFooter` | ui | Frontend Lead | M | T2, T3, T4 | done | COMMIT |
| T6 | Build `SimulatedUpgradeDialog` (`SCR-04`) and `CommandPalette` (`SCR-08`) | ui | Frontend Lead | M | T2, T3 | done | COMMIT |
| T7 | Build `SCR-01` Public Landing Page (`/[locale]/page.tsx`) | ui | Frontend Lead | M | T1, T2, T4, T5 | done | COMMIT |
| T8 | Build `SCR-02` Product Overview and `SCR-03` Pricing Matrix (`features` & `pricing`) | ui | Frontend Lead | M | T1, T2, T4, T5, T6 | done | COMMIT |
| T9 | Roll out brand mark, honest `"View plans"` link, and `PRIVATE_ROBOTS` across `SCR-05`, `SCR-06`, and private routes | ui | Frontend Lead | M | T1, T2, T3, T4 | done | COMMIT |
| T10 | Upgrade `SCR-07` workspace shell with `RackLoopLogo`, WCAG active-nav tokens, drawer coordination, and `CommandPalette` | ui | Frontend Lead | M | T2, T3, T4, T6 | done | COMMIT |
| T11 | Build `SCR-09` and `SCR-10` localized and standalone Ukrainian recovery screens | ui | Frontend Lead | S | T1, T2, T3, T4 | done | COMMIT |
| T12 | Register 5 new UI primitives in `docs/design-system.md` | docs | Frontend Lead | S | T4, T5, T6, T10 | done | COMMIT |
| T13 | Update smoke/auth E2E specs and verify contrast, CLS, KeyK scanner safety, SEO, and recovery | tests | Tech Lead | M | T7, T8, T9, T10, T11, T12 | done | COMMIT |

**Total:** 13 tasks, ~7 person-days (5 waves, 0 migrations, 0 new API endpoints).
