---
id: T11
title: "Build searchable 2-column WMS Glossary and role-scoped A-to-Z System Guide pages"
layer: "ui"
deps: ["T5", "T7"]
blocks: ["T12"]
acs: ["AC-13", "AC-14", "AC-15", "AC-16"]
files_hint:
  - "src/app/[locale]/w/[warehouseId]/glossary/page.tsx"
  - "src/app/[locale]/w/[warehouseId]/glossary/guide/page.tsx"
  - "src/modules/warehouses/presentation/glossary-client.tsx"
  - "src/modules/warehouses/presentation/guide-client.tsx"
  - "src/modules/warehouses/index.ts"
owner: "Nazarii Lesniak"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T11 — Build searchable 2-column WMS Glossary and role-scoped A-to-Z System Guide pages

## Place in the sequence

- **Blocked by:** T5 (`guide.json` + `warehouses/domain/guide.ts` + nav entries), T7 (`WorkspaceShell` & `CommandPalette`) · **Blocks:** T12 · **Wave:** 3 (parallel with T8, T9, T10).
- **Lane:** Own lane (`SCR-14`, `SCR-15` Glossary & System Guide).

## Why (user story)

> **As a** Warehouse Owner, System Administrator, Warehouse Manager / Supervisor, WMS Operator / Dispatcher, Receiver, Picker / Storekeeper, Checker, Packer, Loader / Shipper, or Inventory Auditor
> **I want** an in-app bilingual `System Guide` (`Посібник` / `Guide`) linked from the `WMS Glossary` that walks through the complete operational flow grounded strictly in live system behavior—creating a warehouse, `Zone`, `Bin`, `SKU`, `ASN`, `Outbound Order`, role-specific tasks, and full task execution from start to finish—filtered dynamically strictly by my active operational role so floor roles see only their own responsibilities while active `System Administrator`, `Warehouse Manager / Supervisor`, and `WMS Operator / Dispatcher` sessions view the full guide (which a `Warehouse Owner` can always switch to via the `Role Switcher`)
> **So that** evaluators and warehouse team members can master the system independently from scratch without irrelevant clutter.
>
> — `spec.md §4, US-07, verbatim` · full text: [spec.md](../spec.md)

This task builds the membership-gated `WMS Glossary` (`SCR-14`) and dynamically role-scoped `System Guide` (`SCR-15`) workspace pages and client components.

## Inlined context

> `SCR-14`: `/[locale]/w/[warehouseId]/glossary` accessible to all 9 roles under Administration; top search input filtering case-insensitively across titles, definitions, and English acronyms (`ASN`, `FEFO`, `FIFO`, `SKU`) in `<= 50 ms` with `0` extra network/DB queries; 2-column layout on `>= 768 px` (1-col cards `< 768 px`); zero-match localized `EmptyState` with 1-click Reset; prominent `Open System Guide` button -> `SCR-15`. `SCR-15`: `/[locale]/w/[warehouseId]/glossary/guide` (no separate sidebar link; entered via `SCR-14` or `CommandPalette`); server-filtered strictly by live `activeRole` (`full_a_to_z` for Admin/Manager/Dispatcher; `role_specific` for 6 floor roles preserving `Inventory Auditor` secrecy); non-member warehouse returns `404` hiding existence (`ADR-0005`).
>
> — `screens.md §Screens, SCR-14 & SCR-15, abridged` · full text: [screens.md](../screens.md)

> **Hard rule:** `src/app/**` imports only `@/modules/warehouses` public facade (`biome.json`); `dynamic = "force-dynamic"`, zero `use cache`, zero live stock data rendered in Glossary or Guide (`spec.md` §6.1).
>
> — `AGENTS.md & spec.md §6.1, abridged` · full text: [spec.md](../spec.md)

**Fallback:** insufficient or contradicted by the code -> read [screens.md](../screens.md), [spec.md](../spec.md), [ADR-0005](../adr/0005-deliver-glossary-and-guide-via-dedicated-i18n-domain-catalog.md).

## Data delta

No DB changes (reads existing `warehouse_memberships` for active `Seat` & `active_role`).

