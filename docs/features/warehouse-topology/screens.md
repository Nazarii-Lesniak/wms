---
status: approved
feature_size: "M"
tool: "code"
updated_at: "2026-12-09"
---

# Screens — warehouse-topology

> The canonical **screen manifest** — every screen in every state — produced by `screens` (between
> `api` and `tasks`) and read by `tasks` (each `ui` task cites SCR ids + states), `implement`
> (builds the screen to the declared states) and `review` (the built screen must match this).
> Downstream stages reference **only this manifest** — never the raw Figma / `.pen` file.

## Source

- **Tool:** code (from `docs/design-system.md`)
- **File:** inline wireframes below

## Screens

### SCR-01 — Topology Directory Screen

- **Route:** `/[locale]/w/[warehouseId]/topology` (URL query params: `zone_id`, `zone_type`, `search`, `storage_mode`, `is_active`, `is_frozen`, `after`, `before`, `limit`)
- **Sources:** `spec.md` AC-01, AC-07, AC-10, AC-13, AC-14; `sad.md` §4 (`ADR-0001`), §6 `US-06`; `openapi.yaml` `listZones`, `listBins`.

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| default | Active member (any of 9 roles) opens directory with ≥1 matching Zone/Bin; displays active-Bin quota counter (`100` Custom / `200` Sandbox), Zones overview strip, URL-synced filters, and Bins table/cards ordered by `pick_sequence ASC NULLS LAST, canonical_address ASC` with role-filtered action controls (`can_configure_topology` for `System Administrator`, `can_manage_soft_freeze` for `Warehouse Manager / Supervisor`) (AC-13) | `LocaleLayout`, `BaseCursorSurface`, `WorkspaceShell`, `ActiveCartBanner`, `NEW: FilterBar`, `DataTable`, `StatusBadge`, `Button` | wireframe below (`SCR-01 default`) |
| loading | Initial SSR navigation or URL filter/search round-trip (`loading.tsx` / Suspense) keeping `CLS <= 0.1` | `LocaleLayout`, `WorkspaceShell`, `PageSkeleton` (`table` / `shell`) | wireframe below (`SCR-01 default` — skeleton) |
| empty (no zones or bins) | Active warehouse has zero Zones and zero Bins (`items: []`, no active filters) (AC-13) | `WorkspaceShell`, `EmptyState` (with `Create Zone` CTA for `System Administrator`; read-only hint for other roles) | wireframe below (`SCR-01 empty / no-match`) |
| empty (no filter match) | Active search/filter query matches zero Bins (`items: []` with active URL params) (AC-13) | `WorkspaceShell`, `NEW: FilterBar`, `EmptyState` (with `Reset filters` CTA) | wireframe below (`SCR-01 empty / no-match`) |
| error (hide-existence 404) | `404 NOT_FOUND` (`topology.resource_not_found`) — caller has no active membership in target warehouse (AC-14, `US-06`) | `LocaleLayout`, `ErrorAlert` (or server redirect to accessible workspace without revealing existence) | wireframe below (`SCR-01 error`) |
| error (load / invalid query) | `400 VALIDATION_ERROR` (malformed filter param) or `500 INTERNAL_ERROR` | `WorkspaceShell`, `ErrorAlert` (error + retry / reset filters CTA) | wireframe below (`SCR-01 error`) |
| success (mutation feedback + readiness warning) | Returned after mutation from `SCR-02`, `SCR-04`, `SCR-05`, `SCR-06`, or `SCR-07`; displays transient confirmation `Toast` and persistent non-blocking `ErrorAlert` (warning) when `zone_type_readiness_warning: true` (AC-07, AC-10) | `WorkspaceShell`, `Toast` (success), `ErrorAlert` (warning, conditional), `DataTable` | wireframe below (`SCR-01 default`) |

