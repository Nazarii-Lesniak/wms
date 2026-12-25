---
status: approved
feature_size: "M"
tool: "code"
updated_at: "2026-12-25"
---

# Screens — sandbox-dashboards

> The canonical **screen manifest** — every screen in every state — produced by `screens` (between
> `api` and `tasks`) and read by `tasks` (each `ui` task cites SCR ids + states), `implement`
> (builds the screen to the declared states) and `review` (the built screen must match this).
> Downstream stages reference **only this manifest** — never the raw Figma / `.pen` file.

## Source

- **Tool:** code (from `docs/design-system.md`)
- **File:** «inline wireframes below»

## Screens

<!-- Screens SCR-01 through SCR-07 are appended progressively upon confirmation. -->

### SCR-01 — Onboarding Warehouse Entry

**Routes / entry:** `/[locale]/onboarding` (post-auth redirect with zero warehouses, or redirect from `SCR-06` when zero warehouses remain after deleting the last warehouse).
**Operations:** `getCurrentSandboxStatus` (`GET /api/sandbox`), `provisionSandboxWarehouse` (`POST /api/sandbox`), existing `createCustomWarehouseAction`.
**Age-nudge threshold note:** `spec.md` §8 #3 resolved during `sdd:screens` — fixed default `14` calendar days (`ageDays > 14`).

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| default | Authenticated `Account Holder` owns zero warehouses and `GET /api/sandbox` returns `exists: false` (never auto-created on signup; `AC-01`, `US-01`) | `AuthCard`, `Button` (Launch Sandbox primary CTA + Create Custom Warehouse submit), `TextField`, `StatusBadge` | wireframe below |
| default-existing-sandbox | `GET /api/sandbox` returns `exists: true` (e.g. concurrent tab already launched Sandbox; `AC-02`) | `AuthCard`, `Button` (Open Sandbox), `ErrorAlert` (info), `TextField` | wireframe below |
| loading | Initial `GET /api/sandbox` status check, or `POST /api/sandbox` / `createCustomWarehouseAction` pending (guards double-submit) | `AuthCard`, `PageSkeleton`, `Button` (pending/disabled) | wireframe below |
| empty | N/A — onboarding always renders the Launch Sandbox block and the `Custom Warehouse` creation form (`name`, optional `address`, `timezone`) | — | — |
| validation | Invalid `Custom Warehouse` fields (`name` length/format, `address`, `timezone`) on submit or blur (`aria-invalid` + `aria-describedby`) | `AuthCard`, `TextField`, `ErrorAlert` (summary), `Button` | wireframe below |
| error | `401` `UNAUTHORIZED` (redirects to sign-in), `500 sandbox.provision_failed` (atomic rollback; zero partial warehouse left; retry CTA), or existing `Custom Warehouse` quota/create failure (`AC-01`) | `AuthCard`, `ErrorAlert` (`role="alert"`), `Button` (Retry) | wireframe below |
| success | `201` newly seeded or `200` existing `Sandbox Warehouse` returned → redirects to `SCR-04` (`/[locale]/w/{warehouseId}`) under `warehouse_manager` with all 9 roles enabled (`AC-01`, `AC-02`) | `Toast` (via destination `SCR-04`) | wireframe below |

```text
Desktop (>= 768px) & Mobile (375px stacked, touch targets >= 44px):
+-------------------------------------------------------------------+
| AuthCard [uk/en] [Account Settings]                               |
| Title: Welcome — Set up your warehouse                            |
+-------------------------------------------------------------------+
| [Notice / ErrorAlert: deleted notice OR 500 provision rollback]   |
+-------------------------------------------------------------------+
| +---------------------------------------------------------------+ |
| | StatusBadge: [Solo Demo · Free Quota Safe]                    | |
| | Try a pre-seeded Sandbox Warehouse (~95-day balanced data,    | |
| | 5 Zones, ~35 Bins, ~24 SKUs, all 9 roles unlocked)            | |
| | [ Launch Sandbox Warehouse ]  (or [ Open Sandbox ] if exists) | |
| +---------------------------------------------------------------+ |
| -------------------- or create your own ------------------------- |
| TextField: Warehouse name *                                       |
| TextField: Address (optional)                                     |
| TextField: Timezone (default: Europe/Kyiv)                        |
| [ Create Custom Warehouse ]                                       |
+-------------------------------------------------------------------+
| Footer: [ Sign out ]                                              |
+-------------------------------------------------------------------+
```

---

