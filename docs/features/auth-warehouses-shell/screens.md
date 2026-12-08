---
status: approved
feature_size: "M"
tool: "code"
updated_at: "2026-12-08"
---

# Screens — auth-warehouses-shell

> The canonical **screen manifest** — every screen in every state — produced by `screens` (between
> `api` and `tasks`) and read by `tasks` (each `ui` task cites SCR ids + states), `implement`
> (builds the screen to the declared states) and `review` (the built screen must match this).
> Downstream stages reference **only this manifest** — never the raw Figma / `.pen` file.

## Source

- **Tool:** code (from `docs/design-system.md`)
- **File:** inline wireframes below

## Screens

### SCR-01 — Sign-In Screen

- **Route:** `/[locale]/sign-in` (`?invite=<token>` optional)
- **Sources:** `spec.md` AC-01, AC-02, AC-03, AC-04, §6.1; `sad.md` §6 Flow 1; `openapi.yaml` `signInWithCredentials`, `completeGoogleSignIn`.

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| default | Unauthenticated visitor opens `/[locale]/sign-in` (optional pending-invite context banner when arriving from `SCR-03`) | `LocaleLayout`, `BaseCursorSurface`, `NEW: AuthCard`, `NEW: TextField`, `NEW: Button`, `NEW: ErrorAlert` (info, conditional) | wireframe below (`SCR-01 default`) |
| loading | Submitting credentials/Google sign-in or SSR session-guard redirect for already-authenticated `Account Holder` | `LocaleLayout`, `NEW: AuthCard`, `NEW: Button` (pending/disabled), `NEW: PageSkeleton` | wireframe below (`SCR-01 default` — pending button / skeleton) |
| validation | `400 VALIDATION_ERROR` — empty or malformed identifier/password (AC-02) | `NEW: AuthCard`, `NEW: TextField` (`aria-invalid` + inline error) | wireframe below (`SCR-01 error / validation`) |
| error (invalid credentials) | `401 UNAUTHORIZED` (`auth.invalid_credentials`, AC-02, Flow 1) | `NEW: AuthCard`, `NEW: ErrorAlert` (error), `NEW: TextField`, `NEW: Button` | wireframe below (`SCR-01 error / validation`) |
| error (rate-limited) | `429 RATE_LIMITED` (`<= 10/15m` IP+identifier or `<= 50/15m` IP ceiling, AC-02, §6.1, Flow 1) | `NEW: AuthCard`, `NEW: ErrorAlert` (warning cooldown), `NEW: Button` | wireframe below (`SCR-01 error / validation`) |
| error (Google collision) | `409 CONFLICT` (`auth.unverified_email_collision`, AC-03, Flow 1) — refuses silent merge into unverified password account | `NEW: AuthCard`, `NEW: ErrorAlert` (warning — sign in with password, then link Google in `SCR-09`) | wireframe below (`SCR-01 error / validation`) |
| empty | N/A: authentication form has no data collection to be empty | — | — |
| success | N/A: successful sign-in immediately redirects to `SCR-03` (pending invite), `SCR-05` (resolved warehouse), or `SCR-04` (empty onboarding) (AC-01) | — | — |

```text
+--------------------------------------------------+
| SCR-01 default (mobile <768px & desktop centered)|
| [WMS Logo]                            [UK | EN]  |
|--------------------------------------------------|
| (opt) Info: Sign in to continue to invite link   |
|                                                  |
| Sign in to your account                          |
|                                                  |
| Email or username                                |
| [____________________________________________]   |
|                                                  |
| Password                                         |
| [____________________________________] [Show]    |
|                                                  |
| [           Sign in (primary, 44px+)         ]   |
| ------------------- or ------------------------- |
| [      Continue with Google (secondary)      ]   |
|                                                  |
| No account yet? [Create account -> SCR-02]       |
+--------------------------------------------------+

+--------------------------------------------------+
| SCR-01 error / validation                        |
| [WMS Logo]                            [UK | EN]  |
|--------------------------------------------------|
| ! [ErrorAlert: Invalid credentials / Cooldown /  |
|    Unverified email collision guidance]          |
|                                                  |
| Email or username                                |
| [bad_input___________________________________]   |
| * Inline Zod validation message (aria-describedby)|
| ...                                              |
+--------------------------------------------------+
```

### SCR-02 — Registration Screen

