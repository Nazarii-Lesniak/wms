---
status: Accepted
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-12-08"
feature_size: "M"
ticket: "Step 2 — auth-warehouses-shell"
---

# 0003 — Scope Tenant Context by Warehouse URL Path and DB-Persisted Per-Warehouse Active Role

- **Status:** Accepted
- **Date:** 2026-12-08
- **Deciders:** Nazarii Lesniak (Architect / Owner)

## Context

An `Account Holder` may simultaneously hold `Seat`s in multiple `Custom Warehouse`s (e.g., owning one and being invited to another) and may open two warehouses side-by-side in separate browser tabs (`spec.md` §6.1, `AC-10`). Storing a single mutable `activeWarehouseId` or `activeRole` on the global session causes cross-tab context bleed where an action submitted in Tab A mutates Tab B's warehouse.

## Decision drivers

- Zero cross-tenant leaks and zero multi-tab context bleed (`spec.md` §6.1, §7, `AC-10`).
- Deterministic per-`(Account Holder, warehouse)` active role persistence, with same-warehouse tabs synchronizing on the next action (`AC-10`).
- Immediate enforcement of mid-session role revocation and warehouse deletion on the member's next action (`AC-09`, `AC-13`).
- Clean bookmarkable bilingual URLs (`/[locale]/w/[warehouseId]/...`) compatible with Next.js 16 App Router `typedRoutes`.

## Considered options

1. **Warehouse-scoped URL path (`/[locale]/w/[warehouseId]/...`) + DB-persisted `(user_id, warehouse_id) -> active_role` verified server-side on every request** — Every route and Server Action receives an explicit `warehouseId`, verifies an active `Seat` and live role grant in PostgreSQL, and reads/clamps the persisted `active_role` for that `(user_id, warehouse_id)` pair.
2. **Warehouse-scoped URL path (`/[locale]/w/[warehouseId]/...`) + per-warehouse signed cookie map for `active_role`** — Avoids a DB write on role switch while keeping URLs tenant-scoped, but breaks same-warehouse synchronization across devices, grows cookie headers with warehouse count, and still requires a live DB membership/grant query on every request.
3. **URL query parameter (`?warehouseId=...`) + DB-persisted `(user_id, warehouse_id) -> active_role`** — Preserves per-tab tenant context without nested path segments, but is easily dropped across redirects, form submissions, and `next-intl` locale switches.

## Decision outcome

**Chosen:** Option 1. Embedding `warehouseId` in the App Router path segment (`/[locale]/w/[warehouseId]/...`) and persisting `active_role` on the membership row `(user_id, warehouse_id)` completely isolates different warehouses across tabs, guarantees same-warehouse tabs and sessions stay synchronized via live DB reads (unlike Option 2), avoids fragile query-string propagation (Option 3), and enforces tenant authorization on every server render and Server Action without trusting client state.

## Consequences

**Positive**
- Complete multi-tab tenant isolation; impossible for Tab A to accidentally mutate Tab B's warehouse.
- Mid-session role revocations (`AC-09`) and warehouse deletions (`AC-13`) take effect on the very next server request or action.
- Every downstream module (Steps 3–10) inherits one uniform `[warehouseId]` layout guard.

**Negative**
- URLs include the UUIDv7 `warehouseId` segment (mitigated by clean breadcrumbs and the shell warehouse switcher).
- Every authenticated workspace route performs a lightweight indexed membership lookup (within the `≤ 250 ms` warm read budget).

**Neutral**
- Deterministic post-login landing (`AC-01`: last visited active warehouse → owned → first invited → `SCR-04` onboarding) stores a lightweight `last_visited_warehouse_id` hint on the user profile solely for initial redirect resolution, never as an authorization source.

## Links

- Spec: [[../spec.md]]
- SAD: [[../sad.md]] §4
- Related ADR: [[0001-use-hybrid-ssr-shell-with-client-interactive-islands]], [[0006-isolate-auth-and-warehouses-with-ioc-active-work-port]]
