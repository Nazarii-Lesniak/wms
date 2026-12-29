---
status: Accepted
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-12-29"
feature_size: "L"
ticket: "roadmap-step-13"
---

# 0004 — Generate deterministic collision-retried usernames before Better Auth credential sign-up

- **Status:** Accepted
- **Date:** 2026-12-29
- **Deciders:** Nazarii Lesniak (Owner / Tech Lead), Antigravity Architect

## Context

Registration is being streamlined to strictly three inputs (`Email`, `Password`, `Confirm Password`), moving `username` and `displayName` editing exclusively into Account Settings (`AC-01`). However, `src/modules/auth/infrastructure/better-auth.ts:117` uses `rawUsername ? "credential" : "google"` inside `databaseHooks.user.create.before` to distinguish password sign-ups from Google OAuth sign-ups and enforce bidirectional unverified-email identity isolation (`AC-03`). Passing an empty `username` to Better Auth would misclassify credential registrations as Google accounts.

## Decision drivers

- Bidirectional unverified-email identity isolation between password and Google sign-in (`spec.md` §6.1, `AC-03`).
- Collision-free automatic username normalized from the email prefix (lowercase letters, digits, underscores, 3–30 chars, fallback `user`, numeric suffix on collision) and initial `displayName` (`<= 32` chars) (`AC-01`).
- Minimal coupling to Better Auth internal hook mechanics and clean concurrent signup handling (`spec.md` §6.1).

## Considered options

1. **Generate a deterministic collision-retried username inside `signUpWithPassword` *before* calling Better Auth** — Normalize the email prefix, check availability, append `_2`, `_3`, … on collision (with retry on unique-constraint race), derive initial `displayName` from the sanitized prefix (`<= 32` chars), and pass both into Better Auth so `rawUsername` is always truthy for credential sign-ups.
2. **Generate a random 4-character suffix username before calling Better Auth** — Reuse the existing OAuth random username generator (`${prefix}_${random4}`) for credential sign-ups as well.
3. **Rewrite Better Auth `databaseHooks.user.create.before` with an explicit internal provider flag** — Pass empty `username` from the form and generate the username inside the Better Auth hook.

## Decision outcome

**Chosen:** Option 1. Running deterministic collision-retried username generation in the `auth` application layer prior to Better Auth guarantees readable usernames matching `AC-01`, keeps `rawUsername` truthy so Better Auth's identity-isolation hook works unchanged, and handles concurrent prefix collisions cleanly via bounded retries against the database uniqueness constraint.

## Consequences

**Positive**
- Preserves bidirectional Google/credential email isolation without altering Better Auth's hook contract.
- First user with a clean email prefix gets a human-readable `@username` without random noise; collisions resolve deterministically (`_2`, `_3`, …).
- Password confirmation is validated transiently in Zod/application layer and never persisted.

**Negative**
- Concurrent registrations sharing the exact same email prefix may incur 1–2 retry iterations on unique-constraint conflict before succeeding.

**Neutral**
- `SignInForm` continues accepting email or `@username` case-insensitively; users can change their auto-generated username and display name at any time in Account Settings.

## Links

- Spec: [[../spec.md]]
- SAD: [[../sad.md]] §4
- Related ADR: [[0002-use-hybrid-app-router-embedded-account-and-local-sidebar-state]]
