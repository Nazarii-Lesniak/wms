---
id: T6
title: "Overhaul public pages, 1-step pricing modal, and compact skeleton-free auth screens"
layer: "ui"
deps: ["T2", "T3"]
blocks: ["T12"]
acs: ["AC-01", "AC-02", "AC-03", "AC-04"]
files_hint:
  - "src/shared/ui/auth-card.tsx"
  - "src/shared/ui/public-header.tsx"
  - "src/shared/ui/simulated-upgrade-dialog.tsx"
  - "src/app/[locale]/page.tsx"
  - "src/app/[locale]/features/page.tsx"
  - "src/app/[locale]/pricing/page.tsx"
  - "src/app/[locale]/(auth)/sign-in/loading.tsx"
  - "src/app/[locale]/(auth)/sign-up/loading.tsx"
  - "src/modules/auth/presentation/sign-in-form.tsx"
  - "src/modules/auth/presentation/sign-up-form.tsx"
  - "messages/uk/auth.json"
  - "messages/en/auth.json"
  - "messages/uk/public.json"
  - "messages/en/public.json"
owner: "Nazarii Lesniak"
estimate: "M"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T6 — Overhaul public pages, 1-step pricing modal, and compact skeleton-free auth screens

## Place in the sequence

- **Blocked by:** T2 (3-field auth backend), T3 (Shared UI primitives) · **Blocks:** T12 (E2E & CI gate) · **Wave:** 2 (parallel with T4 and T5).
- **Lane:** Own lane (`SCR-01`–`SCR-05` public & auth UI).

## Why (user story)

> **As a** Public Visitor or Account Holder
> **I want** uncluttered public landing, product overview, and pricing pages with deduplicated calls-to-action, consistent hover effects and smooth transitions on interactive elements, and a single-step simulated upgrade dialog (with a vertically centered alert icon, no redundant cancel button, and one full-width primary action)
> **So that** exploring product capabilities, comparing plans, and starting a free account feels clear, honest, and aligned with modern SaaS conventions.
>
> — `spec.md §4, US-02, verbatim` · full text: [spec.md](../spec.md)

This task implements `SCR-01` through `SCR-05` from `screens.md`: deduplicated public CTAs, 1-step `SimulatedUpgradeDialog`, compact `AuthCard` with back-arrow, localized auth placeholders, 3-field `SignUpForm`, and removal of `(auth)` `loading.tsx` skeletons.

## Inlined context

> `SCR-01`–`SCR-03`: `PublicHeader` retains `Sign in` + `Start for free` for guests (single workspace entry for signed-in); Landing hero pairs `Start for free` + `Explore features`; bottom band has single `Start for free`; `SimulatedUpgradeDialog` is 1-step (centered `ErrorAlert` icon, no `Cancel`, `>= 44 px` `X`, `w-full` primary CTA). `SCR-04`/`SCR-05`: ~20% tighter desktop `AuthCard`, left back-arrow next to logo -> `SCR-01`, localized placeholders, strictly 3 fields on `SCR-05`, remove `(auth)/{sign-in,sign-up}/loading.tsx` (`ADR-0002`).
>
> — `screens.md §Screens, SCR-01..SCR-05, abridged` · full text: [screens.md](../screens.md)

> **Hard rule:** `CLS <= 0.1` across auth locale switching (`uk`/`en`) and public pages; honor `prefers-reduced-motion` on all hover/transition polish; never mutate Free-tier quotas from the pricing preview dialog.
>
> — `spec.md §6 & §3 Non-goals, abridged` · full text: [spec.md](../spec.md)

**Fallback:** insufficient or contradicted by the code -> read [screens.md](../screens.md), [spec.md](../spec.md), [ADR-0002](../adr/0002-use-hybrid-app-router-embedded-account-and-local-sidebar-state.md).

## Data delta

No DB changes.

## API contract

- Calls `signUpWithPassword` (`email`, `password`, `confirm_password`), `signInWithCredentials`, and `getPublicEntryContext` (`SCR-01`–`SCR-05`).