```text
+------------------------------------------------------------------------+
| SCR-01 default — Desktop (>=1024px) inside WorkspaceShell              |
| Topology   [Active Bins: 24 / 100]   [+ Zone*] [+ Bin*] [Bulk Gen*]    |
| (opt) ! [ErrorAlert warning: 0 active unfrozen Bins left in Storage]   |
| (opt) [Toast: 24 Bins generated in snake-route order]                  |
|------------------------------------------------------------------------|
| Zones: [STG Storage (12)] [RCV Receiving (4)] [QRN Quarantine (2)] ... |
|        (each Zone pill shows Edit*/Delete* for System Administrator)   |
|------------------------------------------------------------------------|
| FilterBar: [Search barcode...  ] [Zone v] [Type v] [Mode v]            |
|            [Active v] [Frozen v] [Reset]                               |
|------------------------------------------------------------------------|
| DataTable (sticky header, tabular-nums):                               |
| Barcode       | Zone | Mode    | Seq | Limits     | Status   | Actions |
| STG-01-01-1-A | STG  | Dynamic |  10 | 500kg      | Active   | View .. |
| STG-01-01-1-B | STG  | Static  |  20 | Unlimited  | Frozen ! | View .. |
|   (Reason: Damaged Rack / Safety Hazard)                               |
|------------------------------------------------------------------------|
| (* Admin-only controls hidden for non-Admin; Freeze/Unblock visible    |
|    only to Warehouse Manager / Supervisor)                             |
+------------------------------------------------------------------------+

+------------------------------------------+
| SCR-01 default — Mobile (<768px)         |
| Topology         [Active: 24/100]        |
| [+ Zone*] [+ Bin*] [Bulk*] (44px+ wrap)  |
| [Search barcode...      ] [Filters (2)]  |
|------------------------------------------|
| +--------------------------------------+ |
| | STG-01-01-1-A       [Active]  Seq 10 | |
| | Zone: STG (Storage) · Dynamic        | |
| | Limits: 500 kg · 120×80×150 cm       | |
| | [Details] [Edit*] [Freeze**]         | |
| +--------------------------------------+ |
+------------------------------------------+

+------------------------------------------+
| SCR-01 empty / no-match                  |
| [EmptyState: No matching Bins found]     |
| Try adjusting or clearing active filters |
| [        Reset filters (44px+)        ]  |
+------------------------------------------+

+------------------------------------------+
| SCR-01 error                             |
| ! [ErrorAlert: Unable to load topology / |
|    Resource not found]                   |
| [            Retry / Go back          ]  |
+------------------------------------------+
```

### SCR-02 — Zone Create / Edit Form

- **Route / Modality:** Modal dialog (desktop) / bottom-sheet dialog (mobile) launched from `SCR-01`
- **Sources:** `spec.md` AC-01, AC-01b, AC-02, AC-12; `sad.md` §6 `US-01`; `openapi.yaml` `createZone`, `updateZone`.

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| default (create) | `System Administrator` opens Create Zone from `SCR-01`; `code`, `display_name`, and `zone_type` editable (AC-01) | `NEW: FormDialog`, `TextField`, `NEW: SelectField`, `Button` | wireframe below (`SCR-02 default`) |
| default (edit empty) | `System Administrator` edits Zone with `total_bin_count === 0`; `code`, `display_name`, and `zone_type` editable (AC-01) | `NEW: FormDialog`, `TextField`, `NEW: SelectField`, `Button` | wireframe below (`SCR-02 default`) |
| default (edit populated) | `System Administrator` edits Zone with `total_bin_count > 0`; `code` and `zone_type` locked read-only with plain-language immutability hint, `display_name` editable (AC-02) | `NEW: FormDialog`, `TextField` (read-only code + editable name), `NEW: SelectField` (disabled type), `ErrorAlert` (info), `Button` | wireframe below (`SCR-02 populated edit`) |
| loading | Submitting create/update Zone Server Action | `NEW: FormDialog`, `Button` (pending/disabled) | wireframe below (`SCR-02 default` — pending) |
| validation | `400 VALIDATION_ERROR` — code outside 2–8 ASCII alphanumeric, spaces/hyphens, blank display name, or invalid `zone_type` (AC-01b) | `NEW: FormDialog`, `TextField` (`aria-invalid` + inline error), `NEW: SelectField` (`aria-invalid`) | wireframe below (`SCR-02 error / validation`) |
| error (conflict) | `409 CONFLICT` — `topology.zone_code_duplicate` (AC-01b) or `topology.zone_populated_immutable` on concurrent Bin creation (AC-02) | `NEW: FormDialog`, `ErrorAlert` (error), `TextField`, `Button` | wireframe below (`SCR-02 error / validation`) |
| error (forbidden) | `403 FORBIDDEN` (`topology.system_admin_required`) — stale or unauthorized active role (AC-12) | `NEW: FormDialog`, `ErrorAlert` (error), `Button` | wireframe below (`SCR-02 error / validation`) |
| empty | N/A: modal form has no data collection to be empty | — | — |
| success | N/A: closes dialog and returns to `SCR-01` with confirmation `Toast` (AC-01) | — | — |

