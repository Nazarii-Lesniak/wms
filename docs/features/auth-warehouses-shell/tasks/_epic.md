# Epic — auth-warehouses-shell

> **Spec:** [spec.md](../spec.md) · **Design:** [sad.md](../sad.md) · **Data model:** [data-model.md](../data-model.md) · **API:** [openapi.yaml](../contracts/openapi.yaml) · **Screens:** [screens.md](../screens.md) · **ADRs:** [adr/](../adr/)

## Goal

Ship the bilingual (`uk` default, `en`) multi-tenant authentication, warehouse-membership, 9-role operational RBAC, owned-only Free-tier quota (`≤ 1` owned `Custom Warehouse`, `≤ 5` `Seat`s including unexpired `Pending Invitation`s), and 100% mobile-and-desktop adaptive workspace shell foundation (`SCR-01`–`SCR-10`). Delivering this epic establishes the tenant and role trust boundary that unlocks parallel Wave 3 development of `topology` (Step 3) and `catalog` (Step 4).

## Scope

- **In:** `migration` (6 paired SQL migrations promoted to live `migrations/` + Drizzle schemas), `domain` / `infra` / `app` / `ports` / `ui` across `src/modules/auth`, `src/modules/warehouses`, `src/shared/errors`, `src/shared/ui` (13 shared primitives registered in `docs/design-system.md`), `messages/{uk,en}.json`, `src/proxy.ts`, thin `src/app/` routes, and PostgreSQL 18 concurrency + Playwright desktop/360 px mobile E2E tests.
- **Out:** Mandatory signup email verification & outbound SMTP (`$0` ceiling), pre-seeded `Sandbox Warehouse` dataset & reset seeder (Step 9), live payment processing & Pricing comparison page (Step 10), custom dynamic RBAC matrix builders, and live task-queue / virtual-cart mutations (Steps 5–7; Step 2 ships `ActiveWorkProviderPort` with a no-op default).

## Task map

```mermaid
flowchart LR
    T1["T1 auth migrations"] --> T2["T2 warehouses migrations"]
    T1 --> T6["T6 auth infra & Better Auth"]
    T3["T3 auth domain & errors"] --> T6
    T4["T4 warehouses domain & port"] --> T8["T8 warehouses repos"]
    T2 --> T8
    T5["T5 uk/en copy & theme tokens"] --> T11["T11 13 shared UI primitives"]
    T6 --> T7["T7 auth use cases & facade"]
    T7 --> T9["T9 warehouse lifecycle & context"]
    T7 --> T10["T10 staff & invitations app"]
    T7 --> T12["T12 auth route, proxy & SCR-01/02/09"]
    T8 --> T9
    T8 --> T10
    T11 --> T12
    T11 --> T13["T13 SCR-03/04/10"]
    T11 --> T14["T14 SCR-05/06 shell"]
    T11 --> T15["T15 SCR-07/08 staff & settings"]
    T9 --> T13
    T10 --> T13
    T9 --> T14
    T13 --> T14
    T9 --> T15
    T10 --> T15
    T14 --> T15
    T12 --> T16["T16 concurrency & E2E tests"]
    T13 --> T16
    T14 --> T16
    T15 --> T16
```

## Tasks

See [tracker.md](./tracker.md) for status. Machine contract: [tasks.json](../tasks.json).

