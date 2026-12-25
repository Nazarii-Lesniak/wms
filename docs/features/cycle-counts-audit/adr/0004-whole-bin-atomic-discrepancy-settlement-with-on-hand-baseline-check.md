---
status: Accepted
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-12-23"
feature_size: "M"
ticket: "Step 8 (cycle-counts-audit)"
---

# 0004 — Expose single-owner settleAuditDiscrepancyInTx in inventory with on-hand baseline verification

- **Status:** Accepted
- **Date:** 2026-12-23
- **Deciders:** Architect, Nazarii Lesniak

## Context

`docs/adr/0002` restricts all `stock_quants` and `stock_ledger` writes strictly to `src/modules/inventory`, and Step 5's manual `createLostAndFoundAdjustmentUseCase` rejects `Soft Freeze` bins. Step 8 must settle whole-`Bin` `Discrepancy Adjustment` approvals atomically against audit-frozen bins—re-verifying live `on_hand` balances, enforcing `on_hand >= allocated` on both write-offs and `Storage -> Quarantine` reclassifications, checking expiry at approval time, and posting zero-sum `Stock Ledger` entries stamped with `cycle_count_variance`.

## Decision drivers

- `docs/adr/0002`: single-owner inventory writes enforced by Biome `noRestrictedImports`.
- `docs/adr/0003`: deterministic lock order `warehouses -> documents -> tasks -> locations -> stock_quants -> stock_ledger`.
- `spec.md` AC-06, AC-07, AC-13(b), §6 NFR: 0 non-zero `Stock Ledger` drifts; manual `lost_and_found` adjustments remain blocked on frozen bins.

## Considered options

1. **Dedicated in-transaction `settleAuditDiscrepancyInTx` facade on `@/modules/inventory`** — Participates in `audit`'s `withResultTransaction()`, bypasses manual `isFrozen` rejection only for audit settlement (verifying an active audit hold exists), checks `on_hand` baseline drift per `(SKU, Batch, Quality Status)` tuple, enforces `on_hand >= allocated` on write-offs and `Storage -> Quarantine` reclassifications, checks warehouse-local expiry at approval time, and posts balanced zero-sum `Stock Ledger` rows stamped with `cycle_count_variance`.
2. **Temporarily unfreeze the `Bin`, invoke public `createLostAndFoundAdjustment` in a loop per line, then re-freeze on error** — Breaks single-transaction atomicity, risks concurrent picks/allocations during the unfreeze window, and triggers external `60 writes/min` rate limits on multi-SKU bins.
3. **Allow `src/modules/audit/infrastructure` to write `stock_quants` and `stock_ledger` directly** — Violates `docs/adr/0002` and `biome.json` single-owner inventory boundary.

## Decision outcome

**Chosen:** Option 1. Preserves Biome-enforced single-owner inventory integrity and strict lock ordering while keeping manual `lost_and_found` freeze protection intact and settling multi-line `Bin` counts atomically in one transaction.

## Consequences

**Positive**
- Zero-sum `Stock Ledger` guarantee and lock ordering stay centralized in `inventory`.
- Multi-SKU whole-`Bin` adjustments settle atomically with no unfreeze race window and no per-line rate-limit penalty.

**Negative**
- Adds a new internal facade method to `@/modules/inventory` that must be covered by integration concurrency tests.

**Neutral**
- `audit` owns adjustment/finding tables and calls `settleAuditDiscrepancyInTx` inside `withResultTransaction()`.

## Links

- Spec: [[../spec.md]]
- SAD: [[../sad.md]] §4, §5, §6
- Related ADR: [[0002-origin-tagged-bin-freeze-holds-with-cached-is-frozen]]