```text
+--------------------------------------------------+
| SCR-02 default (Create / Edit Empty Zone)    [X] |
|--------------------------------------------------|
| Zone code (2-8 ASCII A-Z, 0-9)                   |
| [STG_________________________________________]   |
| Display name                                     |
| [Main Storage________________________________]   |
| Operational type                                 |
| [Storage                                  v  ]   |
|                                                  |
| [Cancel (44px+)]        [Save Zone (primary)]    |
+--------------------------------------------------+

+--------------------------------------------------+
| SCR-02 populated edit (total_bin_count > 0)  [X] |
|--------------------------------------------------|
| i [ErrorAlert info: Code and operational type    |
|    are locked while this Zone contains Bins.]    |
| Zone code (locked)    [STG (disabled)        ]   |
| Operational type      [Storage (disabled)    ]   |
| Display name          [Main Storage North____]   |
| [Cancel (44px+)]        [Save Zone (primary)]    |
+--------------------------------------------------+

+--------------------------------------------------+
| SCR-02 error / validation                    [X] |
|--------------------------------------------------|
| ! [ErrorAlert: Duplicate code / Populated lock / |
|    System Administrator role required]           |
| Zone code                                        |
| [ST-1________________________________________]   |
| * Use 2-8 ASCII letters or digits (no hyphens)   |
+--------------------------------------------------+
```

### SCR-03 — Bin Detail & Freeze History View

- **Route:** `/[locale]/w/[warehouseId]/topology/bins/[binId]` (preserves `SCR-01` query string on back-navigation link)
- **Sources:** `spec.md` AC-03, AC-07, AC-08, AC-10, AC-13, AC-14; `sad.md` §6 `US-06`; `openapi.yaml` `getBinDetail`.

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| default | Active member (any of 9 roles) opens existing Bin in active warehouse; shows full metadata (`canonical_address`, Zone, immutable `tier_level`, `storage_mode`, `pick_sequence`, metric limits, active/frozen badges, current freeze Reason Code), role-filtered action bar, and newest-first read-only Soft Freeze timeline (AC-13) | `LocaleLayout`, `BaseCursorSurface`, `WorkspaceShell`, `ActiveCartBanner`, `StatusBadge`, `Button`, `DataTable` (freeze history table/cards) | wireframe below (`SCR-03 default`) |
| loading | Initial SSR load or post-mutation refresh (`CLS <= 0.1`) | `LocaleLayout`, `WorkspaceShell`, `PageSkeleton` (`card` / `table`) | wireframe below (`SCR-03 default` — skeleton) |
| empty (no freeze history) | Bin has zero `bin_freeze_events` records (`freeze_history: []`) (AC-13) | `WorkspaceShell`, `EmptyState` (inline in Soft Freeze History section: no freeze events recorded) | wireframe below (`SCR-03 empty history`) |
| error (hide-existence 404) | `404 NOT_FOUND` (`topology.resource_not_found`) — non-member or Bin does not exist in target warehouse (AC-14, `US-06`) | `LocaleLayout`, `WorkspaceShell`, `ErrorAlert` (not-found without cross-tenant disclosure), `Button` (Back to Topology) | wireframe below (`SCR-03 error`) |
| success (mutation feedback + readiness warning) | Returned after edit (`SCR-04`), deactivate/reactivate (`SCR-06`), or freeze/unblock (`SCR-07`) with `Toast` and optional readiness warning `ErrorAlert` (AC-07, AC-10) | `WorkspaceShell`, `Toast` (success), `ErrorAlert` (warning, conditional) | wireframe below (`SCR-03 default`) |