### SCR-02 — Warehouse & Role Switcher

**Routes / entry:** Persistent header/sidebar control inside `WorkspaceShell` across `/[locale]/w/[warehouseId]/*` (`SCR-04`, `SCR-05`, `SCR-07`, and existing module pages). Note: `<PollingQueryProvider>` is lifted above `<WorkspaceShellClient>` in `src/app/[locale]/w/[warehouseId]/layout.tsx` per `ADR-0002` so `queryClient.clear()` executes immediately on switch.
**Operations:** `getCurrentSandboxStatus` (`GET /api/sandbox`), `provisionSandboxWarehouse` (`POST /api/sandbox`), existing `switchActiveRoleAction`.

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| default | Inside any warehouse; warehouse dropdown lists accessible warehouses (Sandbox marked with `StatusBadge`) plus `Launch Sandbox` (if `exists: false`) or `Open Sandbox` (if `exists: true`), and top-bar role `<select>` lists `switchableRoles` (all 9 roles on `Sandbox Warehouse`; `AC-01`, `AC-02`) | `WorkspaceShell`, `StatusBadge`, `Button` (dropdown/menu triggers >= 44px), `ActiveCartBanner` | wireframe below |
| loading | `POST /api/sandbox` provisioning or `switchActiveRoleAction` pending (prevents concurrent double-trigger; `AC-02`) | `WorkspaceShell`, `Button` / `<select>` (disabled/pending), `PageSkeleton` (after cache clear) | wireframe below |
| empty | N/A — switcher always renders at least the current active warehouse and current `activeRole` | — | — |
| validation | N/A — selection-only dropdown controls with no free-text input | — | — |
| error | `401` `UNAUTHORIZED`, `500 sandbox.provision_failed` (atomic rollback, stays in current warehouse with retry), or role-switch failure (`AC-01`, `AC-20`) | `WorkspaceShell`, `ErrorAlert`, `Toast` | wireframe below |
| success | Warehouse switch or Sandbox open/create routes to `SCR-04`; role switch immediately calls `queryClient.clear()` (zero manager-metric flash when switching to `inventory_auditor`, keeping prior 24h `audit_balance_view_logs` timestamp intact) and refreshes current route (`SCR-04` or `SCR-07` → immediate `403` role-restriction view; `AC-20`) | `WorkspaceShell`, `Toast`, `PageSkeleton` | wireframe below |

```text
Desktop (>= 1024px sidebarHeader + topBar):
+---------------------------+---------------------------------------+
| [v Current Warehouse   ]  | [Role: Warehouse Manager v] [Owner]   |
|  +-- DropdownMenu: -----+ |                 [Theme] [UK/EN]       |
|  | * Main Warehouse     | +---------------------------------------+
|  |   Sandbox [Sandbox]  | | ActiveCartBanner (if active task/cart)|
|  | -------------------- | | ErrorAlert (if provision/switch fail) |
|  | + Launch Sandbox     | |                                       |
|  |   (or Open Sandbox)  | | <Route Content: SCR-04 / 05 / 07>     |
|  | + Create Warehouse   | |                                       |
|  +----------------------+ |                                       |
+---------------------------+---------------------------------------+

Mobile (< 768px):
+---------------------------------------+
| [=] [Role: Manager v] [Theme] [UK/EN] |
+---------------------------------------+
  Drawer opens warehouse switcher + Launch/Open Sandbox (>= 44px rows).
  Switching role triggers queryClient.clear() immediately before render.
```

---

### SCR-03 — Sandbox Reset Confirmation Dialog

