---
status: Accepted
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-12-14"
feature_size: "L"
ticket: "inventory-ledger"
---

# 0006 — Track Expected Putaway Commitments Explicitly and Redirect Atomically on Soft Freeze via IoC Hook

- **Status:** Accepted
- **Date:** 2026-12-14
- **Deciders:** Nazarii Lesniak (Architect / Tech Lead)

## Context

`US-05` (`AC-09`) and `AC-12` require `inventory-ledger` to reserve `quantity_expected` on suggested target `Bin` locations, consume or release those commitments atomically, prevent hard-deletion of any `Putaway Rule` referenced by an `expected` commitment (`AC-02`), and atomically redirect `expected` balances inside the same transaction when `topology` places a `Soft Freeze` on the target `Bin` (`softFreezeBin` or `applyAutomaticShortPickFreeze`), retaining an `unplaced` exception flag if no eligible fallback `Bin` exists.

## Decision drivers

- `spec.md` `AC-02`, `AC-09`, `AC-12`: Atomic same-transaction `Soft Freeze` redirection, `unplaced` exception visibility (`SCR-01`), and permanent `Putaway Rule` reference traceability.
- `docs/adr/0002` & `biome.json`: Zero circular module imports between `topology` and `inventory` (`noImportCycles: "error"`).
- `docs/adr/0003`: All redirected `stock_quants` updates must preserve canonical row-lock ordering inside `withTransaction()`.

## Considered options

1. **Dedicated `expected_commitments` table synchronized with `stock_quants.quantity_expected` + transactional `InventoryFreezeRedirectPort` registered into `topology`** — Each expected putaway reservation is stored in `expected_commitments` (`bin_id`, `sku_id`, `batch_id`, `quality_status`, `quantity_expected`, `putaway_rule_id`, `operation_reference`, `status: 'active' | 'unplaced_frozen' | 'consumed' | 'released'`), mirrored in `stock_quants.quantity_expected` / `is_unplaced`, and redirected synchronously when `topology` invokes `setBinFreezeRedirectHandler` inside `Soft Freeze` `tx`.
2. **Aggregate-only `quantity_expected` + `is_unplaced` columns on `stock_quants` paired with a `putaway_rules.has_references` boolean flag and synchronous `Soft Freeze` redirect** — Omits `expected_commitments`, performs synchronous Tier 1–4 fallback redirection on `Soft Freeze` directly over `stock_quants`, and records rule usage via a boolean column on `putaway_rules` rather than per-commitment rows.

## Decision outcome

**Chosen:** Option 1 (`expected_commitments` + transactional `InventoryFreezeRedirectPort`). It preserves per-commitment `putaway_rule_id` references even after consumption/release (`AC-02`), enables Step 6 inbound tasks to consume or release exact expected commitments without guessing, guarantees atomic `Soft Freeze` redirection (`AC-12`) without import cycles, and surfaces any stranded `unplaced` expectations immediately in `SCR-01`.

## Consequences

**Positive**
- Atomic `Soft Freeze` redirect prevents `quantity_expected` from blocking capacity on a frozen bin or stranding inbound putaways.
- Preserves exact `putaway_rule_id` lineage for `AC-02` hard-delete protection and Step 6 putaway task consumption.

**Negative**
- Adds one table (`expected_commitments`) and a small IoC hook extension to `src/modules/topology`.
- Freezing a bin with many distinct `expected_commitments` acquires canonical row locks on the fallback bins within the freeze transaction.

**Neutral**
- Registration of the `InventoryFreezeRedirectPort` handler happens at module/app composition (`src/modules/inventory` / `src/app/` wiring) without static `topology -> inventory` imports.

## Links

- Spec: [[../spec.md]] (`US-01`, `US-05`, `AC-02`, `AC-09`, `AC-12`)
- SAD: [[../sad.md]] §4, §5, §6
- Related ADR: [[./0005-unify-putaway-rules-with-base-uom-capacity-cascade.md]]