— `contracts/openapi.yaml, signUpWithPassword / signInWithCredentials / getPublicEntryContext, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

### AC-01 — happy

> **Given** a `Public Visitor` opens the sign-in or registration screen in Ukrainian (`uk`) or English (`en`)
> **When** the visitor views the form, switches interface language, clicks the back-to-home arrow, or registers with email, password, and matching password confirmation
> **Then** a left-arrow icon sits to the left of the `RackLoop` logo with a clear hover effect and returns the visitor to the public landing page, the form container renders approximately 20% more compactly in width and vertical padding on desktop than the prior full-width card (while remaining full-width with comfortable padding on mobile viewports), every input displays a localized sample placeholder appropriate to the active language, registration collects strictly three fields (email, password, and password confirmation) and automatically generates a unique username (normalized from the email prefix to lowercase letters, digits, and underscores within 3–30 characters, falling back to `user` when empty, with a numeric suffix on collision) and an initial display name from that sanitized prefix up to 32 characters (both editable exclusively inside Account Settings), sign-in continues accepting email or username case-insensitively alongside Google sign-in, and switching between Ukrainian and English on the sign-in or registration screen updates the screen cleanly without flashing an unaligned loading skeleton or breaking layout continuity (unsaved typed inputs may reset on locale navigation).
>
> — `spec.md §5, AC-01, verbatim` · full text: [spec.md](../spec.md)

### AC-04 — happy

> **Given** a `Public Visitor` or `Account Holder` visits the public landing page, public product overview page, or public pricing page in Ukrainian or English
> **When** the actor inspects navigation actions, hovers interactive elements, or opens the simulated paid-plan upgrade dialog on the pricing page
> **Then** the public header retains `Sign in` and `Start for free` for guests (and shows a single workspace entry action for already-signed-in `Account Holder`s without repeating guest registration links), the landing page hero pairs `Start for free` with `Explore features` instead of repeating a second registration button, the bottom conversion band on the landing page displays a single primary `Start for free` call-to-action, interactive buttons, links, cards, and controls across public screens display clear hover feedback and smooth transitions (honoring reduced-motion preferences), and the pricing upgrade preview opens a single-step dialog (with the second confirmation step and redundant `Cancel` button removed) featuring a vertically centered information alert icon, a close button, and a full-width primary action navigating guests to free account creation (or signed-in `Account Holder`s to their active workspace, or to onboarding if they hold zero warehouses) while preserving the honest no-charge preview disclosure and never mutating enforced Free-tier quotas.
>
> — `spec.md §5, AC-04, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Tighten `src/shared/ui/auth-card.tsx` (~20% more compact desktop max-width/padding) and add left back-arrow icon next to `RackLoopLogo` with hover feedback linking to `/${locale}`
- [ ] Delete `src/app/[locale]/(auth)/sign-in/loading.tsx` and `src/app/[locale]/(auth)/sign-up/loading.tsx`
- [ ] Update `SignUpForm` to strictly 3 fields (`email`, `password`, `confirmPassword`) with localized placeholders; add localized placeholders to `SignInForm` and update `messages/{uk,en}/auth.json`
- [ ] Deduplicate CTAs in `src/app/[locale]/page.tsx` (`Start for free` + `Explore features` hero; single `Start for free` bottom band) and add reduced-motion-safe hover/transition polish across `page.tsx`, `features/page.tsx`, `pricing/page.tsx`, and `PublicHeader`
- [ ] Simplify `src/shared/ui/simulated-upgrade-dialog.tsx` to 1-step modal (remove step 2 & `Cancel`, `w-full` primary CTA routing guest -> `/sign-up`, signed-in with warehouses -> workspace, 0-warehouse -> `/onboarding`, `>= 44 px` `X` close)
- [ ] Update unit/component tests (`page.test.ts`, `pricing/page.test.ts`, `public-header.test.ts`)

## Edge cases

| Case | Behaviour |
|---|---|
| Signed-in `Account Holder` with 0 warehouses clicks full-width CTA in `SimulatedUpgradeDialog` | Navigates to `/{locale}/onboarding` without mutating quotas |
| User switches `uk` <-> `en` on `/sign-in` or `/sign-up` | Renders localized screen cleanly with zero top-aligned skeleton flash |

## Definition of Done

- [ ] `SCR-01`–`SCR-05` unit/component tests and `messages-parity.test.ts` pass
- [ ] `pnpm typecheck` and `pnpm lint` clean
