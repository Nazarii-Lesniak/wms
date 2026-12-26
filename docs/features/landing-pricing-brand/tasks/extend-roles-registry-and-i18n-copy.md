---
id: T2
title: "Extend roles.ts RBAC navigation registry and prepare bilingual messages copy catalog"
layer: "wiring"
deps: []
blocks: ["T5", "T6", "T7", "T8", "T9", "T10", "T11"]
acs: ["AC-03", "AC-08", "AC-09", "AC-14"]
files_hint: ["src/modules/warehouses/domain/roles.ts", "messages/uk.json", "messages/en.json"]
owner: "Nazarii Lesniak"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T2 — Extend roles.ts RBAC navigation registry and prepare bilingual messages copy catalog

## Place in the sequence

- **Blocked by:** None · **Blocks:** T5, T6, T7, T8, T9, T10, T11 · **Wave:** 1 (foundation, parallel with T1 and T3).
- **Lane:** Own lane (`src/modules/warehouses/domain/roles.ts`, `messages/uk.json`, `messages/en.json`).

## Why (user story)

> **As a** System Administrator, Warehouse Manager / Supervisor, WMS Operator / Dispatcher, Receiver, Picker / Storekeeper, Checker, Packer, Loader / Shipper, or Inventory Auditor
> **I want** to open an instant navigation command palette via keyboard shortcut or header/mobile trigger to search and open permitted pages, switch language or theme, and switch among my allowed roles—without interfering with barcode scanning
> **So that** I can navigate multi-module workflows faster while preserving strict role boundaries, blind-count secrecy, and active-work warnings.
>
> — `spec.md §4, US-05, verbatim` · full text: [spec.md](../spec.md)

This task establishes the single declarative RBAC navigation registry (with nested sub-pages, bilingual alias keys, and `settings` visible to all roles) and drafts the complete `uk`/`en` `RackLoop` copy catalog gated by owner D4 approval.

## Inlined context

> Extend `roles.ts` into a single declarative RBAC navigation registry (sidebar + sub-pages + palette quick actions) executed strictly in memory — One canonical source of truth defines allowed roles (`inventory/ledger`: all except `inventory_auditor`; `inventory/putaway-rules`: `system_administrator | warehouse_manager | wms_operator | picker`; `audit/adjustments` & `quarantine`: `warehouse_manager`; `audit/recounts`: `inventory_auditor | warehouse_manager`; `analytics`: `system_administrator | warehouse_manager`; `staff`: `system_administrator`; `settings`: all roles for `Leave Warehouse`), message keys, and bilingual alias keys per destination.
>
> — `adr/0002-single-rbac-navigation-registry-and-in-memory-palette.md §Considered options, Option 1, verbatim` · full text: [ADR-0002](../adr/0002-single-rbac-navigation-registry-and-in-memory-palette.md)

> **Hard rule (D4 copy gate):** Review and approve the final Ukrainian (`uk`) and English (`en`) copy catalog batch (landing Hero/sections/workflow/footer, product overview, 10-row Free vs. Paid matrix, simulated upgrade dialog, command palette aliases, SEO descriptions, and 404/error recovery messages) before UI implementation.
>
> — `spec.md §8, Open Decision D4, verbatim` · full text: [spec.md](../spec.md)

**Fallback:** insufficient or contradicted by the code → read [spec.md](../spec.md) · [sad.md](../sad.md) · [ADR-0002](../adr/0002-single-rbac-navigation-registry-and-in-memory-palette.md) · [roles.ts](../../../../src/modules/warehouses/domain/roles.ts) and follow it. Do not guess.

## Data delta

No DB changes.

## API contract

Internal — no API surface. Verified quota constants echoed in copy: `FREE_TIER_QUOTAS` (`1` warehouse, `5` Seats), `TOPOLOGY_FREE_TIER_QUOTAS.customActiveBinCap` (`100` Bins), `CUSTOM_WAREHOUSE_ACTIVE_SKU_LIMIT` (`200` SKUs) (`contracts/api-sync-report.md §Section A`).

## Acceptance criteria

### AC-03 — happy path

> **Given** a `Public Visitor` or `Account Holder` opens the public pricing page from the landing page, footer, or account settings screen
> **When** the page renders in either Ukrainian or English
> **Then** the system displays an accessible two-tier, ten-row comparison matrix matching the real Free-tier (`$0/month`) quotas alongside Paid (`$19.99/month`) concept-simulation targets explicitly marked as concept / coming-soon: (1) owned `Custom Warehouse` count (`1` vs. up to `10`), (2) solo `Sandbox Warehouse` (`1`, one-click reset vs. `1`, one-click reset), (3) `Seat`s (up to `5` vs. up to `50`), (4) active `Bin`s (up to `100` vs. up to `2,000`), (5) `SKU`s (up to `200` vs. up to `5,000`), (6) nine fixed operational roles with `Role Switcher` (included vs. included), (7) bilingual interface with Light and Dark themes (included vs. included), (8) three-way barcode scanning with `Simulate Scan` (included vs. included), (9) label printing (standard templates vs. branded templates), and (10) analytics and support (core dashboards and self-service vs. report exports and priority support); all Paid-only expansions are labeled as concept, zero out-of-scope enterprise claims appear, and the account settings screen link no longer reads "coming soon".
>
> — `spec.md §5, AC-03, verbatim` · full text: [spec.md](../spec.md)