**Modality:** Non-blocking modal dialog (`>= 768px`) / bottom-sheet drawer (`< 768px`) via `ConfirmDialog` (`requiredText` **omitted** — no verbatim warehouse-name input required per `AC-04`). Opened from `SCR-04` owner age-nudge shortcut (in Manager/Admin view) or `SCR-05` Reset trigger.
**Operations:** `getSandboxResetPreflight` (`GET /api/w/{warehouseId}/sandbox/reset-preflight`), `resetSandboxWarehouse` (`POST /api/w/{warehouseId}/sandbox/reset`).

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| default | Authorized `Warehouse Owner` of a `Sandbox Warehouse` opens `SCR-03` with zero active task/cart and `cooldown.canResetNow === true` (`requiresVerbatimName: false`; `AC-04`) | `ConfirmDialog` (no `requiredText`), `StatusBadge` (age in days and daily remaining count), `Button` (Cancel, Confirm Reset) | wireframe below |
| default-with-active-work | `activeWorkWarning.hasActiveInProgressTask === true` or `hasNonEmptyCart === true` (`AC-04`) | `ConfirmDialog`, `ErrorAlert` (`warning`: names active task type or cart item count), `StatusBadge`, `Button` | wireframe below |
| loading | Opening preflight (`getSandboxResetPreflight`) or submitting `resetSandboxWarehouse` (`pending`/disabled double-submit guard) | `ConfirmDialog`, `PageSkeleton` (preflight body), `Button` (pending) | wireframe below |
| empty | N/A — dialog operates strictly on the currently open `Sandbox Warehouse` | — | — |
| validation | N/A — zero free-text confirmation fields (`requiresVerbatimName: false`; `AC-04`) | — | — |
| error | `401` `UNAUTHORIZED`, `403 sandbox.owner_required` (incl. non-owner `system_administrator`), `403 sandbox.not_sandbox_warehouse` (`Custom Warehouse`), `404` non-member hide-existence, `409 sandbox.reset_in_progress` (active reset / shared lock; budget unconsumed), `429 sandbox.reset_cooldown_active` (`sandbox_reset_short` 60 s or `sandbox_reset_daily` 10 / 24 h with `Retry-After` countdown and disabled Confirm CTA), or `500 sandbox.reset_failed` (atomic rollback, budget unconsumed; `AC-05`, `AC-07`) | `ConfirmDialog`, `ErrorAlert` (`error` or `warning`), `Button` (Confirm disabled on `403`/`404`/`409`/`429`) | wireframe below |
| success | `200` reset committed (identity/name/timezone/owner/`audit_balance_view_logs` preserved; fresh ~95-day zero-drift baseline) → clears `ActiveCartBanner`, runs `queryClient.clear()`, redirects to `SCR-04` (`?notice=sandbox_reset`) under `warehouse_manager` with success `Toast` (`AC-03`, `AC-04`) | `Toast` (on `SCR-04`) | wireframe below |

```text
Desktop centered modal (>= 768px) / Mobile bottom-sheet (< 768px):
+---------------------------------------------------------------+
| Reset Sandbox Warehouse?                                  [X] |
+---------------------------------------------------------------+
| Replaces all operational data in "Sandbox Warehouse" with a   |
| fresh ~95-day balanced baseline (0 discrepancy, 0 uploads).   |
| Name, timezone, owner access, and audit view logs are kept.   |
|                                                               |
| [StatusBadge: Age 15d (nudge >14d)] [StatusBadge: 8/10 left]  |
|                                                               |
| [ErrorAlert warning (if activeWorkWarning):                   |
|  You hold 1 in-progress Putaway task / 2 cart items.          |
|  Resetting clears your active work banner and returns home.]  |
|                                                               |
| [ErrorAlert error/warning (if 403 / 409 / 429 + Retry-After): |
|  Wait 42s before resetting again (1/60s, max 10/24h).]        |
|                                                               |
|                        [ Cancel ]  [ Reset Sandbox ]          |
+---------------------------------------------------------------+
```

---



### SCR-04 — Operational Overview