- **Route:** `/[locale]/sign-up` (`?invite=<token>` optional)
- **Sources:** `spec.md` AC-01, AC-02, AC-03, AC-04, §6.1; `sad.md` §6 Flow 1; `openapi.yaml` `signUpWithPassword`, `completeGoogleSignIn`.

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| default | Unauthenticated visitor opens `/[locale]/sign-up` (optional pending-invite context banner) | `LocaleLayout`, `BaseCursorSurface`, `NEW: AuthCard`, `NEW: TextField`, `NEW: Button`, `NEW: ErrorAlert` (info, conditional) | wireframe below (`SCR-02 default`) |
| loading | Submitting registration/Google sign-in or SSR session-guard redirect | `LocaleLayout`, `NEW: AuthCard`, `NEW: Button` (pending/disabled), `NEW: PageSkeleton` | wireframe below (`SCR-02 default` — pending button / skeleton) |
| validation | `400 VALIDATION_ERROR` — invalid email, username outside 3–30 `[a-zA-Z0-9_-]`, empty display name, or password `< 8` chars (AC-01, AC-02) | `NEW: AuthCard`, `NEW: TextField` (`aria-invalid` + inline errors) | wireframe below (`SCR-02 default` with inline field errors) |
| error (collision / duplicate) | `409 CONFLICT` (`auth.google_email_collision`, duplicate email, or duplicate username, AC-03, Flow 1) | `NEW: AuthCard`, `NEW: ErrorAlert` (error/warning — prompt Google sign-in or pick another username) | wireframe below (`SCR-02 default` with top `ErrorAlert`) |
| error (rate-limited) | `429 RATE_LIMITED` (`<= 10/15m` per source IP, AC-02, §6.1, Flow 1) | `NEW: AuthCard`, `NEW: ErrorAlert` (warning cooldown) | wireframe below (`SCR-02 default` with top `ErrorAlert`) |
| empty | N/A: registration form has no data collection to be empty | — | — |
| success | N/A: successful registration immediately redirects to `SCR-03` (pending invite) or `SCR-04` (empty onboarding) (AC-01) | — | — |

```text
+--------------------------------------------------+
| SCR-02 default (mobile <768px & desktop centered)|
| [WMS Logo]                            [UK | EN]  |
|--------------------------------------------------|
| (opt) Info: Create account to join warehouse     |
| (opt) ! [ErrorAlert: Google collision / 429]     |
|                                                  |
| Create your account                              |
| Email            [___________________________]   |
| Username (3-30)  [___________________________]   |
| Display name     [___________________________]   |
| Password (8+)    [___________________] [Show]    |
|                                                  |
| [        Create account (primary, 44px+)     ]   |
| ------------------- or ------------------------- |
| [      Continue with Google (secondary)      ]   |
|                                                  |
| Already have an account? [Sign in -> SCR-01]     |
+--------------------------------------------------+
```

### SCR-03 — Invitation Redemption Screen

- **Route:** `/[locale]/invite/[token]`
- **Sources:** `spec.md` AC-04, AC-08; `sad.md` §6 Seed Flow 2 & Flow 1; `openapi.yaml` `inspectPendingInvitation`, `redeemPendingInvitation`.

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| default (unauthenticated) | Unauthenticated visitor opens a valid, unexpired `Pending Invitation` link (`200` preview) | `LocaleLayout`, `BaseCursorSurface`, `NEW: AuthCard`, `NEW: StatusBadge`, `NEW: Button` (Sign In / Create Account preserving locale + token) | wireframe below (`SCR-03 default`) |
| default (authenticated confirm) | Signed-in `Account Holder` (not yet a member) opens valid link (`200` preview, `already_member: false`); never auto-redeems on visit (AC-04) | `LocaleLayout`, `BaseCursorSurface`, `NEW: AuthCard`, `NEW: StatusBadge`, `NEW: Button` (Join Warehouse / Switch Account) | wireframe below (`SCR-03 default`) |
| loading | Inspecting invitation token or redeeming Seat atomically | `LocaleLayout`, `NEW: AuthCard`, `NEW: PageSkeleton`, `NEW: Button` (pending/disabled) | wireframe below (`SCR-03 default` — skeleton / pending) |
| error (invalid / expired / revoked / used) | `410` (`NOT_FOUND` / `warehouses.invitation_invalid`, AC-08) on inspect or concurrent redemption race | `LocaleLayout`, `NEW: AuthCard`, `NEW: ErrorAlert` (error), `NEW: Button` (Go to Workspace / Sign In) | wireframe below (`SCR-03 error`) |
| error (already a member) | `200` (`already_member: true`) or `409 CONFLICT` (`warehouses.already_member`, AC-04) — token preserved unconsumed | `LocaleLayout`, `NEW: AuthCard`, `NEW: ErrorAlert` (info/warning), `NEW: Button` (Open Warehouse / Switch Account) | wireframe below (`SCR-03 error`) |
| empty | N/A: invitation token route resolves to either a valid invitation preview or an invalid/already-member state | — | — |
| validation | N/A: screen has no free-text input fields | — | — |
| success | N/A: atomic redemption immediately redirects to `SCR-05` for the joined `Custom Warehouse` (AC-04) | — | — |

```text
+--------------------------------------------------+
| SCR-03 default (authenticated confirmation)      |
| [WMS Logo]                            [UK | EN]  |
|--------------------------------------------------|
| You are invited to join                          |
| Warehouse: Kyiv Central Hub                      |
| Assigned roles: [Picker] [Checker] (StatusBadge) |
| Expires: 2026-12-15 12:00                        |
|                                                  |
| Signed in as: user@example.test (@user_01)       |
|                                                  |
| [         Join Warehouse (primary)           ]   |
| [         Switch Account (secondary)         ]   |
| (Unauthenticated variant replaces bottom two     |
|  CTAs with: [Sign in] and [Create account])      |
+--------------------------------------------------+

+--------------------------------------------------+
| SCR-03 error (invalid/expired or already member) |
| [WMS Logo]                            [UK | EN]  |
|--------------------------------------------------|
| ! [ErrorAlert: Invitation link is no longer      |
|    valid / You already hold a Seat (link kept)]  |
|                                                  |
| [    Open Workspace / Sign in (primary)      ]   |
| (opt) [      Switch Account (secondary)      ]   |
+--------------------------------------------------+
```

