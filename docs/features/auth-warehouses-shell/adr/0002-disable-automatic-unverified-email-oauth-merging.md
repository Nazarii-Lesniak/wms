---
status: Accepted
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-12-08"
feature_size: "M"
ticket: "Step 2 — auth-warehouses-shell"
---

# 0002 — Disable Automatic Unverified-Email OAuth Merging and Enforce Bidirectional Collision Guard

- **Status:** Accepted
- **Date:** 2026-12-08
- **Deciders:** Nazarii Lesniak (Architect / Owner)

## Context

Because the `$0` hosting ceiling excludes a paid custom-domain SMTP service (`spec.md` §3), password registration grants immediate access without mandatory email verification (`AC-01`). Allowing Google OAuth to silently merge into an existing unverified password account would enable classic pre-hijacking (an attacker pre-registers a victim's email with a password, waits for the victim to sign in with Google, and retains password access to the victim's account). Conversely, allowing password registration to overwrite or duplicate a Google-owned email breaks identity isolation (`AC-03`).

## Decision drivers

- Zero unverified-email external sign-in merge incidents (`spec.md` §6.1, §7, `AC-03`).
- Instant email/username + password and Google sign-in without outbound email verification (`spec.md` §2, `AC-01`).
- Explicit, user-initiated Google linking or password setup inside authenticated Account Settings (`SCR-09`, `AC-12`).

## Considered options

1. **Disable automatic OAuth linking on unauthenticated sign-in (`accountLinking.enabled: false` in Better Auth) + bidirectional collision guard in Better Auth hooks; explicit linking/password setup strictly in authenticated `SCR-09`** — Reject Google sign-in when an unverified password account owns the email, reject password registration when a Google account owns the email with a clear prompt to use the original method, and permit explicit linking/password setup only inside authenticated `SCR-09`.
2. **In-flow interactive password-challenge modal during Google OAuth collision** — When Google sign-in collides with an existing password account, interrupt the OAuth callback with a temporary challenge token asking the user to enter their existing password before linking.
3. **Application-layer sign-in/sign-up orchestrator enforcing collision checks outside Better Auth hooks** — Keep Better Auth hooks minimal and perform pre-checks in custom Server Actions before delegating to Better Auth endpoints.

## Decision outcome

**Chosen:** Option 1. Enforcing the non-merge boundary directly in Better Auth configuration and hooks guarantees every entry point (including direct HTTP `/api/auth/*` callbacks) obeys the bidirectional collision invariant, avoids stateful temporary OAuth challenge tokens (Option 2), and prevents accidental bypasses that an outer application-layer-only check (Option 3) could miss. Legitimate users who want both methods link them explicitly after authenticating in `SCR-09`.

## Consequences

**Positive**
- Eliminates unverified-email OAuth pre-hijacking in both directions (`AC-03`).
- Preserves instant zero-email onboarding (`AC-01`) with clear localized recovery guidance.
- Keeps Better Auth `account` records cleanly auditable with explicit provider ownership.

**Negative**
- A user who previously signed up with email/password and later clicks "Sign in with Google" must first sign in with password and link Google in `SCR-09`.

**Neutral**
- When outbound email verification is added in a future paid tier, verified-email linking can be enabled selectively without breaking existing linked accounts.

## Links

- Spec: [[../spec.md]]
- SAD: [[../sad.md]] §4
- Related ADR: [[0005-use-postgresql-rate-limit-buckets-with-opportunistic-cleanup]]