**Routes / entry:** `/[locale]/w/[warehouseId]` (from `SCR-01`, `SCR-02`, post-reset redirect from `SCR-03`, `WorkspaceShell` Home). Uses `useIdleVisibilityGate` (`9_000 ms` interval / `90_000 ms` idle timeout; `AC-11`) inside lifted `<PollingQueryProvider>`. Writes 10-min deduped `audit_balance_view_logs` upsert strictly on `viewKind: "management"` (`AC-20`).
**Operations:** `getOperationalOverview` (`GET /api/w/{warehouseId}/analytics/overview`, discriminated by `viewKind: "management" | "floor" | "auditor"`).

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| default-management | Active role is `warehouse_manager` or `system_administrator` (`viewKind: "management"`; `AC-08`). Shows task counts by type/status, `ASN` & `Outbound Order` progress (incl. VIP/Hold), stocked `SKU`/`Bin` summary, frozen `Bin`s (`Short-Pick` counts & reasons), shortage alerts, pending `Discrepancy Adjustment` count, role-limited `quickActions` (no supervisor approvals/freezes/campaigns for `system_administrator`; no admin-only staff/settings for `warehouse_manager`), and owner-only `sandboxAgeNotice` when `isSandbox && isOwner && ageDays > 14` (CTA opens `SCR-03`) | `WorkspaceShell`, `ActiveCartBanner`, `StatusBadge`, `ErrorAlert` (owner age-nudge + reset CTA), `NEW: MetricCard`, `DataTable`, `Button`, `Toast` | wireframe below |
| default-floor | Active role is one of the 6 floor/operator roles (`viewKind: "floor"`; `AC-09`): `wms_operator`, `receiver`, `picker`, `checker`, `packer`, `loader`. Server omits all management stock metrics; renders role-specific `roleQueue` cards, `activeWork` matching `ActiveCartBanner`, and direct resume shortcuts | `WorkspaceShell`, `ActiveCartBanner`, `StatusBadge`, `NEW: MetricCard`, `Button`, `Toast` | wireframe below |
| default-auditor | Active role is `inventory_auditor` (`viewKind: "auditor"`; `AC-10`). Server redacts expected stock, `SKU` lists, pending adjustments, `Short-Pick` freezes/reasons, shortage alerts, and `sandboxAgeNotice`; shows generic `openBlindRecountCount` and optional active recount `Bin` barcode shortcut only (zero balance-view log written) | `WorkspaceShell`, `ActiveCartBanner`, `StatusBadge`, `NEW: MetricCard`, `Button`, `Toast` | wireframe below |
| loading | Initial SSR/hydration or first fetch immediately after `SCR-02` role switch `queryClient.clear()` (holds layout geometry for `CLS <= 0.1`; `AC-20`) | `WorkspaceShell`, `PageSkeleton` | wireframe below |
| empty | Zero open tasks/documents in the active role's queues (e.g. `openBlindRecountCount === 0` or empty picker queue) | `WorkspaceShell`, `EmptyState`, `Button` | wireframe below |
| validation | N/A — read-only Operational Overview with no user-editable filters or form inputs | — | — |
| error | `401` `UNAUTHORIZED`, `404` non-member hide-existence, or transient fetch failure with manual retry CTA | `WorkspaceShell`, `ErrorAlert`, `Button` (Retry) | wireframe below |
| polling-paused | Browser tab hidden or user idle `> 90 s` (`AC-11`: `0` background requests fired; resumes cleanly at `9 s` on tab visibility or interaction) | `WorkspaceShell`, `StatusBadge` (passive Live / Paused indicator) | wireframe below |

```text
Desktop (>= 1024px) — viewKind: "management" (Warehouse Manager / Admin):
+-------------------------------------------------------------------------+
| Warehouse Name [Role Badge] [Sandbox]         [Poll: Live 9s / Paused]  |
| [ErrorAlert info (ONLY if isSandbox && isOwner && ageDays > 14):        |
|  Sandbox data is 15 days old. Reset for fresh dates. [ Reset Sandbox ] ]|
+-------------------------------------------------------------------------+
| [MetricCard: Open Tasks 4] [MetricCard: In Progress 1]                  |
| [MetricCard: Stocked SKUs 22] [MetricCard: Occupied Bins 18/25]         |
| [MetricCard: Frozen Bins 2 (1 Short-Pick)] [MetricCard: Pending Adj. 1] |
+-------------------------------------------------------------------------+
| Document Progress (2-col grid / stacked mobile):                        |
| [ASNs: Exp 1 | Recv 1 | Disc 1]  [Orders: New 1 | Alloc 1 VIP | Chk 1]  |
| Shortage Alerts: [Open Shortage 0] [Open Damaged 0] [Short-Ship 30d 0]  |
| Frozen Bins Breakdown: [Manual 0 | Short-Pick 1 (reason) | Count 1]     |
+-------------------------------------------------------------------------+
| Role-Limited Quick Actions (Manager != Admin):                          |
| [ Analytical Dashboard ] [ Quarantine ] [ Adjustments ] (or [ Staff ])  |
+-------------------------------------------------------------------------+

Desktop & Mobile (375px stacked) — viewKind: "floor" (6 roles):
+-------------------------------------------------------------------------+
| Warehouse Name [Picker / Receiver / ...]      [Poll: Live 9s / Paused]  |
| ActiveCartBanner (if active task/cart)                                  |
+-------------------------------------------------------------------------+
| [MetricCard: Putaway 3] [MetricCard: Pick 1] [MetricCard: Putback 0]    |
| (wms_operator / receiver / checker / packer / loader show roleQueue)    |
| [Primary CTA >= 44px: Resume Active Task ]  [ Open Queue ]              |
| (Zero management stock totals, freeze reasons, or age-nudge banner.)    |
+-------------------------------------------------------------------------+

Desktop & Mobile (375px stacked) — viewKind: "auditor" (Inventory Auditor):
+-------------------------------------------------------------------------+
| Warehouse Name [Inventory Auditor]            [Poll: Live 9s / Paused]  |
+-------------------------------------------------------------------------+
| [MetricCard: Open Blind Recounts 1]                                     |
| [Active Recount Card (if claimed): Bin STG-A-1-1-B | Resume Recount]    |
| (STRICTLY REDACTED: no balances, SKUs, adjustments, freezes, shortages, |
|  or Sandbox age-nudge; zero audit_balance_view_logs written.)           |
+-------------------------------------------------------------------------+
```