### SCR-04 — Empty Warehouse Onboarding Screen

- **Route:** `/[locale]/onboarding`
- **Sources:** `spec.md` AC-05, AC-06, AC-13, AC-14; `sad.md` §6 Flow 2; `openapi.yaml` `createCustomWarehouse`.

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| empty (primary default) | Authenticated `Account Holder` holds 0 accessible warehouses (post-signup, post-delete, post-leave, or displaced member); optional context banner explaining deletion/leave/removal | `LocaleLayout`, `BaseCursorSurface`, `NEW: AuthCard`, `NEW: EmptyState`, `NEW: ErrorAlert` (info, conditional), `NEW: TextField`, `NEW: Button` | wireframe below (`SCR-04 empty`) |
| loading | Initial SSR/hydration load or submitting warehouse creation | `LocaleLayout`, `NEW: AuthCard`, `NEW: PageSkeleton`, `NEW: Button` (pending/disabled) | wireframe below (`SCR-04 empty` — skeleton / pending) |
| validation | `400 VALIDATION_ERROR` — trimmed warehouse name `< 2` or `> 80` chars (AC-05, Flow 2) | `NEW: AuthCard`, `NEW: TextField` (`aria-invalid` + inline error) | wireframe below (`SCR-04 empty` with inline error) |
| error (quota / server) | `409 QUOTA_EXCEEDED` (`warehouses.owned_warehouse_quota_reached`, AC-06) or unexpected server failure | `NEW: AuthCard`, `NEW: ErrorAlert` (error) + Retry / Open Workspace CTA | wireframe below (`SCR-04 empty` with top `ErrorAlert`) |
| success | N/A: successful creation immediately redirects to `SCR-05` for the new `Custom Warehouse` (AC-05) | — | — |

```text
+--------------------------------------------------+
| SCR-04 empty (zero accessible warehouses)        |
| [WMS Logo]        [Account Settings] [UK | EN]   |
|--------------------------------------------------|
| (opt) Info: [ErrorAlert: Warehouse was deleted / |
|        You left the warehouse / Access removed]  |
|                                                  |
| [EmptyState] Create your first Custom Warehouse  |
| Free tier includes 1 owned Custom Warehouse and  |
| up to 5 staff Seats.                             |
|                                                  |
| Warehouse name * (2-80 chars)                    |
| [____________________________________________]   |
| Address (optional)                               |
| [____________________________________________]   |
| Timezone                                         |
| [Europe/Kyiv________________________________v]   |
|                                                  |
| [      Create Custom Warehouse (primary)     ]   |
|                              [Log out (ghost)]   |
+--------------------------------------------------+
```

### SCR-05 — Workspace Shell & Overview Screen

- **Route:** `/[locale]/w/[warehouseId]`
- **Sources:** `spec.md` AC-09, AC-10, AC-11, AC-12, AC-13, AC-14; `sad.md` §6 Flow 4 & Flow 5; `openapi.yaml` `getWarehouseShellContext`, `listAccessibleWarehouses`, `switchActiveRole`.

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| default | Authenticated member enters active `Custom Warehouse` with no cross-role active work (`active_work_banner: null`) | `LocaleLayout`, `BaseCursorSurface`, `NEW: WorkspaceShell`, `NEW: StatusBadge`, `NEW: Button` | wireframe below (`SCR-05 default`) |
| default (active work banner) | `ActiveWorkProviderPort` returns in-progress task/cart with `owningRole != activeRole` (AC-11, Flow 4) | `NEW: WorkspaceShell`, `NEW: ActiveCartBanner` (persistent, non-overlapping, Switch back & Resume CTA), `NEW: StatusBadge`, `NEW: Button` | wireframe below (`SCR-05 default` with banner slot) |
| loading | Initial shell/overview SSR or client navigation / role switch pending (AC-12) | `NEW: WorkspaceShell`, `NEW: PageSkeleton` (`CLS <= 0.1`), `NEW: Button` (pending) | wireframe below (`SCR-05 default` — skeleton) |
| error (role clamped) | `role_clamped: true` after admin revoked previous active role, or `403 FORBIDDEN` on ungranted role switch (AC-09, AC-10, Flow 4) | `NEW: WorkspaceShell`, `NEW: Toast` / `NEW: ErrorAlert` (warning — role clamped notice) | wireframe below (`SCR-05 default` with notice) |
| error (lost Seat / load failure) | `404 NOT_FOUND` (deleted warehouse or removed Seat → redirect to next warehouse or `SCR-04` with notice, AC-13); transient fetch error → section-level `ErrorAlert` with Retry CTA | `NEW: WorkspaceShell`, `NEW: ErrorAlert` (error + Retry), `NEW: Toast` | wireframe below (`SCR-05 error`) |
| empty | N/A: Overview always displays active warehouse summary and role-filtered quick links (0-warehouse state routes to `SCR-04`) | — | — |
| validation | N/A: shell navigation and `Role Switcher` select from server-constrained options | — | — |
| success | Successful role switch, warehouse switch, or post-delete/post-leave landing notice (AC-10, AC-13, AC-14) | `NEW: WorkspaceShell`, `NEW: Toast` | wireframe below (`SCR-05 default` with toast) |

