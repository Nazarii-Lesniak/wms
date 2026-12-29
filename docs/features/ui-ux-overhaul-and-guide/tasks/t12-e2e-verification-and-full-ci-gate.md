---
id: T12
title: "Add desktop+mobile Playwright E2E coverage and run full CI verification gate"
layer: "tests"
deps: ["T4", "T6", "T7", "T8", "T9", "T10", "T11"]
blocks: []
acs: ["AC-01", "AC-02", "AC-03", "AC-04", "AC-05", "AC-06", "AC-07", "AC-08", "AC-09", "AC-10", "AC-11", "AC-12", "AC-13", "AC-14", "AC-15", "AC-16"]
files_hint:
  - "tests/e2e/ui-ux-overhaul-and-guide.spec.ts"
  - "tests/e2e/landing-pricing-brand.spec.ts"
  - "tests/e2e/workspace-route-render.spec.ts"
  - "tests/e2e/warehouse-topology.spec.ts"
  - "tests/e2e/cycle-counts-audit.spec.ts"
  - "src/shared/ui/contrast.test.ts"
owner: "Nazarii Lesniak"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T12 — Add desktop+mobile Playwright E2E coverage and run full CI verification gate

## Place in the sequence

- **Blocked by:** T4, T6, T7, T8, T9, T10, T11 · **Blocks:** none · **Wave:** 4 (final end-to-end verification & CI gate).
- **Lane:** Own lane (`tests/e2e/`, `src/shared/ui/contrast.test.ts`).

## Why (user story)

> **As a** Public Visitor, Account Holder, Warehouse Owner, System Administrator, Warehouse Manager / Supervisor, WMS Operator / Dispatcher, or Floor Worker
> **I want** every public, authentication, settings, workspace shell, Topology, Inventory, `WMS Glossary`, and `System Guide` flow verified end-to-end across Ukrainian and English on both desktop and mobile viewports
> **So that** all 16 acceptance criteria and layout/accessibility NFRs ship with zero regressions.
>
> — `spec.md §2 Goals & §7 KPIs, abridged` · full text: [spec.md](../spec.md)

This task adds the Playwright desktop (`1280 × 800`) + mobile (`390 × 844`) E2E suite for `ui-ux-overhaul-and-guide`, syncs existing E2E specs with updated CTAs/recount copy/no-timezone onboarding, and runs the full CI verification gate.

## Inlined context

> Verify all 6 NFR targets from `spec.md` §6 verbatim: `CLS <= 0.1` (`1280 × 800` & `390 × 844`), `<= 50 ms` client-side filter with `0` extra network/DB queries, `<= 300 ms` write p95 / `<= 250 ms` read p95, touch targets `>= 44 × 44 px` (mobile & modal close controls) / `>= 32 × 32 px` (compact desktop row/chrome icon controls), WCAG 2.1 AA contrast (`>= 4.5:1` / `>= 3:1`), `100%` `uk`/`en` parity + `100%` `up -> down -> up` migration round-trip, and `0 px` unintended horizontal viewport overflow.
>
> — `spec.md §6 & sad.md §10, verbatim targets` · full text: [sad.md](../sad.md)

**Fallback:** insufficient or contradicted by the code -> read [spec.md](../spec.md), [screens.md](../screens.md), [sad.md](../sad.md) §10.

## Data delta

No DB changes (verifies `pnpm db:migrate -> pnpm db:rollback -> pnpm db:migrate` round-trip in CI).

## API contract

Exercises all 16 operations in `contracts/openapi.yaml` end-to-end through the browser UI (`SCR-01`–`SCR-15`).

— `contracts/openapi.yaml, full surface, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

### AC-01 through AC-16 — end-to-end verification

> Verify `16/16` acceptance criteria (`AC-01`–`AC-16`) across `uk` and `en` on desktop (`1280 × 800`) and mobile (`390 × 844`) viewports, matching the verbatim Given-When-Then definitions in `T1`–`T11` and `spec.md` §5.
>
> — `spec.md §5 & §7 KPIs, AC-01..AC-16, abridged` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Add `tests/e2e/ui-ux-overhaul-and-guide.spec.ts` covering: 3-field signup + collision username + flicker-free locale switch (`AC-01`–`AC-03`), deduplicated public CTAs + 1-step pricing modal (`AC-04`), embedded Account Settings + 0-warehouse fallback (`AC-05`–`AC-06`), timezone-free Onboarding/Warehouse Settings + 9-role Switcher + `hideCancel` vs floor modal `Cancel` (`AC-07`–`AC-09`), independent scroll + sidebar gestures + `Online`/`Offline` + centered `CommandPalette` `scrollIntoView` (`AC-10`–`AC-11`), Topology 2-col clickable Zone cards + Inventory actions/filter (`AC-12`), `WMS Glossary` `<= 50 ms` 0-request search + empty reset + role-scoped `System Guide` switching live on `Role Switcher` (`AC-13`–`AC-16`)
- [ ] Assert `CLS <= 0.1`, `0 px` horizontal overflow, and touch-target bounding boxes (`>= 44 px` / `>= 32 px`) across desktop & mobile projects
- [ ] Sync existing E2E specs (`landing-pricing-brand.spec.ts`, `workspace-route-render.spec.ts`, `warehouse-topology.spec.ts`, `cycle-counts-audit.spec.ts`, etc.) with updated copy, 3-field signup, and removed timezone field
- [ ] Run full CI gate: `pnpm typecheck`, `pnpm lint`, `pnpm test:unit`, `pnpm db:migrate && pnpm db:rollback && pnpm db:migrate`, `pnpm test:integration`, `pnpm build`, `pnpm test:e2e`

## Edge cases

| Case | Behaviour |
|---|---|
| Glossary search network listener | Playwright network listener asserts `0` XHR/fetch requests fired while typing and clearing search queries |
| Reduced motion preference (`prefers-reduced-motion: reduce`) | Hover/collapse transitions remain functional without jarring animation or layout shift |

## Definition of Done

- [ ] `tests/e2e/ui-ux-overhaul-and-guide.spec.ts` and all existing Playwright E2E specs pass on `desktop-chromium` and `mobile-chromium`
- [ ] `pnpm typecheck`, `pnpm lint`, `pnpm test:unit`, `db:migrate -> db:rollback -> db:migrate`, `pnpm test:integration`, and `pnpm build` all pass 100%
