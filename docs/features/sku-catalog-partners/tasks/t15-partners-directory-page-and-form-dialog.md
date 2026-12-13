---
id: T15
title: "Build SCR-08 (Partners Directory) page and SCR-09 (Partner Form) dialog"
layer: "ui"
deps: ["T3", "T5", "T12"]
blocks: ["T16", "T17"]
acs: ["AC-11", "AC-11b", "AC-11c", "AC-12", "AC-13"]
files_hint:
  - "src/modules/catalog/presentation/partner-form-dialog.tsx"
  - "src/modules/catalog/presentation/partners-client.tsx"
  - "src/modules/catalog/presentation/partners-ui.test.tsx"
  - "src/modules/catalog/index.ts"
  - "src/app/[locale]/w/[warehouseId]/partners/"
owner: "Nazarii Lesniak"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T15 — Build SCR-08 (Partners Directory) page and SCR-09 (Partner Form) dialog

## Place in the sequence

- **Blocked by:** T3 — 9-role `partners` nav in `warehouses`, T5 — Bilingual microcopy, T12 — Facade & Server Actions · **Blocks:** T16 — Shared `catalog/index.ts` facade update & catalog pages, T17 — E2E suite · **Wave:** 6 (parallel UI pages — runs alongside T13 and T14).
- **Lane:** `partners` UI lane; touches `src/modules/catalog/index.ts` (serialized before T16).

## Why (user story)

> **As a** WMS Operator / Dispatcher
> **I want** to create, edit, softly deactivate or reactivate, and hard-delete unused Partners tagged as supplier, customer, or both
> **So that** inbound ASNs and outbound orders reference consistent counterparties without duplicating shared suppliers and customers.
>
> — `spec.md §4, US-07, verbatim` · full text: [spec.md](../spec.md)

This task builds the `force-dynamic` SSR `SCR-08` (`/[locale]/w/[warehouseId]/partners` + `loading.tsx`) directory and `SCR-09` (Partner Create / Edit Form modal/bottom-sheet dialog) with full 9-role read parity and `Operator`-only mutations.

## Inlined context

> - **SCR-08 (`/w/[warehouseId]/partners`):** URL params `role_type`, `is_active`, `search`, `after`, `before`, `limit`. States: `default` (URL-synced `FilterBar`, `DataTable` desktop table / mobile stacked cards, role & active `StatusBadge`s, `Operator`-only `+ Partner`, `Edit`, `Deactivate`/`Reactivate`, `Delete` via `ConfirmDialog`), `loading` (`PageSkeleton` keeping `CLS <= 0.1`), `empty (no partners)`, `empty (no filter match)`, `error (hide-existence 404 / load / delete conflict / forbidden)`, `success` (`Toast`).
> - **SCR-09 (Partner Create / Edit Form):** `default (create / edit)` (`partner_code`, `name`, `role_type`, optional `contact_name`, `work_email`, `business_phone`), `loading`, `validation`, `error (conflict / forbidden)` (`partner_code_duplicate`, `partner_role_narrowing_blocked`), `success`. Reuses: `WorkspaceShell`, `ActiveCartBanner`, `FilterBar`, `DataTable`, `StatusBadge`, `FormDialog`, `ConfirmDialog`, `TextField`, `SelectField`, `EmptyState`, `ErrorAlert`, `PageSkeleton`, `Toast`, `Button`.
>
> — `screens.md §Screens, SCR-08 & SCR-09, abridged` · full text: [screens.md](../screens.md)

