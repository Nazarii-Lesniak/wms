---
id: T11
title: "Build SCR-09 and SCR-10 localized and standalone Ukrainian recovery screens"
layer: "ui"
deps: ["T1", "T2", "T3", "T4"]
blocks: ["T13"]
acs: ["AC-12"]
files_hint: ["src/app/not-found.tsx", "src/app/global-error.tsx", "src/app/[locale]/not-found.tsx", "src/app/[locale]/error.tsx", "src/app/[locale]/[...rest]/page.tsx"]
owner: "Frontend Lead"
estimate: "S"
context_budget: "S"
status: "done"
step: "COMMIT"
---

# T11 — Build SCR-09 and SCR-10 localized and standalone Ukrainian recovery screens

## Place in the sequence

- **Blocked by:** T1, T2, T3, T4 · **Blocks:** T13 (verification suite) · **Wave:** 3 (parallel with T5, T9, T10).
- **Lane:** Own lane (`src/app/not-found.tsx`, `src/app/global-error.tsx`, `src/app/[locale]/not-found.tsx`, `src/app/[locale]/error.tsx`, `src/app/[locale]/[...rest]/page.tsx`).

## Why (user story)

> **As a** Public Visitor or Account Holder
> **I want** localized Ukrainian or English recovery screens for missing addresses and unexpected failures, with clear next-step navigation and zero technical internals exposed
> **So that** I never hit a raw English crash screen, lose my way, or see sensitive system details.
>
> — `spec.md §4, US-06, verbatim` · full text: [spec.md](../spec.md)

This task implements localized `uk`/`en` and standalone Ukrainian root missing-page (`SCR-09`) and unexpected-error (`SCR-10`) recovery boundaries without leaking internals.

## Inlined context

> `SCR-09`: `src/app/[locale]/[...rest]/page.tsx` calls `notFound()` so unknown routes under `/uk/*` and `/en/*` render `src/app/[locale]/not-found.tsx`; invalid locale prefixes hit standalone Ukrainian `src/app/not-found.tsx` (`<html><body>` + `./globals.css`, direct HTTP 404). `SCR-10`: `src/app/[locale]/error.tsx` and standalone Ukrainian `src/app/global-error.tsx` render generic copy, optional opaque `error.digest` (omitted when absent), `Retry` (`reset()`), and `Return home` (`/`). Never render `error.message`, stack traces, SQL, or UUIDs.
>
> — `screens.md §SCR-09/10 & ADR-0003, abridged` · full text: [screens.md](../screens.md)

**Fallback:** insufficient or contradicted by the code → read [spec.md](../spec.md) · [screens.md](../screens.md) · [ADR-0003](../adr/0003-proxy-noindex-headers-and-direct-invalid-locale-404.md) and follow it. Do not guess.

## Data delta

No DB changes.

## API contract

Internal — no API surface. Recovery pages execute zero session or DB lookups.

## Acceptance criteria

### AC-12 — error

> **Given** a `Public Visitor` or `Account Holder` navigates to a non-existent address (including an invalid locale prefix) or encounters an unexpected runtime failure (including a root-shell failure outside the locale layout)
> **When** the system handles the failure
> **Then** the system responds directly with a localized recovery screen without redirecting invalid locales first, renders Ukrainian or English copy (defaulting cleanly to standalone Ukrainian when no valid locale applies or inside root-level failure recovery), displays clear recovery actions (retry where applicable and return home — which routes authenticated actors back into their workspace with zero extra checks on the recovery page), optionally displays only a short opaque support reference code when available, and never displays raw error messages, stack traces, internal identifiers, or database details.
>
> — `spec.md §5, AC-12, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Create `src/app/[locale]/[...rest]/page.tsx` calling `notFound()`.
- [ ] Create `src/app/[locale]/not-found.tsx` (`uk`/`en` `next-intl` copy, static `RackLoopLogo`, `StatusBadge` `404`, `Return home` → `/`).
- [ ] Create `src/app/[locale]/error.tsx` (`"use client"`, `uk`/`en` copy, `ErrorAlert`, optional opaque `error.digest`, `Retry` → `reset()`, `Return home` → `/`).
- [ ] Create standalone Ukrainian `src/app/not-found.tsx` and `src/app/global-error.tsx` (`<html><body>` + `import "./globals.css"`, static `RackLoopLogo`, zero `NextIntlClientProvider` dependency).

## Edge cases

| Case | Behaviour |
|---|---|
| `error.digest` is `undefined` | Reference-code line is omitted cleanly (never renders `"undefined"`). |
| Raw `Error("SELECT * FROM secret")` thrown | Message never appears in DOM; only generic localized copy + optional opaque `digest`. |
| Invalid locale `/fr/pricing` | Standalone Ukrainian 404 renders directly without redirecting first. |

## Definition of Done

- [ ] All 5 recovery files exist, leak 0 internal error details, and perform 0 session/DB queries
- [ ] Standalone root files import `./globals.css` and render `<html><body>` cleanly
- [ ] `pnpm typecheck` + `pnpm lint` clean