### AC-08 — happy path

> **Given** an authenticated `Account Holder` works inside a warehouse with any granted operational role
> **When** the actor opens the workspace navigation command palette via the keyboard shortcut or the visible header/mobile trigger and views or filters entries using a Ukrainian or English query
> **Then** the system immediately displays grouped entries (permitted navigation, quick actions, and allowed role switches) strictly filtered for the currently active role (including permitted sub-pages such as stock ledger, putaway rules, discrepancy adjustments, quarantine, analytics, staff, and warehouse settings—keeping warehouse settings reachable for every role solely to allow leaving a warehouse), matches substring queries across both the active-language label and short bilingual keyword aliases in memory with zero entity lookups, shows a concise empty state when nothing matches, preserves the current screen and active filters when switching language, exposes direct Light and Dark theme switches, leaves warehouse switching and `Sandbox Reset` to the existing header switcher and settings controls, and supports pointer or keyboard selection with focus trapped inside the dialog until closed via Escape, repeat shortcut press, backdrop tap, or selection.
>
> — `spec.md §5, AC-08, verbatim` · full text: [spec.md](../spec.md)

### AC-09 — authorization

> **Given** an invited `Account Holder` holds only `Picker / Storekeeper` inside a `Custom Warehouse`, OR a `Warehouse Owner` / multi-role `Account Holder` currently operates under a restricted active role such as `Picker / Storekeeper` or `Inventory Auditor`
> **When** the actor opens the workspace navigation command palette and searches for restricted screens or other roles
> **Then** the system omits destinations outside the currently active role (such as quarantine dispositions, analytical dashboard, staff management, or audit adjustments — requiring an explicit role-switch item first even for multi-role holders), restricts role-switch actions strictly to roles actually granted to that actor (or all nine roles for the `Warehouse Owner` / `Sandbox Warehouse`), and enforces server-side access denial even if a restricted address is typed directly into the browser.
>
> — `spec.md §5, AC-09, verbatim` · full text: [spec.md](../spec.md)

### AC-14 — domain invariant

> **Given** the engineering-operational bilingual copy batch for `RackLoop` (landing sections, product overview, pricing matrix, command palette labels/keywords, and recovery screens) is prepared for release
> **When** translation completeness and brand consistency are verified across Ukrainian and English
> **Then** both languages have 100% key parity with zero untranslated placeholder strings, zero stale "coming soon" labels for the pricing page, zero claims of out-of-scope enterprise features (such as live billing, wave picking, nested LPN hierarchies, or EDI), and exact quota numbers matching the enforced Free-tier limits.
>
> — `spec.md §5, AC-14, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Extend `src/modules/warehouses/domain/roles.ts` with `showInSidebar` (so nested sub-pages stay palette-only while top-level links stay in the sidebar), `aliasKey` (short bilingual search keywords), and exact `allowedRoles` per ADR-0002 (incl. `settings` visible to all 9 roles for `Leave Warehouse`).
- [ ] Add pure helper `getVisibleCommandPaletteItems(activeRole)` in `src/modules/warehouses/domain/roles.ts` plus unit tests covering all 9 roles.
- [ ] Draft complete `RackLoop` copy namespaces in `messages/uk.json` and `messages/en.json` (landing `SCR-01`, features `SCR-02`, pricing 10-row matrix `SCR-03`, simulated upgrade dialog `SCR-04`, command palette labels & bilingual aliases `SCR-08`, SEO titles/descriptions, recovery `SCR-09`/`SCR-10`, honest `View plans` link on `SCR-06`).
- [ ] Remove stale skeleton `"WMS"` / `"coming soon"` pricing labels across both catalogs.
- [ ] Confirm 100% key parity and obtain owner D4 copy sign-off before release.

## Edge cases

| Case | Behaviour |
|---|---|
| `inventory_auditor` queries ledger or adjustments | `inventory/ledger` and `audit/adjustments` are omitted from `getVisibleCommandPaletteItems("inventory_auditor")`. |
| Non-admin queries `settings` | `settings` is returned for all 9 roles solely so users can reach `Leave Warehouse`. |
| Missing key in `uk.json` or `en.json` | Automated parity test fails until both catalogs match 100%. |

## Definition of Done

- [ ] Unit tests assert exact `allowedRoles` filtering across all 9 operational roles (incl. `inventory_auditor`, `picker`, `warehouse_manager`, `system_administrator`)
- [ ] Automated key-parity test passes for `messages/uk.json` vs `messages/en.json` with 0 stale `"coming soon"` pricing strings
- [ ] Exact Free-tier quotas (`1`, `5`, `100`, `200`) and 0 out-of-scope enterprise claims confirmed
- [ ] `pnpm typecheck` + `pnpm lint` clean