```text
+----------------------------------------------------------------------+
| SCR-05 default — Desktop (>=1024px)                                  |
| +-------------------+----------------------------------------------+ |
| | [Warehouse v]     | [! ActiveCartBanner (if owningRole!=active)] | |
| |  + Create (SCR-10)| [Switch back & Resume]                       | |
| |-------------------|----------------------------------------------| |
| | [Role Switcher v] | Overview — Kyiv Central Hub   [Active Role]  | |
| |-------------------|                                              | |
| | v Operations      | +------------------+ +---------------------+ | |
| |   Overview *      | | Role & Access    | | Free-Tier Quota     | | |
| |   Receiving(SCR06)| | System Admin     | | 2 / 5 Seats (tab)   | | |
| |   Picking (SCR06) | +------------------+ +---------------------+ | |
| | v Administration  |                                              | |
| |   Staff (SCR-07)  | Quick actions (role-filtered cards)          | |
| |   Settings(SCR08) | [Manage Staff ->] [Warehouse Settings ->]    | |
| |-------------------|                                              | |
| | [Theme] [UK|EN]   |                                              | |
| | [Account ->SCR-09]|                                              | |
| +-------------------+----------------------------------------------+ |
| (Sidebar collapses to click-triggered icon-rail popovers & resizes)  |
+----------------------------------------------------------------------+

+------------------------------------+
| SCR-05 default — Mobile (<768px)   |
| [=] Kyiv Central Hub  [RoleBadge]  |
|------------------------------------|
| [! ActiveCartBanner (opt)       ]  |
| [Switch back & Resume (44px+)   ]  |
|------------------------------------|
| Overview — Kyiv Central Hub        |
| +--------------------------------+ |
| | Free-Tier Quota: 2 / 5 Seats   | |
| +--------------------------------+ |
| | [Manage Staff -> (44px+)]      | |
| | [Warehouse Settings -> (44px+)]| |
| +--------------------------------+ |
| (Tap [=] opens full mobile drawer  |
|  with identical switchers, groups, |
|  theme/locale & Account -> SCR-09) |
+------------------------------------+

+------------------------------------+
| SCR-05 error (load failure)        |
| ! [ErrorAlert: Failed to load      |
|    workspace context]  [Retry]     |
+------------------------------------+
```

### SCR-06 — Upcoming Module Placeholder Screen

- **Route:** `/[locale]/w/[warehouseId]/[module]` (`topology`, `catalog`, `inventory`, `inbound`, `outbound`, `tasks`, `audit`, `analytics`)
- **Sources:** `spec.md` AC-10, AC-12; `sad.md` §6 Flow 5.

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| empty (primary default) | Member clicks a future WMS module permitted for their active role in `SCR-05` navigation (AC-12) | `NEW: WorkspaceShell`, `NEW: EmptyState`, `NEW: StatusBadge`, `NEW: Button` (Back to Overview) | wireframe below (`SCR-06 empty`) |
| loading | Navigation transition into placeholder route (AC-12) | `NEW: WorkspaceShell`, `NEW: PageSkeleton` | wireframe below (`SCR-06 empty` — skeleton) |
| error (forbidden / lost Seat) | `403 FORBIDDEN` (active role does not permit module) → `ErrorAlert` with Role Switcher / Overview CTA; `404 NOT_FOUND` → redirect to next warehouse or `SCR-04` (AC-09, AC-10) | `NEW: WorkspaceShell`, `NEW: ErrorAlert`, `NEW: Button` | wireframe below (`SCR-06 empty` — error variant) |
| validation | N/A: read-only placeholder screen with no form inputs | — | — |
| success | N/A: read-only placeholder screen with no mutations | — | — |

```text
+--------------------------------------------------+
| SCR-06 empty (inside WorkspaceShell)             |
| [Module Title — e.g. Inventory & Stock]          |
| Active role: [Warehouse Manager] (StatusBadge)   |
|--------------------------------------------------|
| [EmptyState]                                     |
| This module is scheduled for an upcoming step.   |
| Your role access and navigation route are ready. |
|                                                  |
| [          Back to Overview (primary)        ]   |
+--------------------------------------------------+
```

### SCR-07 — Staff & Invitations Management Screen

