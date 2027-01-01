---
id: T3
title: "Refactor ActiveWorkProviderPort to structured ActiveWorkItem[] and wire task + cart lookup"
layer: "wiring"
deps: []
blocks: ["T5", "T9"]
acs: ["AC-05"]
files_hint: ["src/modules/warehouses/domain/active-work-port.ts", "src/instrumentation.ts", "src/modules/warehouses/service.ts", "src/app/[locale]/w/[warehouseId]/layout.tsx"]
owner: "Nazarii Lesniak"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T3 — Refactor ActiveWorkProviderPort to structured ActiveWorkItem[] and wire task + cart lookup

## Place in the sequence

- **Blocked by:** None · **Blocks:** T5, T9 · **Wave:** 1 (compile-coupled contract + IoC wiring folded into one task per `sdd-tasks` Step 5).
- **Lane:** Own lane (`active-work-port.ts`, `src/instrumentation.ts`, `warehouses/service.ts`, workspace `layout.tsx`).

## Why (user story)

> **As a** Picker / Storekeeper or Inventory Auditor switching operational roles
> **I want** the Active Task/Cart Banner to display localized descriptions with human-readable bin addresses or order numbers for every role that has unfinished work (both in-progress tasks and non-empty virtual carts)
> **So that** I can switch directly back to any unfinished task or cart in one click without decoding raw internal identifiers.
>
> — `spec.md §4, US-04, verbatim` · full text: [spec.md](../spec.md)

This task refactors the cross-module active-work port and startup wiring so both active tasks (with human-readable bin/order labels) and non-empty virtual carts are returned as structured data.

## Inlined context

> Return a structured `readonly ActiveWorkItem[]` tagged union from `ActiveWorkProviderPort` and localize in `ActiveCartBanner` via `next-intl` — checks both `findActiveTaskForWorkerInTx` and `hasNonEmptyVirtualCartInTx` in one transaction, joins human-readable `canonical_address` / `order_number`, returns every affected role's structured item, and delegates all wording to client i18n.
>
> — `adr/0001-return-structured-multi-role-active-work-items.md §Decision outcome, abridged` · full text: [ADR-0001](../adr/0001-return-structured-multi-role-active-work-items.md)

> **Hard rule:** Multi-role Active Task/Cart resolution p95 `≤ 150 ms`; respect Biome 2 layer boundaries (`src/instrumentation.ts` never imports UI/i18n catalogs).
>
> — `spec.md §6 & docs/adr/0002, abridged` · full text: [spec.md](../spec.md)

**Fallback:** insufficient or contradicted by the code → read [ADR-0001](../adr/0001-return-structured-multi-role-active-work-items.md), [sad.md](../sad.md), and [openapi.yaml](../contracts/openapi.yaml).

## Data delta

No DB changes.

## API contract

- `GET /api/w/{warehouseId}/active-work` (internal `ActiveWorkProviderPort` contract) → `200` `{ items: ActiveWorkItem[] }` where `kind ∈ [pick_task, putback_task, putaway_task, recount_task, virtual_cart]` with `owningRole`, `taskId`, `shortId`, `orderNumber`, `binAddress`, `quantity`, `itemCount`, `resumePath`.

— `contracts/openapi.yaml, operationId getActiveWorkItems, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

### AC-05 — cross-context

> **Given** an Account Holder holds an in-progress floor task in one operational role (such as a Blind Recount Task as Inventory Auditor) and/or stock in their virtual cart in another operational role (such as Picker / Storekeeper)
> **When** the Account Holder switches to a different active role in the same warehouse
> **Then** the system displays a localized Active Task/Cart Banner naming each affected role and its human-readable bin address or order identifier (never raw system identifiers or untranslated English strings), and when two or more roles hold unfinished work it lists every affected role as a direct one-click switch-and-resume control.
>
> — `spec.md §5, AC-05, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Replace `ActiveWorkBannerPayload` with discriminated `ActiveWorkItem` union and update `ActiveWorkProviderPort` + `resolveActiveWorkBanner` in `src/modules/warehouses/domain/active-work-port.ts`.
- [ ] Update `setActiveWorkProvider` in `src/instrumentation.ts` to query BOTH `findActiveTaskForWorkerInTx` (resolving `bins.canonical_address` / `outbound_orders.order_number`) AND virtual cart item count in one transaction, returning `ActiveWorkItem[]` with zero hardcoded English copy.
- [ ] Thread `readonly ActiveWorkItem[]` through `src/modules/warehouses/service.ts` and `src/app/[locale]/w/[warehouseId]/layout.tsx` (temporarily adapting `WorkspaceShellClient` prop if needed so compile stays green).
- [ ] Update unit tests for `resolveActiveWorkBanner` covering 0, 1, and 2+ roles.

## Edge cases

| Case | Behaviour |
|---|---|
| User has both an `inventory_auditor` recount task AND a non-empty `picker` cart, currently in `warehouse_manager` role | Returns both items in deterministic order |
| User switches into `picker` while holding both a `picker` cart and an `inventory_auditor` recount task | Filters out `picker` item and returns only the `inventory_auditor` item |

## Definition of Done

- [ ] Unit tests verify 0-role, 1-role, and 2+-role `resolveActiveWorkBanner` filtering and zero raw English `summary` fields
- [ ] `pnpm typecheck`, `pnpm lint`, and `pnpm test:unit` pass
