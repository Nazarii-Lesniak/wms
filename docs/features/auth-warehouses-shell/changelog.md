# Changelog — auth-warehouses-shell

## auth-warehouses-shell — Multi-tenant Auth, Owned-Only Warehouses, 9-Role RBAC & Adaptive Workspace Shell

**What:** Added bilingual (`uk` default, `en`) authentication, isolated multi-tenant warehouse management, 9-role operational authorization, and an adaptive mobile-and-desktop workspace shell on `$0` Vercel + Neon infrastructure. Account Holders can sign up or sign in immediately via email/username + password or Google OAuth (with bidirectional unverified-email account isolation), create up to 1 Free `Custom Warehouse`, invite up to 5 `Seat`s via single-use expiring bearer links or rate-limited direct-add, switch per-warehouse active roles with an `Active Task/Cart Banner` safety slot, leave invited warehouses, and (for Owners only) permanently delete warehouses via verbatim `Danger Zone` confirmation.

**Why:** Establishes the tenant boundary (`warehouse_id`), 9-role operational authorization model, Free-tier quotas, and mobile/desktop navigation shell required before downstream warehouse modules (Step 3 Topology and Step 4 SKU Catalog) can be developed in parallel (`spec` §1–§2).
- Spec: [`docs/features/auth-warehouses-shell/spec.md`](spec.md)
- Architecture: [`docs/features/auth-warehouses-shell/sad.md`](sad.md)
- Review (`PASS`): [`docs/features/auth-warehouses-shell/_review/review-2026-12-09.md`](_review/review-2026-12-09.md)
- Key decisions:
  - [`ADR-0001`](adr/0001-use-hybrid-ssr-shell-with-client-interactive-islands.md) — Hybrid SSR shell with thin interactive Client Islands
  - [`ADR-0002`](adr/0002-disable-automatic-unverified-email-oauth-merging.md) — Bidirectional unverified-email OAuth isolation guard
  - [`ADR-0003`](adr/0003-scope-tenant-context-by-warehouse-url-path-and-db-active-role.md) — Tenant context scoped by URL `warehouseId` and DB-backed per-pair `active_role`
  - [`ADR-0004`](adr/0004-enforce-quotas-and-invitations-with-pg-row-locks.md) — PostgreSQL row-level locking (`FOR UPDATE`) for warehouse/seat quotas and single-use invites
  - [`ADR-0005`](adr/0005-use-postgresql-rate-limit-buckets-with-opportunistic-cleanup.md) — PostgreSQL fixed-window rate-limit buckets with opportunistic cleanup
  - [`ADR-0006`](adr/0006-isolate-auth-and-warehouses-with-ioc-active-work-port.md) — IoC `ActiveWorkProviderPort` decoupling shell banner from future inventory/task modules

**How to use:**
- **Auth & account entry:** `GET/POST /api/auth/[...all]` (Better Auth OAuth/session handlers; direct password/profile HTTP paths disabled in favor of rate-limited Server Actions) and UI routes `/[locale]/sign-in` (`SCR-01`), `/[locale]/sign-up` (`SCR-02`), and `/[locale]/account` (`SCR-09`).
- **Onboarding & invitations:** `/[locale]/onboarding` (`SCR-04` + `SCR-10` create dialog) and `/[locale]/invite/[token]` (`SCR-03` open bearer confirmation with language & redirect preservation).
- **Workspace shell, staff & settings:** `/[locale]/w/[warehouseId]` (`SCR-05` adaptive click-accordion sidebar + mobile drawer + scoped `Role Switcher` + `Active Task/Cart Banner`), `/[locale]/w/[warehouseId]/[module]` (`SCR-06` module placeholders), `/[locale]/w/[warehouseId]/staff` (`SCR-07` invitations, rate-limited direct-add, member role edits & removal), and `/[locale]/w/[warehouseId]/settings` (`SCR-08` metadata edits, voluntary Leave Warehouse, and Owner-only verbatim `Danger Zone` deletion).
- Full interface contract & examples: [`docs/features/auth-warehouses-shell/contracts/openapi.yaml`](contracts/openapi.yaml).

**Operational notes:**
- **Migrations (`0002`–`0008`):** Adds `migrations/0002_create_auth_core.up.sql`, `0003_create_auth_rate_limits.up.sql`, `0004_create_warehouses.up.sql`, `0005_create_warehouse_memberships.up.sql`, `0006_create_warehouse_invitations.up.sql`, `0007_add_users_last_visited_warehouse_fk.up.sql`, and `0008_add_role_clamped_notice_pending.up.sql` (and paired `.down.sql` rollbacks). Run `pnpm db:migrate` against PostgreSQL 18 / Neon before deploying.
- **Configuration / env vars:**
  - `DATABASE_URL` and `DATABASE_DRIVER` (`"pg"` or `"neon"`).
  - `BETTER_AUTH_SECRET` (mandatory in `NODE_ENV=production`, minimum 32 characters).
  - `NEXT_PUBLIC_APP_URL` (public base URL for Better Auth callbacks).
  - `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` (required to enable Google OAuth sign-in and account linking; disabled cleanly when omitted).
- **Rollback:** Revert the branch merge/deploy and step back migrations `0008` down to `0002` via `pnpm db:rollback` (paired `.down.sql` files).

**Verification summary (local, 2026-12-09):**
- `pnpm test:unit` — passed (`vitest run --project unit`: 18 files, 64 tests)
- `pnpm typecheck` — passed (`tsc --noEmit`: exit 0)
- `pnpm lint` — passed (`biome check .`: 151 files checked, 0 errors)
- `pnpm build` — passed (`next build` Next.js 16.5.0 Turbopack: 13 routes + Proxy)
- Deferred (no local `.env` / PostgreSQL 18 `DATABASE_URL` configured): `pnpm db:migrate`, `pnpm test:integration`, `pnpm test:e2e`, and live runtime AC spot-checks against PostgreSQL 18 — run in CI or staging with a provisioned database before merging.

**Acceptance criteria delivered:**
- `AC-01`–`AC-04`: Immediate email/username + password and Google OAuth entry without outbound email verification, localized error mapping, bidirectional unverified-email OAuth isolation, and safe single-use invite link redemption preserving locale and intent.
- `AC-05`–`AC-06`: Onboarding creation of up to 1 owned Free `Custom Warehouse` regardless of invited seats held elsewhere.
- `AC-07`–`AC-09`: 5-`Seat` Free quota locking active members + pending invites, rate-limited non-enumerating direct-add, admin/owner role guards, and one-shot `role_clamped_notice_pending` clamping notice.
- `AC-10`–`AC-11`: Deterministic per-`(user, warehouse)` `active_role` persistence, cross-tenant denial, and IoC `Active Task/Cart Banner` slot with resume/switch-back action.
- `AC-12`–`AC-14`: 100% desktop and `360px` mobile shell parity in `uk`/`en` with Light/Dark themes and localized skeletons, Owner-only verbatim `Danger Zone` deletion with displaced-member redirects, and non-owner voluntary warehouse leave.
