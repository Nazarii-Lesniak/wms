---
id: T5
title: "Register 13th guide i18n catalog, rename Recount Queue copy, and add guide domain filter"
layer: "wiring"
deps: ["T3"]
blocks: ["T7", "T11"]
acs: ["AC-13", "AC-14", "AC-15", "AC-16"]
files_hint:
  - "src/shared/i18n/load-messages.ts"
  - "src/shared/i18n/messages-parity.test.ts"
  - "messages/uk/guide.json"
  - "messages/en/guide.json"
  - "messages/uk/audit.json"
  - "messages/en/audit.json"
  - "messages/uk/tasks.json"
  - "messages/en/tasks.json"
  - "messages/uk/workspace.json"
  - "messages/en/workspace.json"
  - "src/modules/warehouses/domain/guide.ts"
  - "src/modules/warehouses/domain/roles.ts"
owner: "Nazarii Lesniak"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T5 — Register 13th guide i18n catalog, rename Recount Queue copy, and add guide domain filter

## Place in the sequence

- **Blocked by:** T3 (Shared UI primitives) · **Blocks:** T7 (WorkspaceShell & CommandPalette), T11 (Glossary & System Guide pages) · **Wave:** 2.
- **Lane:** Own lane (`src/shared/i18n/`, `messages/{uk,en}/`, `src/modules/warehouses/domain/`).

## Why (user story)

> **As a** Warehouse Owner, System Administrator, Warehouse Manager / Supervisor, WMS Operator / Dispatcher, Receiver, Picker / Storekeeper, Checker, Packer, Loader / Shipper, or Inventory Auditor
> **I want** clearer bilingual recount-queue terminology (`Черга перерахунків` / `Контрольний перерахунок`, English `Recount Queue` / `Stock Recount`) and a searchable two-column `WMS Glossary` screen (`Довідник` / `Glossary`) under Administration accessible to all nine operational roles, featuring a direct button to open the `System Guide`
> **So that** I can instantly look up any warehouse term or operational rule without leaving the workspace.
>
> — `spec.md §4, US-06, verbatim` · full text: [spec.md](../spec.md)

This task adds the 13th `guide.json` locale catalog (`uk` & `en`), updates recount labels across catalogs, defines typed role-scoping rules for all 9 roles in `warehouses/domain/guide.ts`, and wires `glossary` (sidebar + palette) and `guide` (palette only) into `WORKSPACE_NAVIGATION_GROUPS`.

## Inlined context

> **Chosen:** Option 1 (`ADR-0005`). Register `messages/{uk,en}/guide.json` as the 13th domain in `LOCALE_DOMAINS` (`src/shared/i18n/load-messages.ts`) so `messages-parity.test.ts` automatically enforces `100%` `uk`/`en` key and placeholder parity; filter `System Guide` chapters strictly by live `activeRole` (`full_a_to_z` for `system_administrator`, `warehouse_manager`, `wms_operator`; `role_specific` for all 6 floor roles).
>
> — `adr/0005-deliver-glossary-and-guide-via-dedicated-i18n-domain-catalog.md §Decision outcome, ADR-0005, abridged` · full text: [ADR-0005](../adr/0005-deliver-glossary-and-guide-via-dedicated-i18n-domain-catalog.md)

> **Hard rule:** `System Guide` must NOT add a separate sidebar item under Administration (`showInSidebar: false`); `WMS Glossary` appears under Administration for `ALL_ROLES`.
>
> — `spec.md §5, AC-15, abridged` · full text: [spec.md](../spec.md)

**Fallback:** insufficient or contradicted by the code -> read [spec.md](../spec.md), [CONTEXT.md](../../../CONTEXT.md), [ADR-0005](../adr/0005-deliver-glossary-and-guide-via-dedicated-i18n-domain-catalog.md).

## Data delta

No DB changes.

## API contract

