---
status: Accepted
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-12-29"
feature_size: "L"
ticket: "roadmap-step-13"
---

# 0002 — Use hybrid App Router with embedded workspace Account Settings, localStorage sidebar state, and skeleton-free auth locale switching

- **Status:** Accepted
- **Date:** 2026-12-29
- **Deciders:** Nazarii Lesniak (Owner / Tech Lead), Antigravity Architect

## Context

Account Settings currently renders outside `/w/[warehouseId]/` in a standalone card, the workspace sidebar scrolls together with page content and resets all navigation groups to expanded on every reload, and switching between `uk` and `en` on `/sign-in` and `/sign-up` flashes a top-aligned `PageSkeleton` (`loading.tsx`) that breaks layout continuity. We need a unified UI-architecture strategy for the `web-frontend` surface covering settings routing, Google OAuth callbacks, sidebar persistence, and auth locale transitions.

## Decision drivers

- Layout stability `CLS <= 0.1` across auth language switching, workspace shell, and settings (`spec.md` §6).
- Zero extra database or network queries on shell navigation and `<= 250 ms` read p95 (`spec.md` §6).
- Safe Google OAuth account-linking callbacks preserving failure messages across redirects without open-redirect vulnerabilities (`spec.md` §6.1, `AC-05`, `AC-06`).
- Reuse of `src/shared/ui/*` primitives and `responsive-both` mobile/desktop parity (`docs/design-system.md`).

## Considered options

1. **Hybrid App Router: embed Account Settings at `/[locale]/w/[warehouseId]/account` (with deterministic `/[locale]/account` redirect + 0-warehouse standalone fallback), persist sidebar state in `localStorage`, and remove `(auth)` `loading.tsx` skeletons** — Server Components resolve warehouse context and pass validated same-origin OAuth `callbackURL`/`errorCallbackURL`; client shell persists collapsed/width/group state locally (default all groups collapsed + active-route auto-expand); auth pages match public pages by omitting top-aligned `loading.tsx`.
2. **Persist sidebar state in PostgreSQL (`user_ui_preferences` table)** — Sync sidebar width and expanded groups across devices via database writes on every toggle.
3. **Keep `/[locale]/account` outside `/w/[warehouseId]/` with a duplicated workspace shell wrapper** — Avoid changing `/account` URLs or Google linking callbacks by re-fetching warehouse shell context inside a separate route tree.

## Decision outcome

**Chosen:** Option 1. Embedding Account Settings inside `/[locale]/w/[warehouseId]/account` reuses the existing workspace layout and `WorkspaceShellClient` without duplication, deterministic `/[locale]/account` resolution (`last active -> owned Custom -> first active Seat -> Sandbox -> standalone fallback`) protects zero-warehouse users from redirect loops, `localStorage` avoids Neon Free DB write churn on sidebar clicks, and removing `(auth)` `loading.tsx` eliminates the skeleton flash on locale switches.

## Consequences

**Positive**
- Single workspace layout tree renders both operational pages and Account Settings with immediate sidebar footer name refresh via layout revalidation.
- Zero database writes or Neon CU-hour overhead for sidebar collapse/resize/group state.
- Auth locale transitions match public pages (`/` / `/features` / `/pricing`) with no unaligned skeleton flash.

**Negative**
- Sidebar collapsed/width/group state is browser-local and does not sync across different physical devices.
- Google OAuth `link-social` callback URLs must be validated server-side against an allowlist of in-app paths (`/[locale]/w/[warehouseId]/account` or `/[locale]/account`) to prevent open redirects.

**Neutral**
- Hydrating `localStorage` sidebar preferences requires an SSR-safe mount/effect boundary to avoid React hydration mismatches.

## Links

- Spec: [[../spec.md]]
- SAD: [[../sad.md]] §4
- Related ADR: [[0001-co-locate-backend-and-web-frontend-in-nextjs-monolith]]
