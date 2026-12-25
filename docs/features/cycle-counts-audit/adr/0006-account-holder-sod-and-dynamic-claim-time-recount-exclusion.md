---
status: Accepted
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-12-23"
feature_size: "M"
ticket: "Step 8 (cycle-counts-audit)"
---

# 0006 — Enforce Account Holder SoD and Claim-time recount exclusion dynamically against active memberships

- **Status:** Accepted
- **Date:** 2026-12-23
- **Deciders:** Architect, Nazarii Lesniak

## Context

In `wms`, a single `Account Holder` may hold multiple roles via `Role Switcher`, and a Free-tier `Custom Warehouse` can start with a single `Warehouse Owner` seat. Both `Discrepancy Adjustment` approval (`AC-08`) and rejected `attempt + 1` recount claiming (`AC-06`) require independence by `Account Holder` identity without deadlocking solo owners or `Sandbox Warehouse` evaluators.

## Decision drivers

- `spec.md` AC-06, AC-08, §6.1: `Account Holder`-level SoD (never `activeRole` alone); exclude `Pending Invitation` and deactivated seats; count `Warehouse Owner`; dynamic evaluation at Claim / Approve time.
- `docs/idea-brief.md` §6 Critique #3: prevent self-approved write-offs via `Role Switcher` in multi-seat `Custom Warehouse`s while keeping `Sandbox Warehouse` solo-evaluable.

## Considered options

1. **Dynamic in-transaction membership check at Approve time (SoD) and Claim time (`attempt + 1`)** — Query active accepted `warehouse_memberships` (`status = 'active'`) inside `withResultTransaction()`, counting `Warehouse Owner` alongside `warehouse_manager` (for SoD) and `inventory_auditor` (for `attempt + 1`). In `Custom Warehouse`, block self-approval if ≥1 other active supervisor/owner exists (else require override `Reason Code` + non-empty note + permanent `sole-supervisor self-approved` badge); in `Sandbox Warehouse`, allow with `sandbox self-approved` badge.
2. **Snapshot eligibility flags at Submit / Reject time** — Deadlocks a `Bin` if the only other auditor or supervisor is deactivated or leaves the warehouse between Reject and Claim/Approve.
3. **Hard-block self-approval in all `Custom Warehouse`s with zero solo-owner exception** — Deadlocks 1-seat Free-tier `Custom Warehouse`s after their first `Short-Pick` until a second user is invited.

## Decision outcome

**Chosen:** Option 1. Evaluates real-time active staff inside the same ACID transaction as Claim/Approve, preventing both `Role Switcher` self-approval bypasses and solo-warehouse deadlocks.

## Consequences

**Positive**
- Always reflects current active memberships (never stale after staff removal or invitation acceptance).
- Leaves an unmistakable permanent audit badge (`sole-supervisor self-approved` vs. `sandbox self-approved`) on every self-approved adjustment.

**Negative**
- Adds one indexed `warehouse_memberships` lookup inside `claimBlindRecountTask` and `approveDiscrepancyAdjustment`.

**Neutral**
- `warehouses` exposes a narrow transactional helper (`countOtherActiveRoleHoldersInTx`) consumed by `audit`.

## Links

- Spec: [[../spec.md]]
- SAD: [[../sad.md]] §4, §8
- Related ADR: [[0005-server-side-auditor-redaction-and-coarse-prior-view-ledger]]