```text
+--------------------------------------------------------------------+
| SCR-03 default (desktop & mobile stacked)                          |
| [<- Back to Topology (preserves SCR-01 filters)]                   |
|                                                                    |
| STG-01-02-1-A   [Active] [Soft Frozen: Damaged Rack / Safety]      |
| Actions: [Edit*] [Deactivate*] [Delete*] [Unblock**] (role-gated)  |
| (opt) ! [ErrorAlert warning: 0 active unfrozen Bins in Storage]    |
|--------------------------------------------------------------------|
| Metadata Card (tabular-nums):                                      |
| Zone: STG (Storage)          Tier Level (immutable): 1             |
| Storage Mode: Dynamic        Pick Sequence: 10                     |
| Max Weight: 500 kg           Max Dimensions: 120 × 80 × 150 cm     |
|--------------------------------------------------------------------|
| Soft Freeze History (append-only, newest first):                   |
| 2026-12-09 09:20 | Freeze  | Damaged Rack / Safety | Test Sup.     |
|   Note: Bent upright beam awaiting inspection.                     |
+--------------------------------------------------------------------+

+--------------------------------------------------------------------+
| SCR-03 empty history                                               |
| Soft Freeze History:                                               |
| [EmptyState: No Soft Freeze events recorded for this Bin.]         |
+--------------------------------------------------------------------+

+--------------------------------------------------------------------+
| SCR-03 error (404 hide-existence)                                  |
| ! [ErrorAlert: Bin not found in this warehouse.]                   |
| [              Back to Topology Directory (44px+)              ]   |
+--------------------------------------------------------------------+
```

### SCR-04 — Bin Create / Edit Form

- **Route / Modality:** Modal dialog (desktop) / bottom-sheet dialog (mobile) launched from `SCR-01` (create/edit) or `SCR-03` (edit)
- **Sources:** `spec.md` AC-03, AC-04, AC-08, AC-09, AC-12; `sad.md` §6 `US-02`; `openapi.yaml` `createBin`, `updateBin`.

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| default (create) | `System Administrator` opens Create Bin from `SCR-01`; collects Zone, Aisle, Rack, Tier (`1..99`), Slot, `storage_mode`, optional `pick_sequence`, and 4 optional metric limits (`kg`, `cm`) with live normalized canonical address preview (AC-03) | `NEW: FormDialog`, `NEW: SelectField`, `TextField`, `Button` | wireframe below (`SCR-04 default`) |
| default (edit) | `System Administrator` edits an active, unfrozen Bin from `SCR-01` or `SCR-03`; `canonical_address` and `tier_level` displayed read-only; `storage_mode`, `pick_sequence`, and 4 metric limits editable (AC-03) | `NEW: FormDialog`, `TextField` (read-only address/tier + editable fields), `NEW: SelectField`, `Button` | wireframe below (`SCR-04 edit`) |
| loading | Submitting create/update Bin Server Action | `NEW: FormDialog`, `Button` (pending/disabled) | wireframe below (`SCR-04 default` — pending) |
| validation | `400 VALIDATION_ERROR` — invalid segment syntax, non-integer/out-of-range Tier, `pick_sequence < 1`, or capacity limit `<= 0` / `> 2` decimals (AC-04) | `NEW: FormDialog`, `TextField` (`aria-invalid` + inline error), `NEW: SelectField` (`aria-invalid`) | wireframe below (`SCR-04 error / validation`) |
| error (conflict) | `409 CONFLICT` — `topology.bin_address_duplicate` across active+inactive Bins (AC-04) or `topology.bin_inactive_edit_blocked` on concurrent deactivation (AC-08) | `NEW: FormDialog`, `ErrorAlert` (error), `TextField`, `Button` | wireframe below (`SCR-04 error / validation`) |
| error (quota) | `422 QUOTA_EXCEEDED` — `topology.custom_bin_quota_exceeded` (100 active Bins, AC-08) or `topology.sandbox_bin_quota_exceeded` (200 active Bins with deactivate/reset guidance, AC-09) | `NEW: FormDialog`, `ErrorAlert` (warning/error), `Button` | wireframe below (`SCR-04 error / validation`) |
| error (frozen) | `423 LOCATION_FROZEN` (`topology.bin_frozen_blocked`) — Supervisor must lift Soft Freeze before topology edits (AC-08) | `NEW: FormDialog`, `ErrorAlert` (warning), `Button` | wireframe below (`SCR-04 error / validation`) |
| error (forbidden) | `403 FORBIDDEN` (`topology.system_admin_required`) — stale or unauthorized active role (AC-12) | `NEW: FormDialog`, `ErrorAlert` (error), `Button` | wireframe below (`SCR-04 error / validation`) |
| empty | N/A: modal form has no data collection to be empty | — | — |
| success | N/A: closes dialog and returns to `SCR-01` or `SCR-03` with confirmation `Toast` (AC-03) | — | — |