- **Route:** `/[locale]/w/[warehouseId]/staff`
- **Sources:** `spec.md` AC-07, AC-08, AC-09, §6.1; `sad.md` §6 Flow 3; `openapi.yaml` `listWarehouseMembers`, `directAddWarehouseMember`, `updateMemberRoles`, `removeWarehouseMember`, `listWarehouseInvitations`, `createPendingInvitation`, `revokePendingInvitation`.

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| default | Active `System Administrator` opens `/staff`; displays `N/5 Seats` (`tabular-nums`), Members `DataTable` (Owner badge, granted roles, Edit Roles & Remove actions), Invitations `DataTable` (`Pending`/`Expired`/`Revoked`/`Redeemed`, Revoke action), Create Invite Link form, and Direct-Add form (AC-07) | `NEW: WorkspaceShell`, `NEW: StatusBadge`, `NEW: DataTable`, `NEW: RoleCheckboxGroup`, `NEW: TextField`, `NEW: Button`, `NEW: ConfirmDialog` | wireframe below (`SCR-07 default`) |
| loading | Initial list fetch or pending create/direct-add/edit/revoke/remove mutation | `NEW: WorkspaceShell`, `NEW: PageSkeleton`, `NEW: Button` (pending/disabled) | wireframe below (`SCR-07 default` — skeleton / pending) |
| empty (invitations) | Zero invitation records exist in warehouse (Members always has `>= 1` Owner row) | `NEW: WorkspaceShell`, `NEW: EmptyState` (inside Invitations section with CTA to create link) | wireframe below (`SCR-07 default` — empty invitations) |
| validation | `400 VALIDATION_ERROR` — `0` roles selected on create/direct-add/role-edit, or empty direct-add identifier (AC-07, AC-09) | `NEW: RoleCheckboxGroup` (inline error + remove guidance), `NEW: TextField` (`aria-invalid`) | wireframe below (`SCR-07 error / validation`) |
| error (non-admin) | `403 FORBIDDEN` — active role is not `System Administrator` (AC-09, Flow 3) | `NEW: WorkspaceShell`, `NEW: ErrorAlert` (error — access denied), `NEW: Button` (Back to Overview) | wireframe below (`SCR-07 error / validation`) |
| error (5-Seat quota full) | `409 QUOTA_EXCEEDED` (`warehouses.seat_quota_reached`, AC-08, Flow 3) — active + unexpired pending `>= 5` | `NEW: ErrorAlert` (warning — 5-Seat cap reached; Create/Direct-Add disabled) | wireframe below (`SCR-07 error / validation`) |
| error (direct-add duplicate / uniform / rate-limit) | `409 CONFLICT` (already a member → plain notice); `404 NOT_FOUND` (`warehouses.direct_add_unavailable` → uniform non-enumerating error suggesting invite link); `429 RATE_LIMITED` (`<= 10/min`, AC-07, §6.1) | `NEW: ErrorAlert` (info/warning/error inside Direct-Add panel) | wireframe below (`SCR-07 error / validation`) |
| error (Owner / last admin protected) | `403 FORBIDDEN` (`warehouses.owner_protected`) or `409 CONFLICT` (`warehouses.last_admin_protected`, AC-09) | `NEW: ErrorAlert` (warning — invariant block notice) | wireframe below (`SCR-07 error / validation`) |
| success | Invite link created (displays copyable single-use link box + Copy button), member direct-added, roles updated, invite revoked, or invited member removed via `ConfirmDialog` | `NEW: TextField` (read-only copyable link), `NEW: Button` (Copy), `NEW: Toast`, `NEW: DataTable` (refreshed) | wireframe below (`SCR-07 default` with copyable link) |

```text
+----------------------------------------------------------------------+
| SCR-07 default (inside WorkspaceShell; <768px collapses tables->cards)|
| Staff & Invitations                      [3 / 5 Seats] (StatusBadge) |
| (opt) ! [ErrorAlert: 5-Seat Free limit reached (if 5/5)]             |
|----------------------------------------------------------------------|
| +--- Create Invite Link ---+ +--- Direct-Add Existing Account -----+ |
| | Roles [RoleCheckboxGroup]| | Email or username [_______________] | |
| | [x] Picker  [ ] Receiver | | Roles [RoleCheckboxGroup]           | |
| | [Generate 7-day link]    | | [Add Member (primary)]              | |
| | (opt) [https://.../inv]  | | (opt) ! [ErrorAlert: duplicate /    | |
| |       [Copy Link]        | |          uniform error / 429]       | |
| +--------------------------+ +-------------------------------------+ |
|                                                                      |
| Active Members (DataTable -> stacked cards on mobile)                |
| Name / Username   | Roles                   | Actions                |
| Owner Name (@own) | [Owner] [SysAdmin]      | (Protected)            |
| Staff A (@stf_a)  | [Picker] [Checker]      | [Edit Roles] [Remove]  |
|                                                                      |
| Invitations History (DataTable or EmptyState if 0)                   |
| Roles      | Status      | Expires          | Action                 |
| [Picker]   | [Pending]   | 2026-12-15 12:00 | [Revoke]               |
| [Receiver] | [Expired]   | 2026-12-01 12:00 | —                      |
+----------------------------------------------------------------------+

+----------------------------------------------------------------------+
| SCR-07 error / validation (non-admin 403)                            |
| ! [ErrorAlert: System Administrator active role required]            |
|   [Back to Overview]                                                 |
+----------------------------------------------------------------------+
```

### SCR-08 — Warehouse Settings & Danger Zone Screen