---

### SCR-05 — Sandbox Settings & Solo Membership

**Routes / entry:** Existing `/[locale]/w/[warehouseId]/settings` (`WarehouseSettingsClient` — metadata, owner-only `Sandbox Reset` trigger → `SCR-03`, `Danger Zone` → `SCR-06`, `Leave Warehouse` for non-owners on `Custom Warehouse`) and `/[locale]/w/[warehouseId]/staff` (`StaffManagementClient` — solo indicator replacing `Seat` quota counter, blocked new `Pending Invitations` and direct member additions, legacy pre-Step-9 member list without silent eviction).
**Operations:** Existing SSR `warehouses` settings/staff loaders, `createSandboxBlockedInvitationDelta` (`POST /api/w/{warehouseId}/invitations`), `directAddSandboxBlockedMemberDelta` (`POST /api/w/{warehouseId}/members/direct-add`), existing `updateWarehouseMetadataAction`, `leaveWarehouseAction`.

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| default | `Warehouse Owner` views a solo `Sandbox Warehouse`: `staff` displays solo `StatusBadge` instead of `seatsUsed / seatsLimit` with invite/direct-add controls disabled + explanatory `ErrorAlert`; `settings` shows metadata form, `Sandbox Reset` section (opens `SCR-03`), and `Danger Zone` section (opens `SCR-06`; `AC-04`, `AC-06`) | `WorkspaceShell`, `StatusBadge`, `ErrorAlert`, `TextField`, `RoleCheckboxGroup`, `DataTable`, `Button`, `EmptyState`, `ConfirmDialog`, `Toast` | wireframe below |
| default-legacy-members | Pre-Step-9 `Sandbox Warehouse` holds extra non-owner members (`AC-06`, `ADR-0003` — no silent eviction on view; existing members remain listed with explanatory notice while new invites/direct-adds stay blocked) | `WorkspaceShell`, `StatusBadge`, `ErrorAlert` (`info`), `DataTable`, `Button` | wireframe below |
| default-non-owner | Non-owner member (including non-owner `system_administrator`) views `SCR-05`: `Sandbox Reset` is hidden or disabled with explanation (`AC-05`), `Danger Zone` is hidden, and `Leave Warehouse` appears only on `Custom Warehouse` | `WorkspaceShell`, `ErrorAlert`, `TextField`, `Button`, `ConfirmDialog` | wireframe below |
| loading | Initial SSR/hydration or pending metadata save / blocked invite / leave action | `WorkspaceShell`, `PageSkeleton`, `Button` (pending/disabled) | wireframe below |
| empty | Zero `Pending Invitations` in the invitations table on `staff` | `WorkspaceShell`, `EmptyState` | wireframe below |
| validation | Invalid metadata fields (`name`, `address`, `timezone`) on save (`aria-invalid` + `aria-describedby`) | `WorkspaceShell`, `TextField`, `ErrorAlert`, `Button` | wireframe below |
| error | `401` `UNAUTHORIZED`, `403 sandbox.invite_blocked` (invite or direct-add attempted on Sandbox), `403 sandbox.owner_required`, `403 sandbox.not_sandbox_warehouse`, `404` non-member hide-existence, `409 sandbox.reset_in_progress` (`AC-05`, `AC-06`, `AC-07`) | `WorkspaceShell`, `ErrorAlert`, `Button` | wireframe below |
| success | Metadata updated (`Toast`) or `SCR-03` / `SCR-06` handoff completed | `Toast` | wireframe below |

