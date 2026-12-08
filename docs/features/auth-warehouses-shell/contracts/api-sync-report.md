---
status: Approved
owner: "Nazarii Lesniak"
updated_at: "2026-12-08"
feature_size: "M"
---

# API Sync Report — auth-warehouses-shell

> Derived from [`data-model.md`](../data-model.md), [`sad.md`](../sad.md) (§4–§6, `target_surfaces: [backend-service, web-frontend]`, `ADR-0001`–`0006`), [`spec.md`](../spec.md) (§4–§5), and [`src/shared/errors/index.ts`](../../../../src/shared/errors/index.ts).
> **Async / events:** None — all 9 runtime flows in `sad.md` §6 are synchronous request→response (`contracts/events.md` is N/A).
> **Delivery note (`ADR-0001`):** UI mutations execute via Next.js Server Actions and Better Auth HTTP Route Handlers (`/api/auth/[...all]`); `contracts/openapi.yaml` locks the canonical typed input/output/error contract shared across both Server Actions and HTTP endpoints.

## Section A — Field-origins table

| Schema path | Origin | Confidence |
|---|---|---|
| `AccountHolder.id` | `data-model.md` → `users.id` (UUIDv7 PK) | high |
| `AccountHolder.email` | `data-model.md` → `users.email` (`VARCHAR(255)`) | high |
| `AccountHolder.email_verified` | `data-model.md` → `users.email_verified` (`BOOLEAN`) | high |
| `AccountHolder.username` | `data-model.md` → `users.username` (`VARCHAR(30)`, `^[A-Za-z0-9_-]{3,30}$`) | high |
| `AccountHolder.display_name` | `data-model.md` → `users.display_name` (`VARCHAR(80)`) | high |
| `AccountHolder.image` | `data-model.md` → `users.image` (`TEXT`, nullable) | high |
| `AccountHolder.last_visited_warehouse_id` | `data-model.md` → `users.last_visited_warehouse_id` (`UUID`, nullable FK) | high |
| `AccountHolder.created_at` | `data-model.md` → `users.created_at` (`TIMESTAMPTZ`) | high |
| `SignUpRequest.password` / `SignInRequest.password` / `AccountUpdateRequest.*_password` | `data-model.md` → `accounts.password` (salted scrypt hash) + `spec.md` `AC-01` (`minLength: 8`) | high |
| `SignInRequest.identifier` / `DirectAddMemberRequest.identifier` | `data-model.md` → `users.email` / `users.username` (`AC-01`, `AC-07`) | high |
| `SignUpRequest.locale` / `SignInRequest.locale` / `GoogleCallbackRequest.locale` | `spec.md` `AC-01`, `AC-04` (`uk` / `en` preservation) | high |
| `*.invite_token` / `InvitationToken` | `data-model.md` → `warehouse_invitations.token_hash` (opaque token hashed at rest) | high |
| `GoogleCallbackRequest.{code,state}` / `GoogleLinkRequest.{code,state}` | `data-model.md` → `verifications` + OAuth 2.0 callback (`sad.md` §6 Flow 1 & Flow 5) | high |
| `AuthSuccessResponse.redirect_target` / `NextWarehouseResponse.{next_warehouse_id,redirect_target}` | Computed from `users.last_visited_warehouse_id`, `warehouses.owner_id`, `warehouse_memberships.user_id` (`AC-01`, `AC-13`, `AC-14`) | medium |
| `AccountSettingsResponse.linked_providers` | `data-model.md` → `accounts.provider_id` (`credential`, `google`) | high |
| `AccountSettingsResponse.quota_summary.*` | Computed from `warehouses` (`owner_id`, `is_sandbox = FALSE`) + `spec.md` `AC-12` | medium |
| `Warehouse.{id,owner_id,name,address,timezone,is_sandbox,created_at}` | `data-model.md` → `warehouses.*` (`name` 2–80, `address` ≤255, `timezone` ≤64) | high |
| `DangerZoneDeleteRequest.confirmation_name` | `data-model.md` → `warehouses.name` verbatim case-sensitive match (`AC-13`) | high |
| `WarehouseMembership.{id,warehouse_id,user_id,is_owner,granted_roles,active_role,created_at}` | `data-model.md` → `warehouse_memberships.*` (1..9 canonical `OperationalRole` enum) | high |
| `WarehouseMember.{email,username,display_name}` | `data-model.md` → `users.{email,username,display_name}` joined for `SCR-07` | high |
| `WarehouseShellContextResponse.role_clamped` | Computed in Flow 4 / Seed Flow 1 when revoked active role is clamped (`AC-09`, `AC-10`) | medium |
| `WarehouseShellContextResponse.active_work_banner` | Read-only `ActiveWorkProviderPort` contract (`ADR-0006`, `AC-11`; returns `null` in Step 2) | medium |
| `WarehouseInvitation.{id,warehouse_id,granted_roles,status,expires_at,redeemed_at,revoked_at,created_at}` | `data-model.md` → `warehouse_invitations.*` | high |
| `WarehouseInvitation.display_status` | Derived from `status` + `expires_at <= NOW()` (`expired` history state, `spec.md` §8 resolved) | medium |
| `CreateInvitationResponse.invite_url` | Derived from generated opaque token + app base URL + locale (`AC-07`) | medium |
| `InvitationPreviewResponse.{warehouse_name,granted_roles,expires_at,already_member}` | `data-model.md` → `warehouses.name`, `warehouse_invitations.{granted_roles,expires_at}`, `warehouse_memberships` (`AC-04`) | high |
| `*Page.{items,has_next,has_prev,next_cursor}` | Derived (cursor pagination wrapper convention) | high |
| `*Page.{occupied_seats,max_seats}` | Computed from `warehouse_memberships` + unexpired `warehouse_invitations` (`AC-07`, `AC-08`) | medium |

