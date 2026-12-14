---
id: T11
title: "Implement Inventory Zod schemas, error mapping, Server Actions, and uk/en i18n catalog"
layer: "ports"
deps: ["T9"]
blocks: ["T12", "T13", "T14"]
acs: ["AC-01", "AC-02", "AC-03", "AC-04", "AC-05", "AC-06", "AC-07", "AC-08", "AC-10", "AC-11"]
files_hint:
  - "src/modules/inventory/presentation/schemas.ts"
  - "src/modules/inventory/presentation/error-mapping.ts"
  - "src/modules/inventory/presentation/actions.ts"
  - "src/modules/inventory/presentation/schemas-actions-error-mapping.test.ts"
  - "messages/uk.json"
  - "messages/en.json"
owner: "Fullstack Lead"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T11 — Implement Inventory Zod schemas, error mapping, Server Actions, and uk/en i18n catalog

## Place in the sequence

- **Blocked by:** T9 — Implement Inventory cross-context IoC adapters and wire dual-tier facade + instrumentation · **Blocks:** T12, T13, T14 · **Wave:** 4 (parallel with T10).
- **Lane:** Own lane (`presentation/schemas.ts`, `error-mapping.ts`, `actions.ts`, `messages/{uk,en}.json`).

## Why (user story)

> **As a** Picker / Storekeeper
> **I want** to move physical stock in integer `Base UoM` (or valid `SKU Packaging` multiples) between active, unfrozen physical `Bin` locations—transferring `Available Stock` first and, when needed, unheld `allocated` stock together with its reservation—subject to `Quarantine`, `static`-bin, and metric capacity rules on mobile or desktop
> **So that** rack consolidation, replenishment, and quarantine isolation work smoothly on the warehouse floor without stranding active outbound picks or overloading shelves.
>
> — `spec.md §4, US-03, verbatim` · full text: [spec.md](../spec.md)

This task implements the Zod validation schemas, `APP_ERROR_CODES` + `INVENTORY_ERROR_REASONS` to localized `uk`/`en` `next-intl` error mapping, bilingual `messages/{uk,en}.json` keys, and `"use server"` Server Actions.

## Inlined context

> **Chosen:** Option 1 (`[backend-service, web-frontend]` with Hybrid SSR, Server Actions, and focused Client Islands). It eliminates client-fetch waterfalls to meet `p95 ≤ 200 ms` reads and `CLS ≤ 0.1`, avoids client cache staleness on high-contention stock balances, aligns identically with shipped `warehouse-topology` and `sku-catalog-partners`, and unlocks `inventory` navigation for all 9 operational roles in `warehouses/domain/roles.ts`.
>
> — `adr/0001, Decision outcome, verbatim` · full text: [0001](../adr/0001-deliver-inventory-via-hybrid-ssr-and-server-actions.md)

> **Hard rule:** Never inspect `response.statusText`; map `AppError.code` (`APP_ERROR_CODES`) + `reason` to localized `uk`/`en` strings without leaking raw SQL or stack traces (`AGENTS.md`, `sad.md` §8).
>
> — `sad.md §8, Error handling, abridged` · full text: [sad.md](../sad.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [openapi.yaml](../contracts/openapi.yaml)) and follow it. Do not guess.

## Data delta

No DB changes.

## API contract

Implements Server Action bindings for: `createPutawayRule`, `updatePutawayRule`, `deletePutawayRule`, `createLostAndFoundAdjustment`, `createManualStockMove`, and `previewFefoFifoAllocation` with exact `openapi.yaml` payload shapes and `APP_ERROR_CODES` error responses.

— `contracts/openapi.yaml, all UI-facing operationIds, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

### AC-02 (US-01) — error
> **Given** an authorized System Administrator is creating or editing a Putaway Rule in the active warehouse
> **When** the System Administrator attempts to bind a primary SKU rule to a dynamic or inactive Bin, create a second active primary-SKU binding for the same static Bin, assign an inactive SKU or inactive SKU Category, assign a non-Storage target Zone to a dynamic Putaway Rule, enter a non-positive priority or invalid Tier Level preference range (`minimum > maximum` or outside `1..99`), or leave a dynamic rule without both a matching scope (`SKU` or `SKU Category`) and at least one placement constraint, or attempt to hard-delete a rule already referenced by an `expected` commitment or recorded putaway / Stock Ledger entry (allowing soft deactivation instead)
> **Then** the system blocks the save and explains clearly which validation rule failed without modifying existing rules.
>
> — `spec.md §5, AC-02, verbatim` · full text: [spec.md](../spec.md)

### AC-04 (US-02) — domain invariant
> **Given** an active warehouse contains a Bin that is inactive or under Soft Freeze, a Bin holding active allocated stock, or a Virtual Location
> **When** a Warehouse Manager / Supervisor attempts a negative `lost_and_found` adjustment that would reduce physical on-hand stock below current allocated stock, attempts a positive `defect` or `quarantine` adjustment into a non-Quarantine Zone, attempts any adjustment on a Soft Freeze or inactive Bin or directly on a Virtual Location, provides an unsupported Reason Code (or omits the explanation for `other`), or omits or references a non-existent `Batch` for a batch-tracked SKU
> **Then** the system blocks the adjustment atomically and explains in plain language which inventory invariant prevents it, leaving balances and the Stock Ledger unchanged.
>
> — `spec.md §5, AC-04, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Define Zod schemas in `src/modules/inventory/presentation/schemas.ts` matching `openapi.yaml` bounds (`minTierLevel`/`maxTierLevel` `1..99`, `priorityRank >= 1`, `quantity >= 1`, `reasonExplanation <= 1000`, `limit <= 100`)
- [ ] Implement `mapInventoryError` in `src/modules/inventory/presentation/error-mapping.ts`
- [ ] Implement `"use server"` actions in `src/modules/inventory/presentation/actions.ts` with `revalidatePath`
- [ ] Add complete `uk` and `en` `Inventory` translation namespaces to `messages/uk.json` and `messages/en.json`
- [ ] Write unit tests in `schemas-actions-error-mapping.test.ts`

## Edge cases

| Case | Expected behaviour |
|---|---|
| `reasonCode === "other"` with whitespace-only `reasonExplanation` | Zod schema rejects with `VALIDATION_ERROR` before DB call (`AC-04`). |
| `RATE_LIMITED` (`429`) error | Mapped message surfaces localized cooldown hint (`retryAfterSeconds`). |