```text
/settings (WarehouseSettingsClient — Desktop max-w-2xl / Mobile 375px stacked):
+-------------------------------------------------------------------------+
| Warehouse Settings                      [StatusBadge: Solo Sandbox]     |
+-------------------------------------------------------------------------+
| Section 1: Metadata (name, address optional, timezone)  [ Save ]        |
| Section 2 (Sandbox + isOwner ONLY):                                     |
|   Sandbox Reset — Replace data with fresh ~95-day balanced baseline.    |
|   Age: 15d  |  Cooldown: 1/60s, max 10/24h  |  [ Reset Sandbox ]->SCR03 |
| Section 3 (isOwner ONLY — Danger Zone):                                 |
|   Permanent deletion (verbatim name required). [ Delete ] -> SCR-06     |
+-------------------------------------------------------------------------+

/staff (StaffManagementClient — Desktop 2-col forms / Mobile 375px):
+-------------------------------------------------------------------------+
| Staff & Invitations                     [StatusBadge: Solo Sandbox]     |
|                                         (replaces "1 / 5 Seats" quota)  |
| [ErrorAlert info: Solo Sandbox accepts no new invitations/members.]     |
+-------------------------------------------------------------------------+
| [Create Invitation — disabled]   | [Direct Add Member — disabled]       |
| (Server enforces 403 sandbox.invite_blocked even on direct action call) |
+-------------------------------------------------------------------------+
| DataTable: Members (owner badge; legacy pre-Step-9 extras listed as-is) |
| DataTable: Invitations (EmptyState when zero invitations exist)         |
+-------------------------------------------------------------------------+
```

---

### SCR-06 — Danger Zone Deletion Dialog

**Modality:** Centered modal (`>= 768px`) / bottom-sheet-safe modal (`< 768px`) reusing existing `ConfirmDialog` with `requiredText={warehouse.name}` (case-sensitive verbatim match, no trim). Triggered from `SCR-05` `Danger Zone`. Never consumes `Sandbox Reset` cooldown budgets (`AC-07`).
**Operations:** `deleteWarehouseInDangerZoneDelta` (`DELETE /api/w/{warehouseId}` via existing `deleteWarehouseInDangerZoneAction`).

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| default | `Warehouse Owner` opens `SCR-06` from `SCR-05`; warning visible, confirmation text input empty, Delete `Button` disabled (`AC-06`) | `ConfirmDialog` (`requiredText={warehouse.name}`), `TextField`, `Button` (Delete disabled, Cancel) | wireframe below |
| loading | `deleteWarehouseInDangerZoneAction` pending (prevents double-submit) | `ConfirmDialog`, `Button` (pending/disabled) | wireframe below |
| empty | N/A — dialog targets the single currently open warehouse | — | — |
| validation | Entered `confirmationName` does not match `warehouse.name` verbatim (client keeps Delete disabled) or server returns `400 warehouses.danger_zone_name_mismatch` (zero data deleted; `AC-06`) | `ConfirmDialog`, `TextField` (`aria-invalid`), `ErrorAlert`, `Button` | wireframe below |
| error | `401` `UNAUTHORIZED`, `403 warehouses.owner_required` (non-owner), `404` non-member hide-existence, or `409 sandbox.reset_in_progress` (active `Sandbox Reset` holds exclusive advisory lock; `AC-06`, `AC-07`) | `ConfirmDialog`, `ErrorAlert`, `Button` | wireframe below |
| success | `200` warehouse, memberships, and invitations deleted atomically (reset cooldown untouched) → redirects to `SCR-01` (`/onboarding?notice=warehouse_deleted`) if `nextWarehouseId === null`, else to another warehouse's `SCR-04` (`AC-06`) | `Toast` (via destination route) | wireframe below |

```text
+---------------------------------------------------------------+
| Danger Zone — Delete Warehouse                            [X] |
+---------------------------------------------------------------+
| Permanently deletes "Sandbox Warehouse" and all operational   |
| records. Does not consume Sandbox Reset cooldown limits.      |
|                                                               |
| [ErrorAlert error (on 400 mismatch / 403 / 409 reset active)] |
|                                                               |
| TextField: Type "Sandbox Warehouse" to confirm                |
| [                                                           ] |
|                                                               |
|                [ Cancel ]  [ Delete Permanently (disabled) ]  |
+---------------------------------------------------------------+
```

---

### SCR-07 — Analytical Dashboard

