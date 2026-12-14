---
id: T5
title: "Implement Putaway Rule CRUD and lifecycle use cases"
layer: "app"
deps: ["T2", "T3", "T4"]
blocks: ["T9"]
acs: ["AC-01", "AC-02", "AC-11"]
files_hint:
  - "src/modules/inventory/application/putaway-rules-use-cases.ts"
  - "src/modules/inventory/application/putaway-rules.test.ts"
owner: "Backend Lead"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T5 — Implement Putaway Rule CRUD and lifecycle use cases

## Place in the sequence

- **Blocked by:** T2, T3, T4 · **Blocks:** T9 — Implement Inventory cross-context IoC adapters and wire dual-tier facade + instrumentation · **Wave:** 3 (parallel with T6, T7, T8).
- **Lane:** Own lane (`putaway-rules-use-cases.ts`).

## Why (user story)

> **As a** System Administrator
> **I want** to create, edit, prioritize, softly deactivate or reactivate, and delete unused `Putaway Rule` entries—including binding a primary `SKU` to a `static` `Bin` and setting `SKU Category`, target `Zone`, `Tier Level` preference, and mixing rules—within the active warehouse
> **So that** incoming stock and putaway suggestions automatically direct each product to the right rack location without modifying physical `Bin` topology records.
>
> — `spec.md §4, US-01, verbatim` · full text: [spec.md](../spec.md)

This task implements `createPutawayRule`, `updatePutawayRule` (edit + soft deactivate/reactivate), and `deletePutawayRule` with `System Administrator` role enforcement and reference-lock protection.

## Inlined context

> **Chosen:** Option 1 (Unified `putaway_rules` table with partial unique static-bin index and `Base UoM` cascade). A single table keeps `putaway_rule_id` foreign keys unified across `expected_commitments` and `stock_ledger_entries`, avoids dual-table cursor pagination in `SCR-05`, and simplifies `AC-12` reference checks from `topology` and `catalog`.
>
> — `adr/0005, Decision outcome, verbatim` · full text: [0005](../adr/0005-unify-putaway-rules-with-base-uom-capacity-cascade.md)

> **Hard rule:** External Step 5 writes enforce `<= 60 write requests per minute per (Account Holder, warehouse)` and re-verify `System Administrator` role (`AC-11`, `spec.md` §6.1).
>
> — `sad.md §8, Authentication & Authorization / Rate limiting, abridged` · full text: [sad.md](../sad.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [openapi.yaml](../contracts/openapi.yaml)) and follow it. Do not guess.

## Data delta

Reads/writes `putaway_rules`; checks references in `expected_commitments` and `stock_ledger_entries`; logs to `inventory_write_rate_limit_events` (`data-model.md §Entities`).

— `data-model.md §Entities, putaway_rules, abridged` · full text: [data-model.md](../data-model.md)

## API contract

- `POST /api/warehouses/{warehouseId}/inventory/putaway-rules` → `201 PutawayRule` · errors: `400 VALIDATION_ERROR`, `403 FORBIDDEN`, `404 NOT_FOUND`, `409 CONFLICT`, `429 RATE_LIMITED`.
- `PATCH /api/warehouses/{warehouseId}/inventory/putaway-rules/{ruleId}` → `200 PutawayRule`.
- `DELETE /api/warehouses/{warehouseId}/inventory/putaway-rules/{ruleId}` → `204` (`409 CONFLICT` if referenced).

— `contracts/openapi.yaml, createPutawayRule / updatePutawayRule / deletePutawayRule, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

### AC-01 (US-01) — happy
> **Given** an authorized System Administrator is working in an active warehouse with configured Zone and Bin locations and catalog SKU and SKU Category records
> **When** the System Administrator creates a Putaway Rule (either binding one primary SKU to an active static Bin—allowing a SKU to bind one or more static Bins while limiting each static Bin to at most one active primary SKU—or configuring a dynamic rule specifying at least one matching scope (`SKU` or `SKU Category`) and at least one Storage placement criterion across target Storage Zone, preferred Tier Level range, or mixed-SKU / mixed-Batch flags, with ascending priority rank where equal ranks are allowed), updates its priority or preferences, softly deactivates or reactivates it, or deletes a rule that has never been referenced by any `expected` commitment or recorded putaway / Stock Ledger entry
> **Then** the system persists the Putaway Rule within that warehouse, confirms the change, and immediately applies active rules to subsequent putaway suggestions without altering underlying Bin topology records.
>
> — `spec.md §5, AC-01, verbatim` · full text: [spec.md](../spec.md)

### AC-02 (US-01) — error
> **Given** an authorized System Administrator is creating or editing a Putaway Rule in the active warehouse
> **When** the System Administrator attempts to bind a primary SKU rule to a dynamic or inactive Bin, create a second active primary-SKU binding for the same static Bin, assign an inactive SKU or inactive SKU Category, assign a non-Storage target Zone to a dynamic Putaway Rule, enter a non-positive priority or invalid Tier Level preference range (`minimum > maximum` or outside `1..99`), or leave a dynamic rule without both a matching scope (`SKU` or `SKU Category`) and at least one placement constraint, or attempt to hard-delete a rule already referenced by an `expected` commitment or recorded putaway / Stock Ledger entry (allowing soft deactivation instead)
> **Then** the system blocks the save and explains clearly which validation rule failed without modifying existing rules.
>
> — `spec.md §5, AC-02, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Implement `createPutawayRuleUseCase`, `updatePutawayRuleUseCase`, and `deletePutawayRuleUseCase` in `src/modules/inventory/application/putaway-rules-use-cases.ts`
- [ ] Enforce `System Administrator` active role, `consumeWriteAttempt`, cross-module active `Bin`/`Zone`/`SKU`/`SKU Category` checks, and `CONFLICT` on hard-delete of referenced rules
- [ ] Cover all happy/error/authZ branches in `src/modules/inventory/application/putaway-rules.test.ts`

## Edge cases

| Case | Expected behaviour |
|---|---|
| Second active `static_bin` rule on same `staticBinId` | Returns `CONFLICT` without modifying existing rule (`AC-02`). |
| Dynamic rule with `targetZoneId` pointing to `Receiving`/`Quarantine` | Returns `VALIDATION_ERROR` / `CONFLICT` (`AC-02`). |
| Non-`System Administrator` role (e.g. `Picker / Storekeeper`) | Returns `FORBIDDEN` (`AC-11`). |
