---
status: Accepted
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-12-25"
feature_size: "M"
ticket: "Step 10 — landing-pricing-brand"
---

# 0002 — Drive sidebar and in-memory command palette from one declarative RBAC navigation registry

- **Status:** Accepted
- **Date:** 2026-12-25
- **Deciders:** Architect, Nazarii Lesniak

## Context

The workspace currently renders sidebar links from `WORKSPACE_NAVIGATION_GROUPS` (`src/modules/warehouses/domain/roles.ts:31-166`) plus a manual non-admin `settings` append in `workspace-shell-client.tsx:167-182`, while nested operational sub-pages (`inventory/ledger`, `inventory/putaway-rules`, `audit/adjustments`, `audit/recounts`) are not represented in the registry. `AC-08` through `AC-11` require an instant (`<= 50 ms`, `0` network/DB queries) role-aware command palette filtered strictly by `activeRole`, supporting bilingual keyword aliases, ignoring barcode scanners via physical `event.code === "KeyK"`, and reusing existing role-switching safety guarantees.

## Decision drivers

- `<= 50 ms` client-side filtering with `0` extra network/DB queries (`spec.md` §6, Neon Free 100 CU-hrs/mo ceiling).
- Blind-count secrecy and strict `activeRole` filtering (even for `Warehouse Owner` / multi-role holders until explicitly switched; `spec.md` `AC-09`, `AC-10`).
- Keep sidebar navigation and command-palette entries synchronized via one declarative source of truth (leaving shipped Step 5/8 server read/redaction behavior untouched while keeping mutations and hard-denied pages server-guarded).
- Scanner safety: hardware keyboard-wedge control prefixes or focused inputs must never trigger route navigation (`spec.md` `AC-11`).

## Considered options

1. **Extend `roles.ts` into a single declarative RBAC navigation registry (sidebar + sub-pages + palette quick actions) executed strictly in memory** — One canonical source of truth defines allowed roles (`inventory/ledger`: all except `inventory_auditor`; `inventory/putaway-rules`: `system_administrator | warehouse_manager | wms_operator | picker`; `audit/adjustments` & `quarantine`: `warehouse_manager`; `audit/recounts`: `inventory_auditor | warehouse_manager`; `analytics`: `system_administrator | warehouse_manager`; `staff`: `system_administrator`; `settings`: all roles for `Leave Warehouse`), message keys, and bilingual alias keys per destination. `WorkspaceShell` renders top-level items (plus non-admin `settings`), and `CommandPalette` filters all permitted entries by `activeRole` strictly in memory.
2. **Maintain a separate hand-coded route list inside the `CommandPalette` component** — Avoids touching `roles.ts`, but invites permission drift whenever roles or sub-pages change (risking exposure of restricted pages like `audit/adjustments` or `inventory/ledger` to `inventory_auditor`).
3. **Add server-side page-level hard denials on `audit/adjustments` and `inventory/ledger` in addition to the palette** — Enforces uniform HTTP 403/denied responses across all sub-pages, but modifies already-shipped Steps 5/8 read/redaction contracts where `inventory/ledger` already redacts quantities for `inventory_auditor` and mutations already enforce `warehouse_manager`.

## Decision outcome

**Chosen:** Option 1. A single declarative registry keeps sidebar and palette permissions aligned, hides `inventory/ledger` from `inventory_auditor` and restricts `audit/adjustments` to `warehouse_manager` in the palette without altering shipped Steps 5/8 read/redaction behavior, guarantees `0` entity/DB queries, and reuses `switchActiveRoleAction` + `queryClient.clear()` verbatim to preserve `Active Task/Cart Banner`.

## Consequences

**Positive**
- Single RBAC source of truth across sidebar, mobile drawer, and command palette.
- Zero database queries on open/filter; instantaneous bilingual alias search on Ukrainian and English keyboard layouts (`event.code === "KeyK"`).
- Role switching inherits cache clearing, `Active Task/Cart Banner`, and `Inventory Auditor` redaction with zero duplicated logic.

**Negative**
- Touches `src/modules/warehouses/domain/roles.ts` and `workspace-shell-client.tsx` (regression tests required for all 9 roles and `Leave Warehouse` access).
- Does not support jumping directly to specific `SKU`/`Bin`/`ASN` records (explicitly kept inside module `FilterBar`s).

**Neutral**
- Client-side filtering remains a UX layer only; server-side page/use-case RBAC guards remain authoritative.

## Links

- Spec: [[../spec.md]]
- SAD: [[../sad.md]] §4
- Related ADR: [[0001-hybrid-ssr-public-pages-on-web-frontend]]