- **Route:** `/[locale]/w/[warehouseId]/settings`
- **Sources:** `spec.md` AC-13, AC-14; `sad.md` §6 Flow 6 & Flow 7; `openapi.yaml` `updateWarehouseMetadata`, `deleteWarehouseInDangerZone`, `leaveWarehouse`.

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| default (Warehouse Owner) | Active `System Administrator` who is `Warehouse Owner`: editable Metadata form (name 2–80, address, timezone), `Danger Zone` panel with verbatim case-sensitive `ConfirmDialog`, and owner-cannot-leave notice directing to `Danger Zone` (AC-13, AC-14) | `NEW: WorkspaceShell`, `NEW: TextField`, `NEW: Button`, `NEW: ErrorAlert` (info/warning), `NEW: ConfirmDialog` | wireframe below (`SCR-08 default — Owner`) |
| default (Invited System Administrator) | Active `System Administrator` who is not Owner: editable Metadata form + `Leave Warehouse` section (`ConfirmDialog`); `Danger Zone` hidden (AC-13, AC-14) | `NEW: WorkspaceShell`, `NEW: TextField`, `NEW: Button`, `NEW: ConfirmDialog` | wireframe below (`SCR-08 default — Invited`) |
| default (Invited non-admin) | Invited member with non-admin active role: read-only warehouse metadata summary + `Leave Warehouse` section (`ConfirmDialog`); metadata edit and `Danger Zone` hidden (AC-13, AC-14) | `NEW: WorkspaceShell`, `NEW: Button`, `NEW: ConfirmDialog` | wireframe below (`SCR-08 default — Invited`) |
| loading | Initial settings load or pending Save / Delete / Leave mutation | `NEW: WorkspaceShell`, `NEW: PageSkeleton`, `NEW: Button` (pending/disabled) | wireframe below (`SCR-08 default — Owner` — skeleton / pending) |
| validation | `400 VALIDATION_ERROR` — trimmed name `< 2` or `> 80` chars, or `warehouses.confirmation_name_mismatch` in `Danger Zone` verbatim input (AC-13) | `NEW: TextField` (`aria-invalid` + inline error), `NEW: ConfirmDialog` (Delete CTA disabled until exact match) | wireframe below (`SCR-08 Danger Zone dialog`) |
| error (forbidden / not found) | `403 FORBIDDEN` (`warehouses.owner_required`, `warehouses.owner_cannot_leave`, or non-admin metadata edit) → `ErrorAlert`; `404 NOT_FOUND` (concurrent deletion) → redirect to next warehouse or `SCR-04` with notice | `NEW: WorkspaceShell`, `NEW: ErrorAlert` | wireframe below (`SCR-08 default — Owner` with top `ErrorAlert`) |
| empty | N/A: settings screen always binds to the active `Custom Warehouse` record | — | — |
| success | Metadata updated → `Toast` + updated shell warehouse label; `Danger Zone` delete or `Leave Warehouse` → immediate redirect to next `SCR-05` or `SCR-04` with confirmation notice (AC-13, AC-14) | `NEW: WorkspaceShell`, `NEW: Toast` | wireframe below (`SCR-08 default — Owner` with toast) |

```text
+----------------------------------------------------------------------+
| SCR-08 default — Owner (inside WorkspaceShell)                       |
| Warehouse Settings — Kyiv Central Hub                                |
|----------------------------------------------------------------------|
| Metadata (System Administrator)                                      |
| Warehouse name * [Kyiv Central Hub_______________________]           |
| Address          [10 Industrial Way______________________]           |
| Timezone         [Europe/Kyiv___________________________v]           |
| [Save Changes (primary)]                                             |
|                                                                      |
| Membership                                                           |
| Info: As Warehouse Owner you cannot leave this warehouse. Use        |
| Danger Zone deletion below if you want to remove it permanently.     |
|                                                                      |
| +--- Danger Zone (Owner only) -------------------------------------+ |
| | Permanently delete this warehouse, all memberships, and active   | |
| | invitations. This action cannot be undone.                       | |
| | [Delete Warehouse Permanently (destructive)] -> ConfirmDialog    | |
| +------------------------------------------------------------------+ |
+----------------------------------------------------------------------+

+----------------------------------------------------------------------+
| SCR-08 default — Invited (non-owner; Danger Zone hidden)             |
| Warehouse Settings — Kyiv Central Hub                                |
| [Editable Metadata if System Admin, else Read-Only Summary]          |
|----------------------------------------------------------------------|
| Leave Warehouse                                                      |
| Leaving immediately releases your Seat in this warehouse.            |
| [Leave Warehouse (destructive)] -> ConfirmDialog                     |
+----------------------------------------------------------------------+

+--------------------------------------------------+
| SCR-08 Danger Zone ConfirmDialog                 |
| Permanently delete "Kyiv Central Hub"?           |
| This action is irreversible: the warehouse, all  |
| memberships, and Pending Invitations will be     |
| deleted forever.                                 |
|                                                  |
| Type "Kyiv Central Hub" verbatim (case-sensitive)|
| [____________________________________________]   |
| (opt) * Confirmation name must match exactly     |
|                                                  |
| [Cancel (secondary)] [Delete Forever (disabled)] |
+--------------------------------------------------+
```

### SCR-09 — Account Settings Screen

- **Route:** `/[locale]/account`
- **Sources:** `spec.md` AC-03, AC-12; `sad.md` §6 Flow 5; `openapi.yaml` `getCurrentAccount`, `updateCurrentAccount`, `linkGoogleAccount`, `signOutCurrentSession`.

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| default | Authenticated `Account Holder` opens Account Settings from bottom-left shell control (or `SCR-04`); displays Profile, Security & Sign-in Methods, Free-Tier Quota Summary (`0/1` or `1/1` owned warehouse + Pricing link), and Session Logout (AC-03, AC-12) | `NEW: WorkspaceShell` (or `NEW: AuthCard` when 0 warehouses), `NEW: TextField`, `NEW: StatusBadge`, `NEW: Button` | wireframe below (`SCR-09 default`) |
| loading | Initial profile/quota fetch or pending save/link/logout action | `NEW: WorkspaceShell`, `NEW: PageSkeleton`, `NEW: Button` (pending/disabled) | wireframe below (`SCR-09 default` — skeleton / pending) |
| validation | `400 VALIDATION_ERROR` — invalid username regex (3–30), empty display name, password `< 8` chars, or wrong current password (Flow 5) | `NEW: TextField` (`aria-invalid` + inline errors) | wireframe below (`SCR-09 default` with inline errors) |
| error (conflict / unauthorized) | `409 CONFLICT` (`auth.username_taken` or `auth.external_account_already_linked`, Flow 5) → `ErrorAlert`; `401 UNAUTHORIZED` → redirect to `SCR-01` | `NEW: ErrorAlert` (error) | wireframe below (`SCR-09 default` with section `ErrorAlert`) |
| empty | N/A: authenticated account always has a profile, sign-in method, and quota summary | — | — |
| success | Profile saved, password changed/set, or Google linked → `Toast` + refreshed `StatusBadge`; Logout → immediate redirect to `SCR-01` preserving locale (AC-12) | `NEW: Toast`, `NEW: StatusBadge` | wireframe below (`SCR-09 default` with toast) |