```text
+--------------------------------------------------+
| SCR-04 default (Create Bin)                  [X] |
|--------------------------------------------------|
| Zone          [STG — Main Storage          v ]   |
| Aisle [01__]  Rack [02__]  Tier [1_]  Slot [A_]  |
| Preview: STG-01-02-1-A · Tier Level: 1           |
| Storage mode  [Dynamic                     v ]   |
| Pick Sequence [____] (blank = auto +10 in Stg)   |
| Max Weight kg [500_]  L cm [120] W [80] H [150]  |
| [Cancel (44px+)]        [Save Bin (primary)]     |
+--------------------------------------------------+

+--------------------------------------------------+
| SCR-04 edit (Active, Unfrozen Bin)           [X] |
|--------------------------------------------------|
| Canonical Address (locked): STG-01-02-1-A        |
| Tier Level (immutable):     1                    |
| Storage mode  [Static                      v ]   |
| Pick Sequence [25__]                             |
| Max Weight kg [450.5] L cm [120] W [80] H [150]  |
| [Cancel (44px+)]        [Save Changes (primary)] |
+--------------------------------------------------+

+--------------------------------------------------+
| SCR-04 error / validation                    [X] |
|--------------------------------------------------|
| ! [ErrorAlert: Duplicate address / Quota 100/200 |
|    / Bin Soft Frozen / Inactive / Admin required]|
| Max Weight kg [-5___]                            |
| * Must be greater than 0 (up to 2 decimals)      |
+--------------------------------------------------+
```

### SCR-05 — Bulk Bin Generator Screen / Sheet

