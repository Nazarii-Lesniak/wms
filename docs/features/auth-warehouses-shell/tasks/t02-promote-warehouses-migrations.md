---
id: T2
title: "Promote warehouses, memberships, invitations, and FK SQL migrations and Drizzle schema"
layer: "migration"
deps: ["T1"]
blocks: ["T8"]
acs: ["AC-04", "AC-05", "AC-06", "AC-07", "AC-08", "AC-09", "AC-10", "AC-13", "AC-14"]
files_hint:
  - "docs/features/auth-warehouses-shell/migrations/03_create_warehouses.up.sql"
  - "docs/features/auth-warehouses-shell/migrations/03_create_warehouses.down.sql"
  - "docs/features/auth-warehouses-shell/migrations/04_create_warehouse_memberships.up.sql"
  - "docs/features/auth-warehouses-shell/migrations/04_create_warehouse_memberships.down.sql"
  - "docs/features/auth-warehouses-shell/migrations/05_create_warehouse_invitations.up.sql"
  - "docs/features/auth-warehouses-shell/migrations/05_create_warehouse_invitations.down.sql"
  - "docs/features/auth-warehouses-shell/migrations/06_add_users_last_visited_warehouse_fk.up.sql"
  - "docs/features/auth-warehouses-shell/migrations/06_add_users_last_visited_warehouse_fk.down.sql"
  - "src/shared/db/schema/warehouses.ts"
  - "src/shared/db/schema/index.ts"
owner: "Nazarii Lesniak"
estimate: "S"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T2 — Promote warehouses, memberships, invitations, and FK SQL migrations and Drizzle schema

## Place in the sequence

- **Blocked by:** T1 — Promote auth core and rate-limit SQL migrations and Drizzle auth schema · **Blocks:** T8 — Implement Drizzle repositories for warehouses, memberships, and invitations with `SELECT FOR UPDATE` · **Wave:** 2 (depends on `users` table from T1).
- **Lane:** `layer: migration` — serialized after T1.

## Why (user story)

> **As a** System Administrator
> **I want** to invite staff via single-use expiring `Pending Invitation` links, directly add existing `Account Holder`s by email or username, revoke pending invitations, and assign or revoke any of the 9 fixed operational roles within the 5-`Seat` Free quota
> **So that** my warehouse team operates under strict least-privilege boundaries.
>
> — `spec.md §4, US-03, verbatim` · full text: [spec.md](../spec.md)

This task promotes the tenant tables (`warehouses`, `warehouse_memberships`, `warehouse_invitations`) and the `users.last_visited_warehouse_id` FK migration, plus exports the complete Drizzle schema barrel.

## Inlined context