**Routes / entry:** `/[locale]/w/[warehouseId]/analytics` (from `WorkspaceShell` Analytics nav item, `SCR-04` management quick action, or direct navigation). Remove `"analytics"` from `UPCOMING_MODULE_SEGMENTS` and flip `availableInStep2` during `sdd:implement`. **Management-only** (`warehouse_manager` or `system_administrator`). **Zero automatic 9-second background polling** (`polling.enabled: false`; `AC-16`). Writes 10-min deduped `audit_balance_view_logs` upsert (`AC-20`).
**Operations:** `getAnalyticalDashboard` (`GET /api/w/{warehouseId}/analytics/dashboard?periodDays=7|30|90&deadStockDays=30|60|90&baseUom=...&refresh=true|false`).

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| default | Authorized management role loads snapshot (`30d` period, `30d` `Dead Stock`, top active `SKU` `Base UoM` with alpha tie-break; `AC-12`, `AC-13`, `AC-15`, `AC-16`, `AC-17`). Shows: `Fill Rate` per `Storage` `Zone` (any `Quality Status > 0`, empty zones `—`, plus `Soft Freeze` count), single-`Base UoM` `ABC Classification` (`A` ≤ 80% / `B` ≤ 95% / `C`, separate zero-volume active `SKU` count), `Dead Stock` split into actionable vs badged `Batch Hold`/expired sections, continuous daily external flow trends (`Return to Supplier` separate, partial current day flagged, `opening_balance`/internal excluded), `Checker` vs distinct `Short-Pick` `Freeze Hold`s (non-double-count caveat), exact-match cycle-count accuracy (`Unmatched` inaccurate, pending separate, cancelled/rejected excluded), `Reason Code` shrinkage & un-netted surplus (`opening_balance` excluded, `quarantine_scrap` separate), and self-approval audit badges linking to existing `/audit/adjustments/{id}` | `WorkspaceShell`, `FilterBar`, `SelectField`, `Button` (Manual Refresh >= 44px), `StatusBadge`, `NEW: MetricCard`, `NEW: ZoneFillBarChart`, `NEW: AbcParetoChart`, `NEW: DailyFlowChart`, `DataTable`, `ErrorAlert` (non-double-count caveat), `Toast` | wireframe below |
| short-history | `history.isShortForPeriod === true` or `history.isShortForDeadStock === true` (`AC-14`): banner states exact `recordedCalendarDays` in warehouse timezone from earliest `Stock Ledger` entry (or `warehouses.created_at` when empty) | `WorkspaceShell`, `FilterBar`, `ErrorAlert` (`info`), plus dashboard sections | wireframe below |
| empty | `abcClassification.hasShippedVolume === false` (zero dispatched outbound movements for selected period + `Base UoM`; `AC-14`) or zero `Dead Stock` lots / zero self-approvals — explains clearly with zero invalid percentages or broken charts | `WorkspaceShell`, `FilterBar`, `EmptyState`, `StatusBadge` | wireframe below |
| loading | Initial load, filter change, or manual `Refresh` (`refresh=true`) pending (`PageSkeleton` preserves fixed section/chart heights for `CLS <= 0.1`) | `WorkspaceShell`, `FilterBar`, `PageSkeleton`, `Button` (Refresh pending/disabled) | wireframe below |
| validation | Unsupported `periodDays` (not `7 / 30 / 90`), `deadStockDays` (not `30 / 60 / 90`), or invalid `baseUom` (`400 analytics.unsupported_filter` — **explicit rejection, zero silent fallback to defaults**; `AC-18`) | `WorkspaceShell`, `FilterBar`, `ErrorAlert` (error naming allowed values 7 / 30 / 90 and 30 / 60 / 90), `Button` (Reset Filters) | wireframe below |
| error | `401` `UNAUTHORIZED`, `403 analytics.management_role_required` (7 non-management roles incl. `inventory_auditor` — zero leaked metrics/SKUs; `AC-19`, `AC-20`), `404` non-member hide-existence (`AC-19`), `429 analytics.refresh_cooldown_active` (`analytics_manual_refresh` 1/5 s + `Retry-After` countdown keeping Refresh button disabled; `AC-18`), or failed load with Retry CTA | `WorkspaceShell`, `ErrorAlert`, `Button` (Retry or disabled Refresh countdown) | wireframe below |
| success | Manual `Refresh` (`refresh=true`) completes (`200`), updates `generatedAt` timestamp, disables Refresh button for `refreshCooldown.retryAfterSeconds` (`5 s`), shows confirmation `Toast` (`AC-16`, `AC-18`) | `WorkspaceShell`, `Toast`, `Button` (cooldown-disabled for 5 s) | wireframe below |