- **Route / Modality:** Modal dialog (desktop) / bottom-sheet dialog (mobile) launched from `SCR-01`
- **Sources:** `spec.md` AC-05, AC-06, AC-06b, AC-09, AC-12; `sad.md` §6 Critical flow 1 (`ADR-0003`, `ADR-0005`); `openapi.yaml` `bulkGenerateBins`.

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| default | `System Administrator` opens Bulk Bin Generator from `SCR-01`; selects target Zone, inclusive Aisle/Rack/Tier integer ranges, Slot type (`numeric` or `alpha`) + inclusive range, shared `storage_mode` (default `dynamic`), optional shared metric limits, and views live batch-count & remaining-quota preview (AC-05) | `NEW: FormDialog`, `NEW: SelectField`, `TextField`, `StatusBadge` (live count / quota delta), `Button` | wireframe below (`SCR-05 default`) |
| loading | Submitting atomic bulk-generation Server Action | `NEW: FormDialog`, `Button` (pending/disabled) | wireframe below (`SCR-05 default` — pending) |
| validation | `400 VALIDATION_ERROR` — inverted range (`from > to`), batch size `< 1` or `> 100` Bins, or invalid shared metric limits (AC-06) | `NEW: FormDialog`, `TextField` (`aria-invalid` + inline error), `ErrorAlert` (error summary) | wireframe below (`SCR-05 error / validation`) |
| error (collision) | `409 CONFLICT` (`topology.bin_address_duplicate`) — atomic zero-partial-Bin rejection naming the conflicting active or inactive canonical barcode address (AC-06) | `NEW: FormDialog`, `ErrorAlert` (error naming conflicting barcode), `Button` | wireframe below (`SCR-05 error / validation`) |
| error (quota) | `422 QUOTA_EXCEEDED` — `topology.custom_bin_quota_exceeded` (remaining Custom 100-Bin quota, AC-06) or `topology.sandbox_bin_quota_exceeded` (200-Bin Sandbox ceiling with deactivate/reset guidance, AC-09) | `NEW: FormDialog`, `ErrorAlert` (warning/error naming remaining quota), `Button` | wireframe below (`SCR-05 error / validation`) |
| error (rate-limited) | `429 RATE_LIMITED` (`topology.bulk_rate_limit_exceeded`) — Account Holder exceeded 10 bulk attempts in trailing 60s across Custom + Sandbox combined; shows exact `retry_after_seconds` wait guidance (AC-06b) | `NEW: FormDialog`, `ErrorAlert` (warning cooldown with seconds to wait), `Button` | wireframe below (`SCR-05 error / validation`) |
| error (forbidden) | `403 FORBIDDEN` (`topology.system_admin_required`) — stale or unauthorized active role (AC-12) | `NEW: FormDialog`, `ErrorAlert` (error), `Button` | wireframe below (`SCR-05 error / validation`) |
| empty | N/A: generator form has no data collection to be empty | — | — |
| success | N/A: closes sheet and returns to `SCR-01` with confirmation `Toast` showing total Bins created (AC-05) | — | — |

```text
+----------------------------------------------------+
| SCR-05 default (Bulk Bin Generator)            [X] |
|----------------------------------------------------|
| Target Zone   [STG — Main Storage            v ]   |
| Aisle   From [1___]  To [2___]                     |
| Rack    From [1___]  To [3___]                     |
| Tier    From [1___]  To [2___]                     |
| Slot    [Alpha (A-Z) v]  From [A_]  To [B_]        |
| Storage mode  [Dynamic                       v ]   |
| Shared limits kg [500] L [___] W [___] H [___]     |
|----------------------------------------------------|
| Preview: [24 Bins] · Quota after: 48 / 100         |
| Order: snake-route (step +10 from warehouse max)   |
| [Cancel (44px+)]    [Generate 24 Bins (primary)]   |
+----------------------------------------------------+

+----------------------------------------------------+
| SCR-05 error / validation                      [X] |
|----------------------------------------------------|
| ! [ErrorAlert: Rate limit (wait 42s) / Quota       |
|    exceeded (remaining: 10) / Collision at         |
|    STG-01-02-1-A — 0 Bins created]                 |
| Rack    From [5___]  To [2___]                     |
| * Start bound must be <= end bound                 |
+----------------------------------------------------+
```

### SCR-06 — Bin Lifecycle & Zone Delete Confirmation Dialog

