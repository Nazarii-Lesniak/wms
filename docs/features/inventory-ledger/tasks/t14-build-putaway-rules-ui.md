---
id: T14
title: "Build Putaway Rules Directory (SCR-05) and Rule Create/Edit/Lifecycle dialogs (SCR-06, SCR-07)"
layer: "ui"
deps: ["T11"]
blocks: ["T16"]
acs: ["AC-01", "AC-02", "AC-11"]
files_hint:
  - "src/app/[locale]/w/[warehouseId]/inventory/putaway-rules/page.tsx"
  - "src/app/[locale]/w/[warehouseId]/inventory/putaway-rules/loading.tsx"
  - "src/modules/inventory/presentation/putaway-rules-client.tsx"
  - "src/modules/inventory/presentation/putaway-rule-form-dialog.tsx"
  - "src/modules/inventory/presentation/putaway-rule-lifecycle-dialog.tsx"
  - "src/modules/inventory/presentation/putaway-rules-ui.test.tsx"
owner: "Frontend Lead"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T14 — Build Putaway Rules Directory (SCR-05) and Rule Create/Edit/Lifecycle dialogs (SCR-06, SCR-07)

## Place in the sequence

- **Blocked by:** T11 — Implement Inventory Zod schemas, error mapping, Server Actions, and uk/en i18n catalog · **Blocks:** T16 — Add Playwright E2E tests · **Wave:** 5 (parallel with T12, T13).
- **Lane:** Own lane (`app/.../putaway-rules/**`, `putaway-rules-client.tsx`, `putaway-rule-form-dialog.tsx`, `putaway-rule-lifecycle-dialog.tsx`).

## Why (user story)

> **As a** System Administrator
> **I want** to create, edit, prioritize, softly deactivate or reactivate, and delete unused `Putaway Rule` entries—including binding a primary `SKU` to a `static` `Bin` and setting `SKU Category`, target `Zone`, `Tier Level` preference, and mixing rules—within the active warehouse
> **So that** incoming stock and putaway suggestions automatically direct each product to the right rack location without modifying physical `Bin` topology records.
>
> — `spec.md §4, US-01, verbatim` · full text: [spec.md](../spec.md)

This task delivers `SCR-05` (Putaway Rules Directory), `SCR-06` (Create/Edit Rule Form), and `SCR-07` (Lifecycle Confirmation Dialog) composing `docs/design-system.md` primitives.

## Inlined context

> **SCR-05 states:** `default`, `loading`, `empty`, `error`, `success` (`WorkspaceShell`, `ActiveCartBanner`, `FilterBar`, `StatusBadge`, `DataTable`, `Button`, `PageSkeleton`, `EmptyState`, `ErrorAlert`, `Toast`).
> **SCR-06 states:** `default`, `loading`, `validation`, `error`, `success` (`FormDialog`, `SelectField`, `TextField`, `CheckboxField`, `Button`, `ErrorAlert`, `Toast`).
> **SCR-07 states:** `default`, `loading`, `error` (`409 CONFLICT` with `Switch to Soft Deactivate` CTA), `success` (`ConfirmDialog`, `StatusBadge`, `Button`, `ErrorAlert`, `Toast`).
>
> — `screens.md §Screens, SCR-05..SCR-07, abridged` · full text: [screens.md](../screens.md)

> **Hard rule:** `force-dynamic` RSC; `System Administrator`-only mutation buttons hidden/denied for non-admin roles (`AC-11`, `sad.md` §4).
>
> — `sad.md §4, Strategic Choice 1, abridged` · full text: [sad.md](../sad.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([screens.md](../screens.md) · [spec.md](../spec.md) · [docs/design-system.md](../../../design-system.md)) and follow it. Do not guess.

## Data delta

No DB changes.

## API contract

Reads `listPutawayRules` (`<= 100` rows/page) and calls `createPutawayRule`, `updatePutawayRule`, and `deletePutawayRule` Server Actions (`contracts/openapi.yaml`).

— `contracts/openapi.yaml, listPutawayRules / createPutawayRule / updatePutawayRule / deletePutawayRule, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

### AC-01 (US-01) — happy
> **Given** an authorized System Administrator is working in an active warehouse with configured Zone and Bin locations and catalog SKU and SKU Category records
> **When** the System Administrator creates a Putaway Rule (either binding one primary SKU to an active static Bin—allowing a SKU to bind one or more static Bins while limiting each static Bin to at most one active primary SKU—or configuring a dynamic rule specifying at least one matching scope (`SKU` or `SKU Category`) and at least one Storage placement criterion across target Storage Zone, preferred Tier Level range, or mixed-SKU / mixed-Batch flags, with ascending priority rank where equal ranks are allowed), updates its priority or preferences, softly deactivates or reactivates it, or deletes a rule that has never been referenced by any `expected` commitment or recorded putaway / Stock Ledger entry
> **Then** the system persists the Putaway Rule within that warehouse, confirms the change, and immediately applies active rules to subsequent putaway suggestions without altering underlying Bin topology records.
>
> — `spec.md §5, AC-01, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Create `src/app/[locale]/w/[warehouseId]/inventory/putaway-rules/page.tsx` and `loading.tsx` (`SCR-05` `force-dynamic`)
- [ ] Implement `putaway-rules-client.tsx` (`SCR-05` table/cards, filters, role-gated create/edit/lifecycle triggers)
- [ ] Implement `putaway-rule-form-dialog.tsx` (`SCR-06` `static_bin` vs `dynamic` conditional fields)
- [ ] Implement `putaway-rule-lifecycle-dialog.tsx` (`SCR-07` soft toggle + hard delete with `409 CONFLICT` soft-deactivate fallback CTA)
- [ ] Write component tests in `putaway-rules-ui.test.tsx`

## Edge cases

| Case | Expected behaviour |
|---|---|
| Hard delete returns `409 CONFLICT` (referenced by ledger/expected) | `SCR-07` displays `ErrorAlert` and offers `Switch to Soft Deactivate` action (`AC-02`, `screens.md`). |
| Switching `ruleKind` between `static_bin` and `dynamic` in `SCR-06` | Clears incompatible fields (`staticBinId` vs `targetZoneId`/`tierRange`/mixing) cleanly. |