```text
+----------------------------------------------------------------------+
| SCR-09 default (inside WorkspaceShell, or AuthCard when 0 warehouses)|
| Account Settings                                                     |
|----------------------------------------------------------------------|
| 1. Profile                                                           |
|    Email (read-only)   admin@example.test  [Credential] (StatusBadge)|
|    Display name *      [Test Owner___________________________]       |
|    Username * (3-30)   [warehouse_owner______________________]       |
|    [Save Profile (primary)]                                          |
|----------------------------------------------------------------------|
| 2. Security & Sign-in Methods                                        |
|    Password: [Current password (if set)] [New password (8+)]         |
|              [Update / Set Password (secondary)]                     |
|    Google:   Not linked -> [Link Google Sign-In (secondary)]         |
|              (or [Google Linked] StatusBadge if already linked)      |
|----------------------------------------------------------------------|
| 3. Plan & Free-Tier Quota                                            |
|    Owned Custom Warehouses: 1 / 1 (tabular-nums)                     |
|    [View Pricing & Plans -> /[locale]/pricing (Step 10)]             |
|----------------------------------------------------------------------|
| 4. Session                                                           |
|    [Log out of current session (destructive/secondary)] -> SCR-01    |
+----------------------------------------------------------------------+
```

### SCR-10 — Create Custom Warehouse Dialog / Screen

- **Route / Surface:** Modal `ConfirmDialog` launched from `SCR-05` shell warehouse switcher (responsive full-height sheet on mobile `< 768px`)
- **Sources:** `spec.md` AC-05, AC-06; `sad.md` §6 Flow 2; `openapi.yaml` `createCustomWarehouse`.

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| default | Invited-only `Account Holder` (owns `0` `Custom Warehouse`s) opens Create from shell warehouse switcher (AC-05, AC-06) | `NEW: ConfirmDialog`, `NEW: TextField`, `NEW: Button` | wireframe below (`SCR-10 default`) |
| loading | Submitting warehouse creation | `NEW: ConfirmDialog`, `NEW: Button` (pending/disabled) | wireframe below (`SCR-10 default` — pending) |
| validation | `400 VALIDATION_ERROR` — trimmed name `< 2` or `> 80` chars (AC-05) | `NEW: ConfirmDialog`, `NEW: TextField` (`aria-invalid` + inline error) | wireframe below (`SCR-10 default` with inline error) |
| error (Free-tier 1-warehouse cap) | Pre-checked `owned_custom_warehouses >= 1` or `409 QUOTA_EXCEEDED` (`warehouses.owned_warehouse_quota_reached`, AC-06, Flow 2) | `NEW: ConfirmDialog`, `NEW: ErrorAlert` (warning — 1 owned warehouse Free limit; invited Seats do not count), `NEW: Button` (Close / View Pricing) | wireframe below (`SCR-10 cap reached`) |
| empty | N/A: creation modal has no data collection to be empty | — | — |
| success | N/A: successful creation closes modal and redirects immediately to `SCR-05` for the newly created warehouse (AC-05) | — | — |

```text
+--------------------------------------------------+
| SCR-10 default (ConfirmDialog / mobile sheet)    |
| Create Custom Warehouse                      [X] |
|--------------------------------------------------|
| Warehouse name * (2-80 chars)                    |
| [____________________________________________]   |
| Address (optional)                               |
| [____________________________________________]   |
| Timezone                                         |
| [Europe/Kyiv________________________________v]   |
|                                                  |
| [Cancel (secondary)] [Create Warehouse (primary)]|
+--------------------------------------------------+

+--------------------------------------------------+
| SCR-10 cap reached (409 QUOTA_EXCEEDED / pre)    |
| Create Custom Warehouse                      [X] |
|--------------------------------------------------|
| ! [ErrorAlert: Free tier allows at most 1 owned  |
|    Custom Warehouse. Invited Seats in other      |
|    warehouses do not count against this limit.]  |
|                                                  |
| [Close (secondary)]   [View Plans -> SCR-09]     |
+--------------------------------------------------+
```

## Approved bilingual microcopy (uk / en)

