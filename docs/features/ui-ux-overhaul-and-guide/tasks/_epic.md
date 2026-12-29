# Epic — ui-ux-overhaul-and-guide

> **Spec:** [spec.md](../spec.md) · **Design:** [sad.md](../sad.md) · **Data model:** [data-model.md](../data-model.md) · **API:** [openapi.yaml](../contracts/openapi.yaml) · **Screens:** [screens.md](../screens.md) · **ADRs:** [adr/](../adr/)

## Goal

Elevate `RackLoop` (Step 13 on the living roadmap) into a cohesive, self-explanatory bilingual (`uk` default, `en`) warehouse platform by streamlining auth & public conversion surfaces, retiring per-warehouse `timezone` completely in favor of uniform UTC across PostgreSQL and seven operational modules, embedding Account Settings and unconditional 9-role Warehouse Switcher into sectioned-card settings inside a viewport-locked workspace shell, fixing cross-screen modal/dropdown/Topology/Inventory layout defects, and shipping an in-app searchable `WMS Glossary` linked to a role-scoped A-to-Z `System Guide`.

## Scope

- **In:** `migration` (staged `01_drop_warehouses_timezone.{up,down}.sql` -> promoted to `migrations/`), `app` (`auth` 3-field signup & OAuth callback allowlist, 6 operational modules UTC unification), `wiring` (13th `guide.json` `next-intl` domain catalog + `warehouses` guide/nav wiring), `ui` (`src/shared/ui/*` primitives + `SettingsSectionCard` + `SCR-01`–`SCR-15`), `tests` (unit, integration, migration round-trip, contrast, locale parity, desktop + mobile Playwright E2E).
- **Out:** Core inventory ledger invariants, concurrency lock ordering, Free-tier numeric quotas (`1` Custom Warehouse, `5` Seats, `100` Bins, `200` SKUs), real payment checkout / Step 2 of `SimulatedUpgradeDialog`, hidden per-warehouse timezone storage, removing `Cancel` from operational floor confirmation modals, and external CMS/wiki tooling (`spec.md` §3).

## Task map

```mermaid
flowchart LR
    T1["T1 migration: drop timezone + warehouses"] --> T4["T4 app: 6 modules UTC + copy"]
    T1 --> T9["T9 ui: Warehouse Settings + Onboarding"]
    T2["T2 app: 3-field auth + OAuth allowlist"] --> T6["T6 ui: Public + Auth SCR-01..05"]
    T2 --> T8["T8 ui: Account Settings SCR-08..09"]
    T3["T3 ui: Shared UI + SettingsSectionCard"] --> T5["T5 wiring: guide.json + recount copy"]
    T3 --> T6
    T3 --> T7["T7 ui: WorkspaceShell + Palette SCR-07"]
    T3 --> T8
    T3 --> T9
    T3 --> T10["T10 ui: Topology + Inventory SCR-11..13"]
    T4 --> T9
    T4 --> T10
    T4 --> T12["T12 tests: E2E + full CI gate"]
    T5 --> T7
    T5 --> T11["T11 ui: Glossary + Guide SCR-14..15"]
    T6 --> T12
    T7 --> T8
    T7 --> T9
    T7 --> T11
    T7 --> T12
    T8 --> T12
    T9 --> T12
    T10 --> T12
    T11 --> T12
```

## Tasks

See [tracker.md](./tracker.md) for status. Machine contract: [tasks.json](../tasks.json).

| # | Task | Layer | Blocked by | DoD (short) |
|---|---|---|---|---|
| T1 | Promote migration 0054 dropping warehouses.timezone and update warehouses schema and CRUD | migration | — | Staged pair promoted, `up -> down -> up` passes, `warehouses` schema/CRUD timezone-free |
| T2 | Refactor auth sign-up to 3 fields with pre-Better-Auth auto-username and OAuth allowlist | app | — | 3-field signup, collision-retried username, isolation & allowlist unit/integration tests pass |
| T3 | Extend shared UI primitives and add SettingsSectionCard | ui | — | `ErrorAlert`, `ConfirmDialog` (`hideCancel`, `>=44px` pending `X`), `FormDialog`, `SelectField`, `SettingsSectionCard` tested & registered |
| T4 | Standardize 6 operational modules to UTC and clean Sandbox Reset copy | app | T1 | All 7 modules evaluate UTC boundaries, 0 timezone refs, ~50 fixtures & integration tests pass |
| T5 | Register 13th guide i18n catalog, rename Recount Queue copy, and add guide domain filter | wiring | T3 | 13-domain `messages-parity.test.ts` passes, `Recount Queue` copy & `guide.ts` role filter tested |
| T6 | Overhaul public pages, 1-step pricing modal, and compact skeleton-free auth screens | ui | T2, T3 | `SCR-01`–`SCR-05` match manifest, `(auth)` `loading.tsx` removed, unit/component tests pass |
| T7 | Upgrade viewport-locked WorkspaceShell, localStorage sidebar, and centered CommandPalette | ui | T3, T5 | `SCR-07` independent scroll, collapse/expand gestures, `Online`/`Offline`, `scrollIntoView` tested |
| T8 | Embed Account Settings in workspace shell with deterministic /account resolver and 0-warehouse fallback | ui | T2, T3, T7 | `SCR-08`/`SCR-09` sectioned cards, relocated Theme/Language, OAuth return & footer refresh tested |
| T9 | Redesign Warehouse Settings with 9-role Switcher and timezone-free Onboarding | ui | T1, T3, T4, T7 | `SCR-06`/`SCR-10` zero timezone, unconditional Switcher, owner/admin gates & `hideCancel` tested |
| T10 | Fix Topology alphabetical 2-col Zone cards, left-aligned Bin table, and Inventory toolbar/filter | ui | T3, T4 | `SCR-11`–`SCR-13` cards, click-to-filter, icon-only actions, Inventory actions & non-wrapping filter tested |
| T11 | Build searchable 2-column WMS Glossary and role-scoped A-to-Z System Guide pages | ui | T5, T7 | `SCR-14`/`SCR-15` `<=50ms` 0-query search, empty reset, live `activeRole` scoping & `404` non-member guard tested |
| T12 | Add desktop+mobile Playwright E2E coverage and run full CI verification gate | tests | T4, T6, T7, T8, T9, T10, T11 | All 16 ACs pass across desktop/mobile E2E, contrast, CLS `<=0.1`, `0px` overflow, typecheck, lint, build |

## Risks / Hard rules

- **ConfirmDialog floor safety (`ADR-0006`):** `hideCancel` must default to `false` so operational floor modals (`catalog`, `inventory`, `outbound`, `sandbox`, `topology`, non-Danger-Zone `warehouses`) always retain `Cancel`.
- **Identity & tenant isolation (`ADR-0004`, `spec.md` §6.1):** `signUpWithPassword` must generate a non-empty username *before* Better Auth so `rawUsername ? "credential" : "google"` never misclassifies credential signup; non-member warehouse routes must return `404` hiding existence; `Inventory Auditor` blind-count secrecy must hold everywhere.
- **No `use cache` on tenant/auth reads & strict Biome 2 layer boundaries (`AGENTS.md`, `biome.json`):** `src/app/**` imports only `@/modules/<domain>` facades.
- **NFR floors (`spec.md` §6):** `CLS <= 0.1`, `0 px` horizontal overflow, `>= 44 × 44 px` mobile/close controls, `>= 32 × 32 px` compact desktop icon actions, WCAG 2.1 AA contrast, `<= 50 ms` client-side filter with `0` extra queries, `100%` `uk`/`en` parity.
