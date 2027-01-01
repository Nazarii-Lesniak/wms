---
status: Accepted
owner: "Architect / Tech Lead"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2027-01-01"
feature_size: "L"
ticket: "roadmap-step-14"
---

# 0002 — Serve role-gated Overview queues and instant-scan lookup server-side

- **Status:** Accepted
- **Date:** 2027-01-01
- **Deciders:** Architect, Nazarii Lesniak

## Context

Operational Overview (`SCR-06` / `SCR-07`) must provide Checker, Packer, and Loader roles with an instant scan input that navigates straight to the matched order's execution screen plus a queue of the next 5 eligible orders and completed-today count, provide Management roles with a shift activity summary, and continue strictly redacting expected stock quantities, SKU lists, pending discrepancy counts, and short-pick variance hints whenever the active role is `Inventory Auditor`.

## Decision drivers

- Operational Overview load p95 ≤ 300 ms and instant-scan lookup p95 ≤ 250 ms (`spec.md` §6 NFR).
- Server-side `Inventory Auditor` blind-count secrecy and cross-tenant isolation (`spec.md` §5 AC-10, §6.1 Security).
- Zero new infrastructure and adherence to `src/modules/analytics` read-only projection conventions (`docs/architecture-map.md`).

## Considered options

1. **Extend server-side `getOperationalOverview` with role-gated projections and add a role-gated server lookup `resolveOverviewScanTarget` for instant scan** — Computes top-5 eligible orders, completed-today count, and management shift activity strictly per active role (never emitted for `inventory_auditor`), and validates scanned cart/order/parcel barcodes server-side against the caller's warehouse and stage eligibility.
2. **Fetch full outbound order lists on the client in Overview and match scanned barcodes in browser JavaScript** — Sends unpaginated order data to the client, duplicates stage-eligibility rules outside domain boundaries, and increases accidental data-exposure risk.

## Decision outcome

**Chosen:** Option 1. Keeping queue projections and scan matching server-side enforces tenant isolation, stage eligibility, and `Inventory Auditor` secrecy at the trust boundary while keeping Overview payloads small and fast.

## Consequences

**Positive**
- `Inventory Auditor` secrecy is guaranteed server-side: sensitive fields never leave the server.
- Instant scan matches cart, order, and parcel codes consistently across desktop and mobile without shipping full order lists to the browser.

**Negative**
- Adds one new read-only lookup path (`resolveOverviewScanTarget`) and small indexed queries to `analytics-read-repository.ts`.

**Neutral**
- When Step 15 adds `outbound_orders.desired_ship_date`, the existing top-5 queue projection can incorporate deadline ordering without changing the client contract.

## Links

- Spec: [[../spec.md]]
- SAD: [[../sad.md]] §4, §5, §6
- Related ADR: [[../../../../adr/0002-modular-domain-monolith-and-biome-layer-boundaries]]
