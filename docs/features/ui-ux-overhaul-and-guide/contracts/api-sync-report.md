---
status: Complete
owner: "Nazarii Lesniak"
updated_at: "2026-12-29"
feature_size: "L"
---

# API Sync & Drift Report — ui-ux-overhaul-and-guide

> Derived from `data-model.md`, `sad.md` §6 runtime flows (`target_surfaces: [backend-service, web-frontend]`), `spec.md` §4–§5, and `adr/0001`–`0006`. No async message-bus / background-worker flows exist in this feature, so `contracts/events.md` is intentionally omitted.

## Section A — Field-origins table

| schema_path | origin | confidence |
|---|---|---|
| `signUpWithPassword.email` | `data-model.md` -> `users.email` (`VARCHAR(255)`, `>= 3`) | high |
| `signUpWithPassword.password` | `spec.md` §5 `AC-01`/`AC-02` (`>= 8` chars) + `accounts.password` | high |
| `signUpWithPassword.confirm_password` | `spec.md` §5 `AC-01`/`AC-02` (transient validation, never persisted) | high |
| `AccountProfile.username` | `data-model.md` -> `users.username` (`^[A-Za-z0-9_-]{3,30}$`, auto-generated per `ADR-0004`) | high |
| `AccountProfile.display_name` | `data-model.md` -> `users.display_name` (`1..80`, initial `<= 32` per `AC-01`) | high |
| `AccountProfile.last_visited_warehouse_id` | `data-model.md` -> `users.last_visited_warehouse_id` (`UUID` nullable FK) | high |
| `AccountRouteResolution.validated_error` | `spec.md` §6.1 abuse case #4 (canonical error-identifier allowlist) | high |
| `GoogleLinkRequest.callback_url` / `error_callback_url` | `ADR-0002` + `spec.md` §6.1 (same-origin allowlist `/[locale]/account` or `/[locale]/w/[uuid]/account`) | high |
| `WarehouseCreateRequest.name` / `address` | `data-model.md` -> `warehouses.name` (`2..80`), `warehouses.address` (`<= 255`, nullable); `timezone` removed per `ADR-0003` | high |
| `WarehouseSettingsUpdateRequest.name` / `address` | `data-model.md` -> `warehouses.name`, `warehouses.address`; `timezone` removed per `ADR-0003` | high |
| `WarehouseSummary.sandbox_seeded_at` | `data-model.md` -> `warehouses.sandbox_seeded_at` (`TIMESTAMPTZ` nullable) | high |
| `WarehouseSettingsPosture.is_owner` / `active_role` | `data-model.md` -> `warehouse_memberships.is_owner`, `active_role` | high |
| `WarehouseSettingsView.accessible_warehouses` | `data-model.md` -> `warehouses` joined via `warehouse_memberships` (`idx_warehouse_memberships_user_id`) | high |
| `SwitchActiveRoleRequest.active_role` | `data-model.md` -> `warehouse_memberships.active_role` (9 canonical roles) | high |
| `ZoneSummary.code` / `display_name` / `zone_type` | `data-model.md` -> `zones` (`uq_zones_warehouse_code` alphabetical order) | high |
| `BinSummary.canonical_address` / `is_active` / `is_frozen` | `data-model.md` -> `bins` (`idx_bins_warehouse_zone_id`) | high |
| `BinPage.next_cursor` / `InventoryStockResponse.next_cursor` | Derived (OpenAPI cursor pagination wrapper convention) | high |
| `InventoryStockResponse.utc_cutoff_date` | `ADR-0003` + `spec.md` §5 `AC-08` (deterministic UTC calendar day) | high |
| `WmsGlossaryResponse.terms[]` | `ADR-0005` -> static `messages/{uk,en}/guide.json` (zero DB queries) | high |
| `SystemGuideResponse.chapters[]` / `scope` | `ADR-0005` + `spec.md` §5 `AC-15`/`AC-16` (server-filtered by `warehouse_memberships.active_role`) | high |

## Section B — Drift findings (4-point checklist)

1. **Endpoint ↔ data-model *(core)*:** ✓ PASS — every operation reads/writes ≥1 entity in `data-model.md` (`users`, `accounts`, `sessions`, `warehouses`, `warehouse_memberships`, `zones`, `bins`) or static `guide.json` gated by `warehouse_memberships`; `warehouses.timezone` is absent from every request and response schema (`ADR-0003`).
2. **Error code ↔ repo error definition *(core)*:** ✓ PASS — `Error.code` enum matches all 11 canonical `APP_ERROR_CODES` in `src/shared/errors/index.ts:1-13` verbatim (`INSUFFICIENT_STOCK`, `LOCATION_FROZEN`, `TASK_ALREADY_CLAIMED`, `QUOTA_EXCEEDED`, `VALIDATION_ERROR`, `UNAUTHORIZED`, `FORBIDDEN`, `NOT_FOUND`, `CONFLICT`, `RATE_LIMITED`, `INTERNAL_ERROR`), with `details.reason` carrying neutral `module.error_name` snake_case sub-codes (matching repo precedent `docs/features/auth-warehouses-shell/contracts/openapi.yaml`).
3. **Validation ↔ constraint *(core)*:** ✓ PASS — `maxLength`, `minLength`, `pattern` (`^[A-Za-z0-9_-]{3,30}$`, `^[A-Z0-9]{2,8}$`), `enum`, and OpenAPI 3.1 nullability (`type: [string, "null"]`) align strictly with `data-model.md` `CHECK` and `VARCHAR` constraints.
4. **OpenAPI ↔ sequence *(supporting)*:** ✓ PASS — all 7 UI-driven flows (`US-01` through `US-06 & US-07`) and their `alt`/`else` error & authorization branches (`400`, `401`, `403`, `404`, `409`, `429`) map 1:1 to operations and responses. Purely client-side UI ergonomics (`AC-10` sidebar `localStorage`/scrolling, `AC-11` palette `scrollIntoView`, `AC-14` static CI parity check) have zero backend HTTP surface by design (`ADR-0002`, `ADR-0005`).

**Back-feed coverage cross-check:** `7/7` §4 user stories and `16/16` §5 acceptance criteria accounted for with `0` upstream spec or sequence gaps.

**Note on defaults & lint:** Error envelope follows the repo's established `APP_ERROR_CODES` + `details.reason` convention (deviation recorded per `docs/features/auth-warehouses-shell/contracts/openapi.yaml` and `src/shared/errors/index.ts`). Recommend running `spectral lint docs/features/ui-ux-overhaul-and-guide/contracts/openapi.yaml` if Spectral is installed in CI.