## Section B — Drift findings (4-point checklist)

1. **Endpoint ↔ data-model** *(core)* — **✓ PASS.** Every one of the 23 operations reads or writes ≥1 entity in `data-model.md` (`users`, `sessions`, `accounts`, `verifications`, `auth_rate_limits`, `warehouses`, `warehouse_memberships`, `warehouse_invitations`).
2. **Error code ↔ repo error definition** *(core)* — **✓ PASS (accepted with user).**
   - Repo error registry: [`src/shared/errors/index.ts`](../../../../src/shared/errors/index.ts) (`APP_ERROR_CODES` in `UPPER_SNAKE_CASE`, envelope `{code, message, details?}` — intentional repo deviation from template's `module.error_name` top-level code; neutral `module.error_name` sub-reasons live in `details.reason`).
   - 5 of 8 codes (`VALIDATION_ERROR`, `FORBIDDEN`, `NOT_FOUND`, `QUOTA_EXCEEDED`, `INTERNAL_ERROR`) already exist verbatim in `APP_ERROR_CODES`.
   - 3 codes (`UNAUTHORIZED`, `CONFLICT`, `RATE_LIMITED`) are **proposed additions** to `src/shared/errors/index.ts` to be added during `/sdd:implement auth-warehouses-shell` (required for `401`, `409` collision/duplicate/last-admin, and `429` cooldown responses).
3. **Validation ↔ constraint** *(core)* — **✓ PASS.** Every `minLength`, `maxLength`, `pattern`, `enum`, and `minItems` matches `data-model.md` `CHECK` constraints and `spec.md` §5 verbatim (`username` `^[A-Za-z0-9_-]{3,30}$`, `display_name` 1–80, `password` ≥8, `warehouse.name` 2–80, `granted_roles` `minItems: 1` over the 9 canonical `OperationalRole` values).
4. **OpenAPI ↔ sequence** *(supporting)* — **✓ PASS.** All 7 UI-driven flows and 2 seed flows in `sad.md` §6 (including every `alt`/`else` error/authorization branch) map to explicit operations and responses; 0 orphan sequences, 0 sequence gaps.

### Back-feed coverage cross-check (§4 User Stories & §5 ACs)

| User Story | ACs | Operations covering |
|---|---|---|
| `US-01` | `AC-01`–`AC-04` | `signUpWithPassword`, `signInWithCredentials`, `completeGoogleSignIn`, `getCurrentAccount`, `inspectPendingInvitation`, `redeemPendingInvitation` |
| `US-02` | `AC-05`, `AC-06` | `createCustomWarehouse`, `listAccessibleWarehouses` |
| `US-03` | `AC-07`–`AC-09` | `listWarehouseMembers`, `directAddWarehouseMember`, `updateMemberRoles`, `removeWarehouseMember`, `listWarehouseInvitations`, `createPendingInvitation`, `revokePendingInvitation` |
| `US-04` | `AC-10`, `AC-11` | `getWarehouseShellContext`, `switchActiveRole` |
| `US-05` | `AC-12` | `listAccessibleWarehouses`, `getWarehouseShellContext`, `getCurrentAccount`, `updateCurrentAccount`, `linkGoogleAccount`, `signOutCurrentSession` |
| `US-06` | `AC-13` | `updateWarehouseMetadata`, `deleteWarehouseInDangerZone` |
| `US-07` | `AC-14` | `leaveWarehouse` |
