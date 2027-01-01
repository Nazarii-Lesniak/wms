---
id: T9
title: "Run bilingual parity, WCAG contrast, integration secrecy/scan, and desktop/mobile E2E verification"
layer: "tests"
deps: ["T1", "T2", "T3", "T4", "T5", "T6", "T7", "T8"]
blocks: []
acs: ["AC-01", "AC-02", "AC-03", "AC-04", "AC-05", "AC-06", "AC-07", "AC-08", "AC-09", "AC-10", "AC-11", "AC-12"]
files_hint: ["tests/e2e/global-ux-shell-dashboards-labels.spec.ts", "src/shared/i18n/messages-parity.test.ts"]
owner: "Nazarii Lesniak"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T9 — Run bilingual parity, WCAG contrast, integration secrecy/scan, and desktop/mobile E2E verification

## Place in the sequence

- **Blocked by:** T1–T8 · **Blocks:** None · **Wave:** 3 (end-to-end quality gate for Step 14).
- **Lane:** Own lane (`tests/e2e/global-ux-shell-dashboards-labels.spec.ts`, `messages-parity.test.ts`).

## Why (user story)

> **As an** Account Holder operating in any active role
> **I want** consistent single-row filter bars, non-overlapping dropdowns, clean disabled/numeric inputs, dirty-state edit modals, compact table actions, and browser-local timestamps (`dd.mm.yyyy`) with exact universal time in hover tooltips
> **So that** dense warehouse screens feel predictable, readable, and free of accidental no-op saves across both Ukrainian and English locales.
>
> — `spec.md §4, US-01 (representative across US-01..US-08), verbatim` · full text: [spec.md](../spec.md)

This task verifies every acceptance criterion (`AC-01`–`AC-12`), bilingual key/copy parity, WCAG 2.1 AA contrast, idle-polling safety, and desktop/mobile E2E flows across `SCR-01`–`SCR-09`.

## Inlined context

> **Quality goals (`QG-1`–`QG-3`):** Overview load p95 `≤ 300 ms`, instant-scan p95 `≤ 250 ms`, active-work resolution p95 `≤ 150 ms`, 50-label PDF `≤ 800 ms`; `Inventory Auditor` blind redaction + cross-tenant isolation; `CLS ≤ 0.1`, touch targets `≥ 44 px`, WCAG 2.1 AA contrast, `90 s` idle + hidden-tab pause (`0` background requests).
>
> — `sad.md §10 & spec.md §6, abridged` · full text: [sad.md](../sad.md)

**Fallback:** insufficient or contradicted by the code → read [spec.md](../spec.md), [sad.md](../sad.md), and [screens.md](../screens.md).

## Data delta

No DB changes.

## API contract

Verifies all operations in [openapi.yaml](../contracts/openapi.yaml).

— `contracts/openapi.yaml, full surface, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

### AC-01 through AC-12 — full feature verification

> Covers every acceptance criterion `AC-01` through `AC-12` verbatim from `spec.md §5`: global form/filter/modal/local-time ergonomics (`AC-01`, `AC-02`), operational confirmation autofocus & pre-check blockers (`AC-03`), aligned shell & active highlight (`AC-04`), multi-role localized Active Task/Cart Banner (`AC-05`), Settings switch retention & metadata/quota rules (`AC-06`), Management Overview funnels/shift/6 KPIs without `9s` copy (`AC-07`), Floor Overview CTAs/instant scan/top-5 queue & scan errors (`AC-08`, `AC-09`), Inventory Auditor blind redaction (`AC-10`), and 2-column Barcode Label Printing with 0-selected guard & 50-label cap (`AC-11`, `AC-12`).
>
> — `spec.md §5, AC-01..AC-12, abridged (verbatim blocks live in T1..T8)` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Add parity assertion in `src/shared/i18n/messages-parity.test.ts` (or dedicated test) confirming zero `9s` / `9с` polling copy across `messages/{uk,en}/*.json`.
- [ ] Write `tests/e2e/global-ux-shell-dashboards-labels.spec.ts` exercising desktop (`>= 1024px`) and mobile (`< 768px`) flows across `SCR-01`, `SCR-05`, `SCR-06`, `SCR-07`, `SCR-09` in `uk` and `en`.
- [ ] Run full verification gate: `pnpm typecheck`, `pnpm lint`, `pnpm test:unit`, `pnpm test:integration`, `pnpm build`, and `pnpm test:e2e`.

## Edge cases

| Case | Behaviour |
|---|---|
| Mobile `< 768px` viewport on `SCR-01`, `SCR-06`, `SCR-07`, `SCR-09` | Zero horizontal overflow, touch targets `≥ 44 px`, label dialog scrolls cleanly without double scroll |
| Switching `uk` ↔ `en` across Overview, Settings, and Label Printing | Zero missing keys, zero raw English strings in Ukrainian mode |

## Definition of Done

- [ ] `pnpm typecheck`, `pnpm lint`, `pnpm test:unit`, `pnpm test:integration`, `pnpm build`, and `pnpm test:e2e` all pass
- [ ] Zero `9s` / `9с` polling strings or `UTC` header badges remain in UI/locales