## API contract

- `GET /api/v1/warehouses/{warehouseId}/glossary` (`getWmsGlossary`) -> `200 WmsGlossaryResponse` | `401` | `404`.
- `GET /api/v1/warehouses/{warehouseId}/glossary/guide` (`getRoleScopedSystemGuide`) -> `200 SystemGuideResponse` | `401` | `404`.

— `contracts/openapi.yaml, getWmsGlossary & getRoleScopedSystemGuide, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

### AC-15 — happy

> **Given** an authenticated warehouse member whose currently active operational role in the `Role Switcher` is `System Administrator`, `Warehouse Manager / Supervisor`, or `WMS Operator / Dispatcher` opens the `System Guide` (`Посібник` / `Guide`) via the button inside the `WMS Glossary` or the command palette (without adding a separate sidebar item under Administration) in Ukrainian or English
> **When** the page renders
> **Then** the system displays the complete, structured, step-by-step A-to-Z operational manual grounded strictly in live application behavior—covering initial warehouse setup from scratch (creating a warehouse, `Zone`, `Bin`, `SKU`, `SKU Packaging`, `Partner`, `Putaway Rule`, `ASN`, `Outbound Order`, and `Cycle Count Campaign`), creating and assigning role-specific tasks, and executing every operational workflow end-to-end across all roles—so an evaluator or team lead can run the entire warehouse loop independently without external instructions.
>
> — `spec.md §5, AC-15, verbatim` · full text: [spec.md](../spec.md)

### AC-16 — authorization

> **Given** an authenticated member operates inside an active warehouse under a floor role (`Receiver`, `Picker / Storekeeper`, `Checker`, `Packer`, `Loader / Shipper`, or `Inventory Auditor`), OR an `Account Holder` attempts to open the `WMS Glossary` or `System Guide` for a warehouse where they hold no active `Seat`
> **When** the actor opens the `System Guide` or switches their active role via the `Role Switcher`, or requests a non-member warehouse's documentation screen
> **Then** for any active floor role, the `System Guide` dynamically displays exclusively the chapters and step-by-step task execution flows belonging to that active role (hiding administrative configuration and unrelated roles' sections, updating immediately upon switching active role, and never leaking expected stock balances or secrets to `Inventory Auditor`), and for any non-member warehouse the system hides warehouse existence completely.
>
> — `spec.md §5, AC-16, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Build `src/modules/warehouses/presentation/glossary-client.tsx` (2-col `>= 768 px` / 1-col `< 768 px`, top search input, `<= 50 ms` client-side filter with `0` network queries, zero-match `EmptyState` + 1-click Reset, `Open System Guide` CTA)
- [ ] Build `src/modules/warehouses/presentation/guide-client.tsx` (structured chapters, `Back to Glossary` button, direct workspace links) and export both via `src/modules/warehouses/index.ts`
- [ ] Create `src/app/[locale]/w/[warehouseId]/glossary/page.tsx` and `src/app/[locale]/w/[warehouseId]/glossary/guide/page.tsx` (`dynamic = "force-dynamic"`, membership-gated via `workspace-guard.ts` returning `notFound()` for non-members, server-filtering Guide chapters by live `activeRole`)
- [ ] Add unit/component tests covering all 9 roles, acronym search (`ASN`/`FEFO`/`FIFO`/`SKU`), zero-match reset, timing (`<= 50 ms`), and non-member `404`

## Edge cases

| Case | Behaviour |
|---|---|
| Switching `Role Switcher` from `System Administrator` to `Inventory Auditor` while on `SCR-15` | Page immediately re-renders showing only `Inventory Auditor` recount chapters with zero admin setup or expected stock info |
| Non-member visits `/uk/w/<other-warehouse-id>/glossary` or `.../guide` | Returns `404` hiding warehouse existence completely |

## Definition of Done

- [ ] Component and unit tests for `GlossaryClient`, `GuideClient`, and role filtering pass (including `<= 50 ms` filter timing)
- [ ] `pnpm typecheck` and `pnpm lint` clean
