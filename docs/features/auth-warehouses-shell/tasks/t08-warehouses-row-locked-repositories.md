---
id: T8
title: "Implement Drizzle repositories for warehouses, memberships, and invitations with SELECT FOR UPDATE"
layer: "infra"
deps: ["T2", "T4"]
blocks: ["T9", "T10"]
acs: ["AC-04", "AC-05", "AC-06", "AC-07", "AC-08", "AC-09", "AC-10", "AC-13", "AC-14"]
files_hint:
  - "src/modules/warehouses/infrastructure/"
owner: "Nazarii Lesniak"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T8 — Implement Drizzle repositories for warehouses, memberships, and invitations with SELECT FOR UPDATE

## Place in the sequence

- **Blocked by:** T2 — Promote warehouses, memberships, invitations, and FK SQL migrations and Drizzle schema, T4 — Implement 9-role hierarchy, quota/owner/last-admin invariants, and `ActiveWorkProviderPort` · **Blocks:** T9 — Warehouse lifecycle & shell context use cases, T10 — Staff & invitations use cases · **Wave:** 3 (runs in parallel with T7).
- **Lane:** own lane.

## Why (user story)

> **As an** Account Holder
> **I want** to create my first `Custom Warehouse` from a clean onboarding screen within the Free-tier cap of 1 owned `Custom Warehouse`
> **So that** I have an isolated tenant workspace ready to configure.
>
> — `spec.md §4, US-02, verbatim` · full text: [spec.md](../spec.md)

This task implements the transactional Drizzle repositories for `warehouses`, `warehouse_memberships`, and `warehouse_invitations` using deterministic parent-first `SELECT ... FOR UPDATE` row locking inside `withTransaction()`.

## Inlined context

> **Chosen:** Option 1. Lock the `users` row before counting/inserting an owned `Custom Warehouse`; lock the `warehouses` row before counting active members + unexpired `Pending Invitation`s and inserting a new `Seat` or invitation; redeem an invitation with an atomic `UPDATE ... WHERE token_hash = $1 AND status = 'pending' AND expires_at > now() RETURNING *` after locking the parent `warehouses` row.
>
> — `adr/0004-enforce-quotas-and-invitations-with-pg-row-locks.md §Considered options & §Decision outcome, ADR-0004, abridged` · full text: [ADR-0004](../adr/0004-enforce-quotas-and-invitations-with-pg-row-locks.md)

> **Hard rule:** All mutations run inside `withTransaction()` over `pg.Pool` / Neon WebSocket `Pool` (never `drizzle-orm/neon-http`); cursor pagination (`after` / `before` / `limit` on UUIDv7 `id`) for list queries; SHA-256 hash of raw invite token stored in `token_hash` (never raw token at rest).
>
> — `sad.md §8 & data-model.md §Entities, Persistence & ID strategy, abridged` · full text: [sad.md](../sad.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [data-model.md](../data-model.md) · [adr/](../adr/)) and follow it. Do not guess.

## Data delta

Reads/writes `warehouses`, `warehouse_memberships`, `warehouse_invitations` (and locks `users` row via `SELECT id FROM users WHERE id = $1 FOR UPDATE`):
- Owned quota query: `SELECT count(*) FROM warehouses WHERE owner_id = $1 AND is_sandbox = FALSE` (`idx_warehouses_owner_id`).
- Occupied `Seat` count: active `warehouse_memberships` count + `warehouse_invitations` count where `status = 'pending' AND expires_at > NOW()` (`idx_warehouse_invitations_warehouse_status_expires`).
- Single-use redemption: `UPDATE warehouse_invitations SET status = 'redeemed', redeemed_by_user_id = $2, redeemed_at = NOW(), updated_at = NOW() WHERE token_hash = $1 AND status = 'pending' AND expires_at > NOW() RETURNING *`.

— `data-model.md §Entities & §Indexes, Aggregate 2 warehouses, abridged` · full text: [data-model.md](../data-model.md)

## API contract

Internal persistence layer backing all `/api/v1/warehouses/*` and `/api/v1/invitations/*` operations (exposed in T9/T10/T13–T15).

— `contracts/openapi.yaml, warehouse & invitation operations, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

### AC-06 — domain invariant

> **Given** an authenticated `Account Holder` on the Free tier who already owns 1 `Custom Warehouse`
> **When** the `Account Holder` attempts to create a second `Custom Warehouse`
> **Then** the system blocks creation and explains plainly that the Free tier allows at most 1 owned `Custom Warehouse`; conversely, holding an invited `Seat` in another owner's warehouse does not block the `Account Holder` from creating their own 1 `Custom Warehouse`.
>
> — `spec.md §5, AC-06, verbatim` · full text: [spec.md](../spec.md)

### AC-08 — domain invariant

> **Given** a `Custom Warehouse` on the Free tier where active members plus unexpired `Pending Invitation`s already equal 5 `Seat`s
> **When** a `System Administrator` attempts to create another `Pending Invitation` or directly add another `Account Holder`, or when anyone attempts to redeem an expired, revoked, or already-used invitation link
> **Then** the system enforces the 5-`Seat` Free quota and single-use invitation invariant by blocking the action and explaining plainly that the 5-`Seat` limit is reached or that the invitation link is no longer valid.
>
> — `spec.md §5, AC-08, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Implement `WarehouseRepository` (`src/modules/warehouses/infrastructure/warehouse-repository.ts`) with `lockUserRowForUpdate`, `lockWarehouseRowForUpdate`, `countOwnedCustomWarehouses`, cursor-paginated `listAccessibleWarehouses`, `createWarehouseWithOwnerSeat`, `updateWarehouseMetadata`, and `deleteWarehouseCascade`
- [ ] Implement `MembershipRepository` (`src/modules/warehouses/infrastructure/membership-repository.ts`) with live `(warehouseId, userId)` lookup, `updateActiveRole`, cursor-paginated `listWarehouseMembers`, `countSystemAdministrators`, `insertMembership`, `updateGrantedRoles`, and `deleteMembership`
- [ ] Implement `InvitationRepository` (`src/modules/warehouses/infrastructure/invitation-repository.ts`) with `countUnexpiredPending`, cursor-paginated `listWarehouseInvitations` (computing `display_status = 'expired'` dynamically), `insertInvitation`, `findByTokenHash`, `redeemAtomically`, and `revokePending`
- [ ] Add reusable synthetic test fixture helpers (`buildTestAccountHolder`, `buildTestWarehouse`, `buildTestMembership`, `buildTestPendingInvitation`) and repository integration tests

## Edge cases

| Case | Behaviour |
|---|---|
| Invitation has `status = 'pending'` and `expires_at <= NOW()` | Excluded from `countUnexpiredPending` (0 `Seat`s), rejected by `redeemAtomically`, mapped to `display_status: "expired"` in history list |
| Two concurrent `redeemAtomically` calls with the same `token_hash` | Exactly one returns the updated row; the second returns `null` |
| `deleteWarehouseCascade` called on a warehouse with members & invitations | Removes warehouse, cascades memberships & invitations, and sets `users.last_visited_warehouse_id = NULL` |

## Definition of Done

- [ ] Repository integration tests pass against PostgreSQL 18 via `pnpm test:integration` verifying row-lock helpers, dynamic expiry, cascade delete, and cursor pagination
- [ ] Every Hard Rule inlined above still holds (zero `neon-http`, hashed tokens only, parent-first lock order)
- [ ] `pnpm typecheck` and `pnpm lint` clean