- **Route / Modality:** Modal confirmation dialog launched from `SCR-01` (Zone delete, Bin lifecycle) or `SCR-03` (Bin lifecycle)
- **Sources:** `spec.md` AC-01, AC-02, AC-07, AC-08, AC-09, AC-12; `sad.md` §6 `US-01`, `US-04`; `openapi.yaml` `deleteZone`, `deactivateBin`, `reactivateBin`, `deleteBin`.

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| default (4 confirmation modes) | `System Administrator` triggers: (a) Delete empty Zone (`AC-01`), (b) Deactivate active Bin (`AC-07`, notes quota slot freed), (c) Reactivate inactive Bin (`AC-07`), or (d) Hard-delete unused Bin (`AC-07`, warns permanent removal) | `ConfirmDialog`, `Button` (danger for delete / primary for reactivate / secondary for deactivate) | wireframe below (`SCR-06 default`) |
| loading | Submitting Zone delete or Bin lifecycle Server Action | `ConfirmDialog`, `Button` (pending/disabled) | wireframe below (`SCR-06 default` — pending) |
| error (conflict / domain invariant) | `409 CONFLICT` — `topology.zone_populated_delete_blocked` (AC-02), `topology.bin_has_active_stock` / `topology.bin_has_open_tasks` (AC-09), `topology.bin_has_history_use_deactivate` (instructs soft deactivate instead, AC-09), `topology.bin_already_inactive`, or `topology.bin_already_active` | `ConfirmDialog`, `ErrorAlert` (error with plain-language guidance), `Button` | wireframe below (`SCR-06 error`) |
| error (frozen) | `423 LOCATION_FROZEN` (`topology.bin_frozen_blocked`) — Supervisor must lift Soft Freeze before deactivation or deletion (AC-08) | `ConfirmDialog`, `ErrorAlert` (warning), `Button` | wireframe below (`SCR-06 error`) |
| error (quota) | `422 QUOTA_EXCEEDED` — `topology.custom_bin_quota_exceeded` (100 active Bins, AC-08) or `topology.sandbox_bin_quota_exceeded` (200 Sandbox ceiling with deactivate/reset guidance, AC-09) on reactivation | `ConfirmDialog`, `ErrorAlert` (warning/error), `Button` | wireframe below (`SCR-06 error`) |
| error (forbidden) | `403 FORBIDDEN` (`topology.system_admin_required`) — stale or unauthorized active role (AC-12) | `ConfirmDialog`, `ErrorAlert` (error), `Button` | wireframe below (`SCR-06 error`) |
| empty | N/A: confirmation dialog has no data collection to be empty | — | — |
| validation | N/A: confirmation dialog collects no user text input | — | — |
| success | N/A: closes dialog and returns to `SCR-01` or `SCR-03` with confirmation `Toast` (plus non-blocking readiness warning `ErrorAlert` when `zone_type_readiness_warning: true`, AC-07) | — | — |

```text
+----------------------------------------------------+
| SCR-06 default (ConfirmDialog — 4 lifecycle modes) |
|----------------------------------------------------|
| [Delete Zone STG / Deactivate STG-01-02-1-A /      |
|  Reactivate STG-01-02-1-A / Permanently Delete]    |
|                                                    |
| Concise operational consequence explanation        |
| (e.g., frees 1 active-Bin quota slot / permanent). |
|                                                    |
| [Cancel (44px+)]        [Confirm Action (44px+)]   |
+----------------------------------------------------+

+----------------------------------------------------+
| SCR-06 error (Domain-invariant block)              |
|----------------------------------------------------|
| ! [ErrorAlert: Zone contains Bins / Bin holds      |
|    stock or open tasks / Bin has history — softly  |
|    deactivate instead / Soft Freeze active /       |
|    Quota full (100/200) / Admin role required]     |
|                                                    |
| [Close (44px+)]                                    |
+----------------------------------------------------+
```

### SCR-07 — Soft Freeze / Unblock Dialog

