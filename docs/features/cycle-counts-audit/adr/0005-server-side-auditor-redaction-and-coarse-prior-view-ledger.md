---
status: Accepted
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-12-23"
feature_size: "M"
ticket: "Step 8 (cycle-counts-audit)"
---

# 0005 — Enforce server-side Inventory Auditor redaction and coarse prior-view ledger

- **Status:** Accepted
- **Date:** 2026-12-23
- **Deciders:** Architect, Nazarii Lesniak

## Context

`spec.md` AC-11, AC-13(e), §6.1, and §7 require 100% blind-count secrecy while active role is `Inventory Auditor` (zero expected `SKU` lists, `SKU`-scoped campaign titles, `Stock Quant`/`Stock Ledger` balances, adjustment outcome tags, or variance numbers leaked—and search must never act as an existence oracle), plus an *"expected stock may have been viewed"* audit notice whenever an `Account Holder` viewed non-redacted balances beforehand.

## Decision drivers

- `spec.md` AC-11, AC-13(e), §6.1, §7 KPI: 100% blind-count secrecy enforcement rate (0 leaks).
- `spec.md` §6 NFR: p95 ≤ 200 ms browse/filter; `$0` Neon Free storage (1 GB) and compute limits.

## Considered options

1. **Server-side redaction in `audit` and `inventory` read queries + coarse `audit_balance_view_logs` table keyed by `(warehouse_id, user_id)`** — When `activeRole === "inventory_auditor"`, query repositories omit sensitive columns from DTOs and exclude redacted columns from SQL `WHERE` search predicates; non-redacted balance-bearing views upsert `last_viewed_at` per `(warehouse_id, user_id)` (1 row per member per warehouse, 24-hour default lookback window).
2. **Client-side UI hiding only** — Expected balances and variance numbers would still travel in RSC/JSON payloads and remain searchable via API parameters, failing §6.1 and §7 secrecy guarantees.
3. **Per-`(warehouse_id, user_id, bin_id)` append-only view log** — Multiplies write volume on every stock/order list render, risks Neon Free CU-hr and 1 GB storage bloat, and is easily bypassed by searching stock by `SKU`.

## Decision outcome

**Chosen:** Option 1. Guarantees zero network-level leakage or search-oracle bypass for `Inventory Auditor` while keeping prior-view tracking bounded to O(1) rows per warehouse member (`audit_balance_view_logs` upsert).

## Consequences

**Positive**
- Network payloads and SQL search queries never expose expected stock or variances to active `Inventory Auditor` sessions.
- Bounded storage (`≤ 1` row per `(warehouse, Account Holder)`), negligible Neon Free write footprint.

**Negative**
- In a multi-role session, viewing an unrelated `Bin`'s stock within 24 hours still stamps the advisory *"expected stock may have been viewed"* badge on a submitted count (conservative false-positive trade-off).

**Neutral**
- `spec.md` §8 Q2's default 24-hour lookback window is adopted as a named constant in `audit/domain` (easily tunable without migration).

## Links

- Spec: [[../spec.md]]
- SAD: [[../sad.md]] §4, §8
- Related ADR: [[0006-account-holder-sod-and-dynamic-claim-time-recount-exclusion]]