| # | Task | Layer | Blocked by | DoD (short) |
|---|---|---|---|---|
| T1 | [Promote auth core and rate-limit SQL migrations and Drizzle auth schema](./t01-promote-auth-migrations.md) | migration | — | Migrations `0002`–`0003` apply/rollback cleanly and match `src/shared/db/schema/auth.ts` |
| T2 | [Promote warehouses, memberships, invitations, and FK SQL migrations and Drizzle schema](./t02-promote-warehouses-migrations.md) | migration | T1 | Migrations `0004`–`0007` apply/rollback cleanly and export full Drizzle schema |
| T3 | [Implement auth domain invariants, rate-limit policy, and extend APP_ERROR_CODES](./t03-auth-domain-invariants-and-error-codes.md) | domain | — | Unit tests pass for auth validation, auto-username, collision guard, and new error codes |
| T4 | [Implement 9-role hierarchy, quota/owner/last-admin invariants, and ActiveWorkProviderPort](./t04-warehouses-domain-roles-quotas-and-port.md) | domain | — | Unit tests pass for 9 roles, clamping, quotas, owner/last-admin guards, and IoC port |
| T5 | [Populate approved uk/en microcopy catalogs and Light/Dark @theme tokens](./t05-bilingual-microcopy-and-theme-tokens.md) | ui | — | `uk`/`en` catalogs pass 100% key-parity test and match approved `screens.md` copy |
| T6 | [Install Better Auth 1.7+, wire Drizzle adapter, bidirectional collision hooks, and PG rate-limit repo](./t06-auth-better-auth-and-rate-limit-infra.md) | infra | T1, T3 | Better Auth configured with `accountLinking: false` and rate-limit repo integration tests pass |
| T7 | [Implement auth use cases and public auth facade](./t07-auth-use-cases-and-public-facade.md) | app | T6 | Unit tests pass for all auth use cases and `src/modules/auth/index.ts` exports clean facade |
| T8 | [Implement Drizzle repositories for warehouses, memberships, and invitations with SELECT FOR UPDATE](./t08-warehouses-row-locked-repositories.md) | infra | T2, T4 | PG 18 repo integration tests pass for row locks, dynamic expiry, cascade delete, and pagination |
| T9 | [Implement warehouse lifecycle, shell context, and active-role switch use cases](./t09-warehouses-core-context-and-lifecycle-use-cases.md) | app | T7, T8 | Unit tests pass for create/update/delete/leave, clamping, banner, and landing order |
| T10 | [Implement staff management, rate-limited direct-add, and single-use invitation use cases](./t10-warehouses-staff-and-invitations-use-cases.md) | app | T7, T8 | Unit tests pass for 5-`Seat` cap, direct-add rate limit/uniform error, and single-use invites |
| T11 | [Build 13 shared UI primitives in src/shared/ui and register them in docs/design-system.md](./t11-shared-ui-primitives-and-design-system.md) | ui | T5 | All 13 primitives built, unit-tested, and registered in `docs/design-system.md` |
| T12 | [Wire Better Auth HTTP route, src/proxy.ts guards, auth Server Actions, and SCR-01/SCR-02/SCR-09](./t12-auth-route-handler-proxy-and-screens.md) | ports | T7, T11 | `/api/auth/[...all]`, `src/proxy.ts`, and `SCR-01`/`SCR-02`/`SCR-09` match `screens.md` with unit tests green |
| T13 | [Build SCR-03 (Invite Redemption), SCR-04 (Onboarding), and SCR-10 (Create Warehouse Dialog)](./t13-invite-redemption-and-onboarding-screens.md) | ui | T9, T10, T11 | `SCR-03`/`SCR-04`/`SCR-10` implement all states; `SCR-03` never auto-redeems on GET |
| T14 | [Build SCR-05 (Adaptive Workspace Shell & Overview) and SCR-06 (Upcoming Module Placeholders)](./t14-adaptive-workspace-shell-and-overview.md) | ui | T9, T11, T13 | `SCR-05`/`SCR-06` deliver adaptive desktop/mobile shell, `Role Switcher`, and banner slot |
| T15 | [Build SCR-07 (Staff & Invitations Management) and SCR-08 (Warehouse Settings, Danger Zone, Leave)](./t15-staff-invitations-and-warehouse-settings-screens.md) | ui | T9, T10, T11, T14 | `SCR-07`/`SCR-08` deliver staff tables/cards, copyable invites, verbatim `Danger Zone`, and Leave |
| T16 | [Add PostgreSQL 18 concurrency/security integration tests and desktop + 360px mobile Playwright E2E suite](./t16-concurrency-integration-and-mobile-desktop-e2e.md) | tests | T12, T13, T14, T15 | `test:integration`, `test:e2e` (desktop + 360 px `uk`/`en`), `test:unit`, `typecheck`, `lint`, `build` all green |

## Risks / Hard rules

- **Zero `use cache` on tenant/auth reads (`AGENTS.md`, `ADR-0001`, `ADR-0003`):** Every authenticated and `warehouseId`-scoped read verifies live session, membership, and role grants in PostgreSQL.
- **Zero `drizzle-orm/neon-http` & zero external HTTP inside `withTransaction()` (`docs/adr/0003`, `ADR-0004`):** Use pooled WebSocket/TCP `withTransaction()` with deterministic parent-first `SELECT ... FOR UPDATE` lock order (`users` -> `warehouses`).
- **Bidirectional unverified-email vs. Google collision isolation (`AC-03`, `ADR-0002`):** `accountLinking.enabled: false` on unauthenticated login; explicit linking only inside authenticated `SCR-09`.
- **Zero background DB polling or cleanup crons (`spec.md` §6, `ADR-0005`):** Preserve Neon Free's 5-minute scale-to-zero; expire invitations dynamically on query and purge `auth_rate_limits` opportunistically on write.
- **Mobile & desktop parity (`spec.md` §6, `docs/design-system.md`):** `0 px` horizontal overflow at `360 px` viewport in both `uk` and `en`, `CLS <= 0.1`, `>= 44px` touch targets, zero hover-only actions.
- **TypeScript 7 + Biome 2 only (`AGENTS.md`):** Never add ESLint or inspect `response.statusText` (use numeric `response.status`).