> **Hard rule:** `src/app/` imports ONLY `@/modules/catalog` (`index.ts`), never `drizzle-orm` or `@/modules/*/*`; route page sets `export const dynamic = "force-dynamic"` with zero `use cache`; non-Operator roles see zero create/edit/deactivate/delete controls (`AC-12`, `AC-13`).
>
> — `AGENTS.md & adr/0001, abridged` · full text: [ADR-0001](../adr/0001-use-hybrid-ssr-and-server-actions-for-catalog-ui.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([screens.md](../screens.md) · [spec.md](../spec.md) · [openapi.yaml](../contracts/openapi.yaml)) and follow it. Do not guess.

## Data delta

No DB changes.

## API contract

Reads server data via `@/modules/catalog` (`listPartners`) and invokes Server Actions (`createPartnerAction`, `updatePartnerAction`, `deactivatePartnerAction`, `reactivatePartnerAction`, `deletePartnerAction`).

— `contracts/openapi.yaml, operationIds *Partner*, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

### AC-11 (US-07) — happy
> **Given** an authorized WMS Operator / Dispatcher is working in an active warehouse
> **When** the WMS Operator / Dispatcher creates a Partner in the unified directory with a unique normalized partner code (trimmed uppercase ASCII alphanumeric/hyphen/underscore, 1–40 characters, unique across active and inactive Partners in that warehouse), non-empty single-string name, role type (`supplier`, `customer`, or `both`), and optional structured contact fields (contact name, work email, and business phone), updates Partner fields, softly deactivates or reactivates a Partner, or hard-deletes a strictly unused Partner
> **Then** the system stores the Partner in that warehouse, confirms the update, allows soft deactivation even when open ASNs or outbound orders exist (keeping deactivated Partners visible on historical and existing open documents while excluding them from new document selection), and permanently removes strictly unused Partners upon deletion.
>
> — `spec.md §5, AC-11, verbatim` · full text: [spec.md](../spec.md)

### AC-11b (US-07) — cross-context
> **Given** a SKU has child `SKU Packaging` tiers or `Batch` records, or a SKU, SKU Packaging tier, or Partner is referenced by inventory balances, ledger entries, inbound ASNs, or outbound orders reported by the pluggable cross-module usage boundary (verified in Wave 3 via controlled test doubles until Steps 5–7 wire live inventory and document sources)
> **When** a WMS Operator / Dispatcher attempts to hard-delete that Partner or SKU, softly deactivate a referenced Partner (including one with open documents), or attempts to narrow a Partner's role type (removing `supplier` when referenced by inbound ASNs or removing `customer` when referenced by outbound orders)
> **Then** the system permits soft deactivation of the Partner while keeping existing open and historical documents traceable, blocks hard-deletion or incompatible role narrowing, names the blocking child or cross-module reference invariant (instructing the operator to remove unused `SKU Packaging` / `Batch` records first if no stock or documents exist, or to softly deactivate once referenced by stock or documents), and preserves historical traceability.
>
> — `spec.md §5, AC-11b, verbatim` · full text: [spec.md](../spec.md)

### AC-11c (US-07) — error
> **Given** an authorized WMS Operator / Dispatcher is creating or editing a Partner in the active warehouse
> **When** the WMS Operator / Dispatcher submits a blank or malformed partner code, a duplicate partner code colliding with any active or inactive Partner in that warehouse, a blank Partner name, or a malformed non-blank work email address
> **Then** the system blocks the save without mutating Partner records and explains clearly in plain language which validation or uniqueness rule failed.
>
> — `spec.md §5, AC-11c, verbatim` · full text: [spec.md](../spec.md)

### AC-12 (US-08) — happy
> **Given** any active warehouse member (`System Administrator`, `Warehouse Manager / Supervisor`, `WMS Operator / Dispatcher`, `Receiver`, `Picker / Storekeeper`, `Checker`, `Packer`, `Loader / Shipper`, or `Inventory Auditor`) opens the catalog or partners directory on desktop or mobile
> **When** the member browses, filters by SKU Category, active status, batch-tracking, Batch Hold status, or Partner role type, or searches by SKU code, name, normalized SKU/packaging barcode (normalized with the same trim-and-uppercase rule), batch number, or Partner code/name
> **Then** the system displays matching records with SKU details, thumbnail preview, `Base UoM`, `SKU Packaging` multipliers and barcodes, Batches, active Batch Hold Reason Code, and newest-first Batch Hold history while hiding create, edit, delete, and Batch Hold controls from roles without permission.
>
> — `spec.md §5, AC-12, verbatim` · full text: [spec.md](../spec.md)

### AC-13 (US-01, US-02, US-03, US-04, US-05, US-06, US-07, US-08) — authorization
> **Given** an Account Holder lacks active membership in a target Custom Warehouse, or holds an active membership whose current selected role lacks privilege for the requested mutation (such as a `Picker / Storekeeper` attempting catalog edits, or a `WMS Operator / Dispatcher` attempting to place or lift a Batch Hold)
> **When** the caller attempts to read, search, or mutate any SKU Category, SKU, thumbnail, SKU Packaging, Batch, Batch Hold, or Partner
> **Then** the system re-verifies warehouse membership and active role on every operation, completely hides existence across non-member tenants, denies unauthorized role actions in plain language, and leaves all catalog, Batch Hold, and external media state unchanged.
>
> — `spec.md §5, AC-13, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Build `PartnerFormDialog` (`src/modules/catalog/presentation/partner-form-dialog.tsx`) for `SCR-09`.
- [ ] Build `PartnersDirectoryClient` (`src/modules/catalog/presentation/partners-client.tsx`) + search params helper covering `SCR-08` desktop table / mobile cards, URL-synced filters, empty states, and `ConfirmDialog` for deactivate/reactivate/delete.
- [ ] Export `PartnersDirectoryClient` & search-params helper on `src/modules/catalog/index.ts`.
- [ ] Build `src/app/[locale]/w/[warehouseId]/partners/page.tsx` (`force-dynamic`) and `loading.tsx` (`PageSkeleton`).
- [ ] Write UI unit tests in `src/modules/catalog/presentation/partners-ui.test.tsx`.

## Edge cases

| Case | Behaviour |
|---|---|
| `deletePartner` returns `409 CONFLICT` (`catalog.partner_referenced_by_documents`) | Shows plain-language guidance inside `ConfirmDialog` to softly deactivate instead (`AC-11b`) |
| `Picker / Storekeeper` views `SCR-08` | Displays filtered directory & Partner role badges with zero create/edit/delete controls (`AC-12`, `AC-13`) |
| Non-member accesses `/[locale]/w/[foreignId]/partners` | Returns hide-existence `404` / non-disclosing denial (`AC-13`) |

## Definition of Done

- [ ] `SCR-08` and `SCR-09` implement every `screens.md` state cleanly with zero `use cache` directives.
- [ ] UI unit tests in `src/modules/catalog/presentation/partners-ui.test.tsx` pass cleanly.
- [ ] `pnpm typecheck`, `pnpm lint`, and `pnpm test:unit` pass cleanly.