```text
Desktop (>= 1024px) — Management-Only (Manual Refresh, 0 Background Polling):
+-------------------------------------------------------------------------+
| Analytical Dashboard    [StatusBadge: Manual Refresh · TZ Europe/Kyiv]  |
| FilterBar (URL-synced; mobile drawer < 768px):                          |
|  [Period: 7 | 30 | 90d v] [Dead Stock: 30 | 60 | 90d v]                 |
|  [Base UoM: piece (16) v] [Refresh (cooldown 5s)] [Reset]               |
+-------------------------------------------------------------------------+
| [ErrorAlert info (if short-history): 12 days recorded in Europe/Kyiv.]  |
| [ErrorAlert error (on 400 invalid filter / 429 wait Xs / 403 / 404)]    |
+-------------------------------------------------------------------------+
| 1. Space Utilization — NEW: ZoneFillBarChart                            |
|    STG  [==============----] 72.0%  (18/25 bins)  [Soft Freeze: 2]      |
|    STG2 [                  ]   —    (0/0 bins)    [Soft Freeze: 0]      |
+-------------------------------------------------------------------------+
| 2. ABC Classification (single Base UoM: piece)                          |
|    NEW: AbcParetoChart (bars + 80%/95% dashed lines; EmptyState if 0)   |
|    [Zero-volume active SKUs: 4] [Class A: 3 | B: 4 | C: 5]              |
|    DataTable: SKU | Dispatched | Share % | Cumul % | Class [A/B/C]      |
+-------------------------------------------------------------------------+
| 3. Dead Stock (threshold: 30d, good Storage stock)                      |
|    DataTable A — Actionable Lots (count: 2)                             |
|    DataTable B — Excluded: [Batch Hold] / [Expired] (count: 2)          |
+-------------------------------------------------------------------------+
| 4. External Flow Trends (single Base UoM: piece, Europe/Kyiv)           |
|    NEW: DailyFlowChart (Inbound vs Outbound; continuous 0-days;         |
|         partial today dashed; Return to Supplier separate: 6)           |
+-------------------------------------------------------------------------+
| 5. Exceptions, Cycle-Count Accuracy & Shrinkage (Base UoM: piece)       |
|    [MetricCard: Checker Disc. 2] [MetricCard: Short-Pick Holds 1]       |
|    [ErrorAlert info: Repeat Short-Picks on frozen bin not 2x counted]   |
|    [MetricCard: Accuracy 33.3% (1/3)] [MetricCard: Pending Reviews 1]   |
|    DataTable: Reason Code | Direction | Qty (opening_balance separate;  |
|               quarantine_scrap separate; surplus un-netted)             |
+-------------------------------------------------------------------------+
| 6. Self-Approval Audit Badges (Sandbox: 1 | Sole Supervisor: 0)         |
|    DataTable: Bin | Badge | Reason | Resolved | [Inspect -> /audit/...] |
+-------------------------------------------------------------------------+
```

**Mobile (`375px`):** All `MetricCard` tiles stack 1-column (or compact 2-column where readable), `FilterBar` collapses into a `>= 44px` filter drawer with explicit Reset, `DataTable` collapses into stacked operational cards, and `ZoneFillBarChart` / `AbcParetoChart` / `DailyFlowChart` use fixed-aspect responsive SVG `viewBox` containers (`CLS <= 0.1`, zero horizontal viewport overflow).

## New components

| Component | Why no existing primitive fits | Registered in design-system |
|---|---|---|
| `MetricCard` | Compact KPI summary tile (`tabular-nums` value, label, optional sub-label/delta, semantic dot/tone, optional CTA link); `StatusBadge` is an inline pill and `DataTable` is for multi-row lists. | pending |
| `ZoneFillBarChart` | Zero-dependency accessible CSS/SVG horizontal fill-rate bar list per `Storage` `Zone` with explicit `—` empty-zone state and `Soft Freeze` pill; no charting library is installed (`ADR-0002`). | pending |
| `AbcParetoChart` | Zero-dependency accessible SVG Pareto chart (bars + cumulative % polyline + `80%`/`95%` reference lines, `CLS <= 0.1`, paired with `DataTable` / `sr-only` fallback); no charting library is installed (`ADR-0002`). | pending |
| `DailyFlowChart` | Zero-dependency accessible SVG continuous daily trend chart (`Inbound Supplier Receipt`, `Outbound Dispatch`, separate `Return to Supplier`, dashed partial current day, single `Base UoM` label, `CLS <= 0.1`, `sr-only` fallback table); no charting library is installed (`ADR-0002`). | pending |