> **Resolved Open Question (`spec.md` §8 #1):** `Pending Invitation` links expire after **7 days (168 hours)** by default; expired rows remain in `warehouse_invitations` history (rendered as `Expired` when `status = 'pending' AND expires_at <= NOW()`) and consume **0 `Seat`s** without requiring a background cleanup cron.
>
> — `data-model.md §Header, OQ #1 resolution, verbatim` · full text: [data-model.md](../data-model.md)

> **Hard rule:** Canonical 9 fixed operational role codes used in `CHECK` constraints across `warehouse_memberships` and `warehouse_invitations`: `system_administrator`, `warehouse_manager`, `wms_operator`, `receiver`, `picker`, `checker`, `packer`, `loader`, `inventory_auditor`.
>
> — `data-model.md §Entities, Aggregate 2 warehouses, verbatim` · full text: [data-model.md](../data-model.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [data-model.md](../data-model.md) · [openapi.yaml](../contracts/openapi.yaml) · [adr/](../adr/)) and follow it. Do not guess.

## Data delta

Staged migration pairs to promote into live `migrations/` (`0004`–`0007`):
- `03_create_warehouses.{up,down}.sql` -> `warehouses` (`id`, `owner_id FK RESTRICT`, `name` 2..80 trimmed, `address`, `timezone DEFAULT 'Europe/Kyiv'`, `is_sandbox DEFAULT FALSE`; `idx_warehouses_owner_id`)
- `04_create_warehouse_memberships.{up,down}.sql` -> `warehouse_memberships` (`warehouse_id FK CASCADE`, `user_id FK CASCADE`, `is_owner`, `granted_roles TEXT[]` `cardinality >= 1` subset of 9 codes, `active_role` `is_owner OR active_role = ANY(granted_roles)`; `uq_warehouse_memberships_warehouse_user`, `idx_warehouse_memberships_user_id`)
- `05_create_warehouse_invitations.{up,down}.sql` -> `warehouse_invitations` (`warehouse_id FK CASCADE`, `token_hash CHAR(64) UNIQUE`, `granted_roles TEXT[]`, `status IN ('pending','redeemed','revoked')`, `expires_at > created_at`, `redeemed_at`/`revoked_at` checks; `idx_warehouse_invitations_warehouse_status_expires` + partial FK indexes)
- `06_add_users_last_visited_warehouse_fk.{up,down}.sql` -> `users.last_visited_warehouse_id FK -> warehouses(id) ON DELETE SET NULL` + `idx_users_last_visited_warehouse_id`

— `data-model.md §Entities & §Indexes, Aggregate 2 warehouses, abridged` · full text: [data-model.md](../data-model.md)

## API contract

Internal — no API surface.

## Acceptance criteria

### AC-04, AC-05, AC-06, AC-07, AC-08, AC-09, AC-10, AC-13, AC-14 — DB constraint invariants

> **Given** a `Custom Warehouse` on the Free tier where active members plus unexpired `Pending Invitation`s already equal 5 `Seat`s
> **When** a `System Administrator` attempts to create another `Pending Invitation` or directly add another `Account Holder`, or when anyone attempts to redeem an expired, revoked, or already-used invitation link
> **Then** the system enforces the 5-`Seat` Free quota and single-use invitation invariant by blocking the action and explaining plainly that the 5-`Seat` limit is reached or that the invitation link is no longer valid.
>
> — `spec.md §5, AC-08, verbatim` · full text: [spec.md](../spec.md)

> **Given** an authenticated member viewing warehouse settings for a `Custom Warehouse`
> **When** ... the `Warehouse Owner` reads the irreversibility warning and confirms by typing the exact current warehouse name verbatim
> **Then** ... upon valid owner confirmation atomically removes the warehouse along with all its memberships and `Pending Invitation`s, immediately releases the owner's Free-tier warehouse quota...
>
> — `spec.md §5, AC-13, abridged` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Promote staged migrations `03`–`06` into live `migrations/0004`–`0007` (`.up.sql` and `.down.sql`)
- [ ] Define Drizzle tables (`warehouses`, `warehouseMemberships`, `warehouseInvitations`) in `src/shared/db/schema/warehouses.ts`
- [ ] Re-export `auth` and `warehouses` schemas from `src/shared/db/schema/index.ts`
- [ ] Verify full `pnpm db:migrate` -> `pnpm db:rollback` -> `pnpm db:migrate` cycle against PostgreSQL 18

## Edge cases

| Case | Behaviour |
|---|---|
| Deleting a `warehouses` row in `Danger Zone` | Cascades `warehouse_memberships` and `warehouse_invitations`, sets `users.last_visited_warehouse_id = NULL` |
| Inserting an invited membership with `active_role` not in `granted_roles` or empty `granted_roles` | Rejected at PostgreSQL layer by `CHECK` constraints |
| Inserting `warehouse_invitations` with `status = 'redeemed'` and `redeemed_at IS NULL` | Rejected at PostgreSQL layer by `CHECK` constraint |

## Definition of Done

- [ ] Staged migrations `03`–`06` are promoted to live `migrations/` and apply, roll back, and re-apply cleanly
- [ ] `src/shared/db/schema/warehouses.ts` and `src/shared/db/schema/index.ts` match every SQL column and index
- [ ] Every Hard Rule inlined above still holds
- [ ] `pnpm typecheck` and `pnpm lint` clean
