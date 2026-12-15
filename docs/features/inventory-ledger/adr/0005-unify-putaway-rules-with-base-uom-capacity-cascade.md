---
status: Accepted
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-12-14"
feature_size: "L"
ticket: "inventory-ledger"
---

# 0005 — Store Static-Bin Bindings and Dynamic Rules in One Putaway Rules Table with Base-UoM Capacity Math

- **Status:** Accepted
- **Date:** 2026-12-14
- **Deciders:** Nazarii Lesniak (Architect / Tech Lead)

## Context

`Putaway Rule` entries (`US-01`, `AC-01`, `AC-02`, `AC-09`) live inside `inventory` rather than on `topology`'s `bins` table (`CONTEXT.md`). They encompass both static-bin primary-SKU bindings (1 SKU may bind ≥1 static `Bin`, while each static `Bin` allows at most 1 active primary `SKU`) and dynamic placement rules (`SKU` or `SKU Category` scope + ≥1 `Storage` constraint across target `Zone`, `Tier Level` `1..99`, or mixed-SKU / mixed-Batch flags), support ascending priority ranks (`> 0`), block hard deletion once referenced by an `expected` commitment or `Stock Ledger` entry, and drive both manual move capacity checks (`AC-06`) and four-tier putaway suggestions (`AC-09`) calculated strictly from `SKU` `Base UoM` metric weights and per-unit dimensions.

## Decision drivers

- `spec.md` `AC-01`, `AC-02`: Single active primary-SKU limit per static `Bin`, dynamic rule scope + constraint checks, and reference-locked hard-delete protection.
- `spec.md` `AC-06`, `AC-09`: Cumulative weight (`on-hand + expected + incoming`) and per-unit dimensions computed strictly from `Base UoM` metrics, skipping weight-capped bins for unweighed SKUs.
- `spec.md` `AC-12`: Cross-context topology mode-flip (`static <-> dynamic`) and catalog deactivation/deletion guards against active or softly deactivated rules.

## Considered options

1. **Unified `putaway_rules` table (`rule_mode: 'static_primary_sku' | 'dynamic_rule'`) with partial unique static-bin index and pure-domain `Base UoM` four-tier cascade** — Stores both rule kinds in one table with mode-specific `CHECK` constraints, enforces `UNIQUE(warehouse_id, static_bin_id) WHERE rule_mode = 'static_primary_sku' AND is_active = true`, tracks references via `expected_commitments.putaway_rule_id` and `stock_ledger_entries.putaway_rule_id`, and evaluates Tier 1 (`Quarantine`) -> Tier 2 (bound `static`) -> Tier 3 (`dynamic_rule`: `SKU` before `SKU Category`, priority rank, creation order) -> Tier 4 (`dynamic` `Storage` fallback) in pure TypeScript.
2. **Two separate tables (`static_bin_bindings` and `dynamic_putaway_rules`)** — Splits bindings and dynamic rules into separate tables with separate FKs on ledger/expected rows and dual-table directory/reference queries.

## Decision outcome

**Chosen:** Option 1 (Unified `putaway_rules` table with partial unique static-bin index and `Base UoM` cascade). A single table keeps `putaway_rule_id` foreign keys unified across `expected_commitments` and `stock_ledger_entries`, avoids dual-table cursor pagination in `SCR-05`, and simplifies `AC-12` reference checks from `topology` and `catalog`.

## Consequences

**Positive**
- Single `putaway_rule_id` foreign key cleanly enforces `AC-02` hard-delete protection and audit traceability.
- Pure-domain four-tier putaway and `Base UoM` capacity evaluation is 100% unit-testable without database setup.

**Negative**
- Uses nullable mode-specific columns constrained by PostgreSQL `CHECK` clauses rather than separate tables' `NOT NULL` columns.

**Neutral**
- `topology` `updateBin` (`static <-> dynamic` mode flip) must inspect both active and softly deactivated `putaway_rules` rows (`AC-12(a)`).

## Links

- Spec: [[../spec.md]] (`US-01`, `US-03`, `US-05`, `AC-01`, `AC-02`, `AC-06`, `AC-09`, `AC-12`)
- SAD: [[../sad.md]] §4, §5
- Related ADR: [[./0006-track-expected-commitments-and-redirect-atomically-on-soft-freeze.md]]