> Owner-approved in `/sdd:screens auth-warehouses-shell` (resolves `spec.md` §8 OQ #2 per `docs/design-system.md`). `implement` populates `messages/uk.json` and `messages/en.json` directly from this table.

### 9 Canonical Operational Roles

| Code | Ukrainian (`uk`, default) | English (`en`) |
|---|---|---|
| `system_administrator` | Системний адміністратор | System Administrator |
| `warehouse_manager` | Керівник складу | Warehouse Manager |
| `wms_operator` | Оператор WMS | WMS Operator |
| `receiver` | Приймальник | Receiver |
| `picker` | Комплектувальник | Picker |
| `checker` | Контролер | Checker |
| `packer` | Пакувальник | Packer |
| `loader` | Вантажник-відвантажувач | Loader |
| `inventory_auditor` | Інвентаризатор | Inventory Auditor |

### Critical Auth, Direct-Add, Quota & Danger Zone Messages

| Key / Error Reason | Ukrainian (`uk`, default) | English (`en`) |
|---|---|---|
| `auth.invalid_credentials` | Невірний email, ім'я користувача або пароль. | Invalid email, username, or password. |
| `auth.rate_limited` | Забагато спроб. Зачекайте кілька хвилин і спробуйте знову. | Too many attempts. Please wait a few minutes and try again. |
| `auth.unverified_email_collision` | Цей email уже зареєстровано з паролем без підтвердження. Увійдіть паролем та прив'яжіть Google у Налаштуваннях акаунту. | An unverified password account already uses this email. Sign in with password and link Google in Account Settings. |
| `auth.google_email_collision` | Цей email уже зареєстровано через Google. Увійдіть за допомогою Google. | This email is already registered with Google sign-in. Continue with Google instead. |
| `warehouses.direct_add_unavailable` | Не вдалося додати акаунт напряму. Перевірте введені дані або надішліть посилання-запрошення. | Unable to add this account directly. Check the identifier or send a Pending Invitation link. |
| `warehouses.seat_quota_reached` | Безкоштовний тариф дозволяє максимум 5 місць (учасники та активні запрошення). | Free tier allows at most 5 Seats (active members plus unexpired invitations). |
| `warehouses.owned_warehouse_quota_reached` | Безкоштовний тариф дозволяє максимум 1 власний склад. Запрошення до чужих складів не обмежують цей ліміт. | Free tier allows at most 1 owned Custom Warehouse. Invited Seats in other warehouses do not count against this limit. |
| `warehouses.danger_zone_warning` | Ця дія незворотна: склад, усі учасники та активні запрошення будуть видалені назавжди. Введіть точну назву складу з урахуванням регістру для підтвердження. | This action is irreversible: the warehouse, all memberships, and Pending Invitations will be deleted forever. Type the exact warehouse name (case-sensitive) to confirm. |
| `warehouses.confirmation_name_mismatch` | Введена назва не збігається з назвою складу (перевірте регістр). | Confirmation name must match the current warehouse name exactly (case-sensitive). |
| `warehouses.owner_cannot_leave` | Власник складу не може покинути власний склад. Щоб видалити склад, скористайтеся розділом «Небезпечна зона». | Warehouse Owner cannot leave an owned warehouse. Use Danger Zone deletion instead. |

## New components

| Component | Why no existing primitive fits | Registered in design-system |
|---|---|---|
| `AuthCard` | Greenfield `src/shared/ui/` has no centered responsive card container for auth, invite redemption, and onboarding flows. | pending |
| `Button` | Greenfield `src/shared/ui/` has no accessible touch-safe (`>= 44px`) button with built-in pending/disabled double-submit guard. | pending |
| `TextField` | Greenfield `src/shared/ui/` has no labeled input primitive wiring `aria-invalid`, `aria-describedby` Zod errors, and password visibility toggle. | pending |
| `ErrorAlert` | Greenfield `src/shared/ui/` has no persistent semantic banner mapping typed `AppErrorCode` + `details.reason` to localized `uk`/`en` messages and recovery CTAs. | pending |
| `StatusBadge` | Replaces the single-variant `StatusPill` precedent in `src/app/[locale]/page.tsx` with semantic surface/ink + leading icon/dot pills for roles, quotas, and invitation states. | pending |
| `PageSkeleton` | Greenfield `src/shared/ui/` has no layout-matched Suspense skeleton primitive to hold `CLS <= 0.1` across shell, form, and table loads. | pending |
| `EmptyState` | Greenfield `src/shared/ui/` has no structured empty-state header + one-line explanation + single primary CTA block. | pending |
| `WorkspaceShell` | Greenfield `src/shared/ui/` has no persistent responsive shell providing desktop click-accordion sidebar, icon-rail popovers, drag-resize, mobile full drawer, warehouse switcher, and `Role Switcher`. | pending |
| `ActiveCartBanner` | Greenfield `src/shared/ui/` has no persistent non-overlapping cross-role active-work warning slot with interactive Switch back & Resume CTA. | pending |
| `DataTable` | Greenfield `src/shared/ui/` has no responsive desktop table (`tabular-nums`, sticky header, visible actions) that collapses to stacked mobile cards with 100% parity. | pending |
| `RoleCheckboxGroup` | Greenfield `src/shared/ui/` has no accessible multi-select checkbox group for the 9 canonical WMS operational roles with `>= 1` selection validation. | pending |
| `ConfirmDialog` | Greenfield `src/shared/ui/` has no accessible Radix Dialog primitive for destructive confirmations (`Danger Zone`, `Leave Warehouse`, explicit member removal) and modal creation (`SCR-10`). | pending |
| `Toast` | Greenfield `src/shared/ui/` has no transient non-blocking status notification for async action feedback (saved changes, copied links, clamped role, deleted/left warehouse). | pending |