- `GET /api/v1/warehouses/{warehouseId}/glossary` -> `WmsGlossaryResponse` (`terms[]`: `id`, `term`, `acronyms[]`, `definition`).
- `GET /api/v1/warehouses/{warehouseId}/glossary/guide` -> `SystemGuideResponse` (`active_role`, `scope: "full_a_to_z" | "role_specific"`, `chapters[]`).

— `contracts/openapi.yaml, getWmsGlossary & getRoleScopedSystemGuide, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

### AC-13 — happy

> **Given** an authenticated warehouse member holding any of the nine operational roles navigates the workspace in Ukrainian or English
> **When** the member views audit navigation, recount screens, command-palette items, or opens the `WMS Glossary` (`Довідник` / `Glossary`) under Administration and types a search query
> **Then** all user-facing labels previously referring to blind recount queues display the clearer canonical wording («Черга перерахунків» / «Контрольний перерахунок» in Ukrainian and «Recount Queue» / «Stock Recount» in English) while preserving the underlying hidden-expected-balance rule and explaining it plainly in the glossary, and the `WMS Glossary` renders for all nine roles with a top search input that instantaneously filters case-insensitively across term titles, definitions, and canonical English acronyms (`ASN`, `FEFO`, `FIFO`, `SKU`) in both locales in a two-column reference layout on tablet and desktop viewports (`>= 768 px`, stacking cleanly into single-column cards on mobile viewports `< 768 px`, with term on the left and plain-language operational definition on the right covering all project WMS domain concepts in both languages) alongside a prominent button linking directly to the `System Guide`.
>
> — `spec.md §5, AC-13, verbatim` · full text: [spec.md](../spec.md)

### AC-14 — error

> **Given** an authenticated warehouse member searches inside the `WMS Glossary`, OR bilingual localization verification runs during automated quality checks
> **When** the member enters a search term matching zero glossary entries, OR any Ukrainian and English translation key, interpolation placeholder, glossary term, or guide section is missing or mismatched
> **Then** the `WMS Glossary` displays a clear localized empty state explaining that no terms matched with a one-click reset action, and automated localization parity verification fails immediately while naming the exact mismatched domain and key so asymmetric copy cannot ship.
>
> — `spec.md §5, AC-14, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Add `"guide"` to `LOCALE_DOMAINS` in `src/shared/i18n/load-messages.ts` and update 13-domain expectation in `src/shared/i18n/messages-parity.test.ts`
- [ ] Author complete bilingual `messages/uk/guide.json` and `messages/en/guide.json` (all project WMS domain concepts in Glossary + full A-to-Z and 6 floor-role chapters in Guide grounded strictly in live system behavior)
- [ ] Rename recount labels to `Черга перерахунків` / `Контрольний перерахунок` (`Recount Queue` / `Stock Recount`) in `messages/{uk,en}/{audit,analytics,tasks,workspace}.json`
- [ ] Create `src/modules/warehouses/domain/guide.ts` (exhaustive role-to-chapter filter + case-insensitive glossary search helper) with unit tests covering all 9 roles
- [ ] Add `glossary` (`showInSidebar: true`, `ALL_ROLES`) and `guide` (`showInSidebar: false`, `ALL_ROLES`) to Administration in `src/modules/warehouses/domain/roles.ts`

## Edge cases

| Case | Behaviour |
|---|---|
| Missing key or placeholder in `messages/uk/guide.json` vs `en/guide.json` | `messages-parity.test.ts` fails immediately naming exact domain (`guide`) and key |
| `Inventory Auditor` active role in `getVisibleGuideChapters` | Returns exclusively auditor recount workflow chapters with zero admin setup or expected-balance references |

## Definition of Done

- [ ] `messages-parity.test.ts` passes at 100% across all 13 domain catalogs (`uk` & `en`)
- [ ] Unit tests for `guide.ts` verify all 9 operational roles and sub-50ms search filtering across titles, definitions, and acronyms (`ASN`, `FEFO`, `FIFO`, `SKU`)
- [ ] `pnpm typecheck` and `pnpm lint` clean