- **Route / Modality:** Modal dialog (desktop) / bottom-sheet dialog (mobile) launched from `SCR-01` or `SCR-03` by `Warehouse Manager / Supervisor`
- **Sources:** `spec.md` AC-10, AC-11, AC-12; `sad.md` §6 Critical flow 2 & `US-05` (`ADR-0006`); `openapi.yaml` `softFreezeBin`, `unblockBin`.

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| default (freeze) | `Warehouse Manager / Supervisor` freezes an active unfrozen Bin; dropdown exposes strictly the 5 manual freeze Reason Codes (excluding `short_pick_discrepancy` per `ADR-0006`) + optional note (`<= 500` chars) (AC-10) | `NEW: FormDialog`, `NEW: SelectField`, `NEW: TextAreaField`, `Button` | wireframe below (`SCR-07 default`) |
| default (unblock) | `Warehouse Manager / Supervisor` unblocks an active frozen Bin; dropdown exposes the 4 unblock Reason Codes + optional note (`<= 500` chars) (AC-10) | `NEW: FormDialog`, `NEW: SelectField`, `NEW: TextAreaField`, `Button` | wireframe below (`SCR-07 default`) |
| default (`Other` selected) | Supervisor selects `other` as Reason Code; note label switches to required with non-blank validation and `500`-char counter (AC-10) | `NEW: FormDialog`, `NEW: SelectField`, `NEW: TextAreaField` (required), `Button` | wireframe below (`SCR-07 default`) |
| loading | Submitting Soft Freeze / Unblock Server Action | `NEW: FormDialog`, `Button` (pending/disabled) | wireframe below (`SCR-07 default` — pending) |
| validation | `400 VALIDATION_ERROR` — missing/invalid Reason Code or blank explanation when `other` is selected (no history row appended; AC-11) | `NEW: FormDialog`, `NEW: SelectField` (`aria-invalid`), `NEW: TextAreaField` (`aria-invalid` + inline error) | wireframe below (`SCR-07 error / validation`) |
| error (conflict) | `409 CONFLICT` — `topology.bin_inactive_freeze_blocked` (only active Bins can be frozen/unblocked) or `topology.bin_already_frozen` / `topology.bin_already_unfrozen` (zero duplicate history rows; AC-11) | `NEW: FormDialog`, `ErrorAlert` (error), `Button` | wireframe below (`SCR-07 error / validation`) |
| error (forbidden) | `403 FORBIDDEN` (`topology.supervisor_required`) — caller's active role is not `Warehouse Manager / Supervisor` (AC-12) | `NEW: FormDialog`, `ErrorAlert` (error), `Button` | wireframe below (`SCR-07 error / validation`) |
| empty | N/A: modal action form has no data collection to be empty | — | — |
| success | N/A: closes dialog and returns to `SCR-01` or `SCR-03` with confirmation `Toast` (plus non-blocking readiness warning `ErrorAlert` on freeze when `zone_type_readiness_warning: true`, AC-10) | — | — |

```text
+----------------------------------------------------+
| SCR-07 default (Place / Lift Soft Freeze)      [X] |
|----------------------------------------------------|
| Bin: STG-01-02-1-A                                 |
| Reason Code *                                      |
| [Damaged Rack / Safety Hazard                v ]   |
| (Freeze: 5 manual codes; Unblock: 4 codes)         |
|                                                    |
| Explanation / Note (required for Other, <= 500)    |
| [Bent upright beam awaiting inspection.________]   |
| [______________________________________________]   |
|                                        41 / 500    |
| [Cancel (44px+)]    [Confirm Freeze (primary)]     |
+----------------------------------------------------+

+----------------------------------------------------+
| SCR-07 error / validation                      [X] |
|----------------------------------------------------|
| ! [ErrorAlert: Only active Bins can be frozen /    |
|    Bin is already frozen / Supervisor role req.]   |
| Explanation / Note *                               |
| [                                              ]   |
| * Explanation is required when Reason is Other     |
+----------------------------------------------------+
```

## New components

| Component | Why no existing primitive fits | Registered in design-system |
|---|---|---|
| `FilterBar` | No shared URL-synced responsive filter bar exists yet; `SCR-01` needs 6 simultaneous filters (`zone_id`, `zone_type`, `search`, `storage_mode`, `is_active`, `is_frozen`) as a horizontal bar on desktop and a touch-safe filter drawer on mobile (`docs/design-system.md` §Filters). | registered (`src/shared/ui/filter-bar.tsx:21`) |
| `FormDialog` | `ConfirmDialog` is tailored for short confirmation prompts, whereas `SCR-02`, `SCR-04`, `SCR-05`, and `SCR-07` need multi-field scrollable forms with sticky mobile/desktop actions and inline validation summaries. | registered (`src/shared/ui/form-dialog.tsx:25`) |
| `SelectField` | `TextField` covers text/password inputs only and `RoleCheckboxGroup` is multi-select; topology forms need accessible single-select dropdowns (`min-h-11`, `aria-invalid`, `aria-describedby`) for Zone type, target Zone, storage mode, Slot type, and Reason Code. | registered (`src/shared/ui/select-field.tsx:18`) |
| `TextAreaField` | `TextField` is a single-line `<input>`, whereas `SCR-07` requires an accessible multiline `<textarea>` with a live `500`-character counter and `aria-invalid` / `aria-describedby` wiring for mandatory `Other` freeze/unblock explanations. | registered (`src/shared/ui/text-area-field.tsx:12`) |
