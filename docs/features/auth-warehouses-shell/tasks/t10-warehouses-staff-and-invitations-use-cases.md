---
id: T10
title: "Implement staff management, rate-limited direct-add, and single-use invitation use cases"
layer: "app"
deps: ["T7", "T8"]
blocks: ["T13", "T15"]
acs: ["AC-04", "AC-07", "AC-08", "AC-09"]
files_hint:
  - "src/modules/warehouses/application/staff-management.ts"
  - "src/modules/warehouses/application/invitations.ts"
  - "src/modules/warehouses/index.ts"
owner: "Nazarii Lesniak"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T10 — Implement staff management, rate-limited direct-add, and single-use invitation use cases

## Place in the sequence

- **Blocked by:** T7 — Implement auth use cases and public auth facade, T8 — Implement Drizzle repositories for warehouses, memberships, and invitations with `SELECT FOR UPDATE` · **Blocks:** T13 — `SCR-03`/`SCR-04`/`SCR-10`, T15 — `SCR-07`/`SCR-08` · **Wave:** 4.
- **Lane:** shares `src/modules/warehouses/index.ts` with T9 — serialized by `implement`.

## Why (user story)

> **As a** System Administrator
> **I want** to invite staff via single-use expiring `Pending Invitation` links, directly add existing `Account Holder`s by email or username, revoke pending invitations, and assign or revoke any of the 9 fixed operational roles within the 5-`Seat` Free quota
> **So that** my warehouse team operates under strict least-privilege boundaries.
>
> — `spec.md §4, US-03, verbatim` · full text: [spec.md](../spec.md)

This task implements the staff-management and invitation use cases (`listWarehouseMembers`, `directAddWarehouseMember`, `updateMemberRoles`, `removeWarehouseMember`, `listWarehouseInvitations`, `createPendingInvitation`, `revokePendingInvitation`, `inspectPendingInvitation`, `redeemPendingInvitation`) with 5-`Seat` locking, direct-add rate limiting, and single-use redemption.

## Inlined context

> **Flow 3 & Seed Flow 2 runtime rules:**
> - All staff/invite admin actions require active `System Administrator` role (`403 FORBIDDEN` otherwise).
> - `createPendingInvitation`: lock `warehouses` row `FOR UPDATE`, verify `activeMembers + unexpiredPending < 5` (`409 QUOTA_EXCEEDED warehouses.seat_quota_reached`), generate 32-byte random opaque token, store SHA-256 `token_hash` with 7-day `expires_at`, return `invite_url` once.
> - `directAddWarehouseMember`: enforce `direct_add_user` rate limit (`<= 10/min` per caller via `@/modules/auth` `consumeRateLimit`, `429 RATE_LIMITED`), lock `warehouses` row, check `< 5` `Seat`s, lookup target via `@/modules/auth`: if already a member → `409 CONFLICT warehouses.already_member`; if missing, ineligible, or self → uniform `404 NOT_FOUND warehouses.direct_add_unavailable`; else insert active `Seat` with highest-priority initial `active_role`.
> - `updateMemberRoles` / `removeWarehouseMember`: block editing or removing `Warehouse Owner` (`403 warehouses.owner_protected`), block `0` roles (`400 VALIDATION_ERROR`), block removing or demoting last `System Administrator` (`409 warehouses.last_admin_protected`).
> - `redeemPendingInvitation`: lock `warehouses` row `FOR UPDATE`; if caller already holds a `Seat` → `409 warehouses.already_member` **without consuming token**; else atomic `redeemAtomically(tokenHash)` → if null return `410`/`NOT_FOUND warehouses.invitation_invalid`, else insert membership with deterministic initial `active_role`.
>
> — `sad.md §6, Flow 3 & Seed Flow 2, abridged` · full text: [sad.md](../sad.md)

> **Hard rule:** Never log raw invitation tokens; never auto-redeem on `inspectPendingInvitation` (`GET` is strictly read-only).
>
> — `sad.md §8 & spec.md §5 AC-04, abridged` · full text: [spec.md](../spec.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [openapi.yaml](../contracts/openapi.yaml) · [adr/](../adr/)) and follow it. Do not guess.

## Data delta

No DB changes (uses T8 repositories inside `withTransaction()`).

## API contract

Use cases implementing:
- `listWarehouseMembers`, `listWarehouseInvitations` (`200` / `403` / `404`)
- `directAddWarehouseMember` (`201` / `400` / `403` / `404 warehouses.direct_add_unavailable` / `409 warehouses.already_member` | `QUOTA_EXCEEDED warehouses.seat_quota_reached` / `429`)
- `updateMemberRoles` (`200` / `400` / `403 warehouses.owner_protected` / `404` / `409 warehouses.last_admin_protected`)
- `removeWarehouseMember` (`204` / `403 warehouses.owner_protected` / `404` / `409 warehouses.last_admin_protected`)
- `createPendingInvitation` (`201` / `400` / `403` / `404` / `409 QUOTA_EXCEEDED warehouses.seat_quota_reached`)
- `revokePendingInvitation` (`200` / `403` / `404` / `409 warehouses.invitation_not_pending`)
- `inspectPendingInvitation` (`200` / `410 NOT_FOUND warehouses.invitation_invalid`)
- `redeemPendingInvitation` (`200` / `401` / `409 warehouses.already_member` / `410 NOT_FOUND warehouses.invitation_invalid`).

— `contracts/openapi.yaml, staff & invitation operations, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

### AC-04 — cross-context

> **Given** an unexpired, unused `Pending Invitation` open bearer link for a `Custom Warehouse` opened by either an unauthenticated visitor or an already-authenticated `Account Holder`
> **When** an unauthenticated visitor completes registration or Google sign-in in their chosen language (`uk` or `en`), or an already-authenticated `Account Holder` reviews the confirmation screen (showing the target warehouse, pre-assigned roles, and signed-in account with options to join or switch accounts) and explicitly confirms joining
> **Then** the system preserves the chosen language and invitation intent across authentication, never auto-redeems silently on page visit for signed-in accounts, refuses redemption without consuming the link if the signed-in `Account Holder` already holds a `Seat` in that warehouse, and upon valid confirmation atomically redeems the `Pending Invitation` into an active `Seat` with its pre-assigned roles and opens that `Custom Warehouse` workspace instead of empty onboarding.
>
> — `spec.md §5, AC-04, verbatim` · full text: [spec.md](../spec.md)

### AC-07 — happy path

> **Given** an active `System Administrator` in a `Custom Warehouse` with fewer than 5 occupied `Seat`s
> **When** the `System Administrator` creates an open bearer `Pending Invitation` with at least 1 selected operational role, directly adds an existing `Account Holder` by email or username with at least 1 selected role, removes an invited member explicitly, or revokes an unexpired `Pending Invitation`
> **Then** creating a `Pending Invitation` produces a single-use expiring copyable link (not bound to a pre-entered email) and immediately reserves 1 `Seat`; direct-add grants the selected roles, immediately occupies 1 `Seat`, and displays the member in the staff list (telling the admin plainly if that person already holds a `Seat` in this warehouse, and returning one uniform non-enumerating error suggesting to check the input or send a `Pending Invitation` link for any missing, ineligible, or self identifier); explicitly removing an invited member immediately revokes their access and frees 1 `Seat`; and revoking a `Pending Invitation` invalidates the link and releases its reserved `Seat`.
>
> — `spec.md §5, AC-07, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Implement `listWarehouseMembers`, `directAddWarehouseMember`, `updateMemberRoles`, and `removeWarehouseMember` in `src/modules/warehouses/application/staff-management.ts`
- [ ] Implement `listWarehouseInvitations`, `createPendingInvitation`, `revokePendingInvitation`, `inspectPendingInvitation`, and `redeemPendingInvitation` in `src/modules/warehouses/application/invitations.ts`
- [ ] Export these use cases from `src/modules/warehouses/index.ts`
- [ ] Add unit tests covering all invariants, rate-limit delegation, uniform direct-add error, and non-consumption on `already_member`

## Edge cases

| Case | Behaviour |
|---|---|
| Admin direct-adds their own email/username | Returns uniform `NOT_FOUND` (`warehouses.direct_add_unavailable`) — indistinguishable from non-existent account |
| Existing member clicks `Join` on a valid invite link | Returns `CONFLICT` (`warehouses.already_member`); invitation row stays `status = 'pending'` |
| Admin revokes an already-redeemed invitation | Returns `CONFLICT` (`warehouses.invitation_not_pending`) |

## Definition of Done

- [ ] Unit tests in `src/modules/warehouses/application/*.test.ts` pass via `pnpm test:unit` covering all staff and invitation use cases and invariants
- [ ] Every Hard Rule inlined above still holds (zero raw token logs, `inspectPendingInvitation` never mutates DB)
- [ ] `pnpm typecheck` and `pnpm lint` clean
