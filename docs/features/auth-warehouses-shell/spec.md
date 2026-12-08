---
status: Draft
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-12-08"
feature_size: "M"
---

# Spec — auth-warehouses-shell

> **Glossary:** [CONTEXT](../../../CONTEXT.md)
> **Reference module / docs / channels used:** `docs/idea-brief.md` (§2–§7), `docs/roadmap.md` (Step 2), `docs/architecture-map.md`, `docs/design-system.md`, `docs/raw-draft.md` (§3–§4, §6, §8.2–§8.3).

## 1. Context

Small manual-rack warehouse teams and solo technical evaluators need a single, secure, bilingual (`uk` default, `en`) workspace foundation where multiple warehouses remain strictly isolated, staff access follows clear operational boundaries across 9 fixed warehouse roles, and every administrative or floor control works identically on a phone and a desktop screen (`docs/idea-brief.md` §2–§3). Without this foundation, downstream warehouse modules (topology, SKU catalog, inventory ledger, inbound, outbound, and audit) have no tenant boundary, no role authorization model, and no ergonomic navigation shell.

Now is the right time because the project skeleton and foundational engineering contracts are shipped (Step 1 in `docs/roadmap.md`), and Step 2 (`auth-warehouses-shell`) is the prerequisite that unlocks parallel development of warehouse topology (Step 3) and SKU catalog (Step 4) in Wave 3.

The committed approach is to build a strict tenant-isolated authentication, warehouse-membership, and adaptive bilingual (`uk` default, `en`) workspace shell reusing the settled zero-budget multi-tenant direction (`docs/idea-brief.md` §5, §7): instant email/username-and-password and Google sign-in without mandatory outbound email verification (explicitly guarding against unverified-email external sign-in pre-hijacking), owned-only Free-tier quotas (1 `Custom Warehouse` per `Account Holder`, up to 5 `Seat`s counting active members plus single-use expiring `Pending Invitation`s), 9 fixed operational roles plus a distinct `Warehouse Owner` flag with per-warehouse scoped `Role Switcher` and a reserved `Active Task/Cart Banner` slot, Owner-only verbatim `Danger Zone` deletion, and 100% mobile/desktop parity via a click-accordion sidebar and dedicated mobile navigation drawer.

Traceability:
- Confirmed product constraints, zero-budget limits, and rejected enterprise scope are inherited from `docs/idea-brief.md` §5–§7 and `docs/raw-draft.md` §3–§4, §6, §8.2–§8.3.
- Concrete stack, module boundaries, database transaction rules, and visual design tokens are deferred to `design` and governed by `docs/architecture-map.md` and `docs/design-system.md`.
- Failure-mode review (`devils-advocate`, Step 3) identified 8 security and UX vectors—unverified-email pre-hijacking, invite-link multi-redemption, direct-add enumeration, stale active-role retention, mid-session deletion handling, multi-tab cross-tenant bleed, auth/invite/locale redirect deadlocks, and mobile Ukrainian copy overflow—all incorporated into §5, §6.1, and §8.

## 2. Goals

- **Zero-friction, safe multi-method entry:** Allow an `Account Holder` to register, sign in, and create or join a `Custom Warehouse` in Ukrainian (`uk`, default) or English (`en`) without outbound email friction, while preventing unverified-email account takeover and auth/invite redirect deadlocks.
- **Strict multi-tenant & 9-role operational isolation:** Guarantee that every workspace screen and action enforces per-warehouse membership, owned-only Free-tier quotas, and live role verification across all 9 fixed operational roles plus `Warehouse Owner` safeguards.
- **Full mobile-and-desktop shell ergonomics:** Deliver an adaptive workspace shell (click-accordion sidebar with collapsed icon-rail popovers and desktop resize, dedicated mobile navigation drawer, Light/Dark themes, `uk`/`en` switch, scoped `Role Switcher`, and non-overlapping `Active Task/Cart Banner` slot) that achieves 100% functional parity on phones and desktops without horizontal overflow or layout shift.

## 3. Non-goals

- **Mandatory signup email verification & outbound transactional email:** Excluded because the strict zero-budget hosting ceiling rules out a paid custom domain required to email external users (`docs/idea-brief.md` §5–§6); staff onboarding uses copyable `Pending Invitation` links and direct-add instead.
- **Pre-seeded Sandbox Warehouse dataset & 1-click reset seeder:** Deferred to Step 9 (`docs/roadmap.md`) once real inbound, outbound, and inventory tables exist; Step 2 only reserves the clean onboarding entry and Sandbox-compatible shell/switcher boundaries.
- **Live payment processing & paid-plan billing webhooks:** Excluded from MVP (`docs/idea-brief.md` §5); the Free vs. Paid comparison page and simulated upgrade flow belong to Step 10, while Step 2 exposes account settings links and enforces Free-tier quotas.
- **Custom dynamic RBAC matrix builders & per-warehouse separate databases:** Rejected in `docs/idea-brief.md` §5 in favor of the 9 fixed operational roles and single-database strict tenant isolation.
- **Live task-queue execution & virtual cart mutations:** Owned by Steps 5–7; Step 2 defines and renders the `Active Task/Cart Banner` shell slot using a read-only active-state contract returning empty until those modules connect.

## 4. User stories

### US-01: Register and sign in securely
**As an** Account Holder
**I want** to register or sign in using email or username and password, or Google sign-in, without mandatory email confirmation while preserving my chosen language (`uk` or `en`) and any `Pending Invitation` link
**So that** I reach my workspace immediately with clear localized feedback and zero redirect loops.

### US-02: Create first Custom Warehouse from onboarding
**As an** Account Holder
**I want** to create my first `Custom Warehouse` from a clean onboarding screen within the Free-tier cap of 1 owned `Custom Warehouse`
**So that** I have an isolated tenant workspace ready to configure.

### US-03: Manage staff seats and 9-role grants
**As a** System Administrator
**I want** to invite staff via single-use expiring `Pending Invitation` links, directly add existing `Account Holder`s by email or username, revoke pending invitations, and assign or revoke any of the 9 fixed operational roles within the 5-`Seat` Free quota
**So that** my warehouse team operates under strict least-privilege boundaries.

### US-04: Switch active role and monitor active work
**As a** Warehouse Owner (or an invited member holding any of `Warehouse Manager / Supervisor`, `WMS Operator / Dispatcher`, `Receiver`, `Picker / Storekeeper`, `Checker`, `Packer`, `Loader / Shipper`, `Inventory Auditor`)
**I want** to switch my active operational role via the per-warehouse `Role Switcher` and see a persistent `Active Task/Cart Banner` if I switch away from an in-progress task or non-empty virtual cart
**So that** I can perform or evaluate multiple operational duties safely without losing track of active floor work.

### US-05: Navigate adaptive mobile and desktop shell
**As an** Account Holder
**I want** an adaptive bilingual workspace shell with a collapsible and resizable click-accordion sidebar on desktop, a full navigation drawer on mobile, Light and Dark themes, `uk` and `en` language switching, bottom-left account controls (profile, logout, plan limits link), and layout-matched loading skeletons
**So that** every operational and administrative control works identically on a phone and a desktop screen.

### US-06: Permanently delete Custom Warehouse in Danger Zone
**As a** Warehouse Owner
**I want** to permanently delete my `Custom Warehouse` inside a dedicated `Danger Zone` after reading an irreversibility warning and typing the warehouse name verbatim
**So that** accidental deletion is prevented while intentional cleanup immediately frees my Free-tier warehouse quota and safely routes displaced members.

### US-07: Leave an invited Custom Warehouse
**As an** Account Holder
**I want** to voluntarily leave a `Custom Warehouse` where I hold an invited non-owner `Seat`
**So that** I release my seat and never remain trapped in an external or unwanted workspace.

## 5. Acceptance criteria

### AC-01 (US-01) — happy path
**Given** an unauthenticated visitor on the sign-in or registration screen in either Ukrainian (`uk`) or English (`en`)
**When** the visitor registers with mandatory email, username (3 to 30 letters, digits, underscores, or hyphens, unique case-insensitively), display name, and password (at least 8 characters), or signs in case-insensitively with email or username and password, or completes Google sign-in (which automatically generates a unique editable username)
**Then** the system grants immediate authenticated access without requiring email confirmation, preserves the selected language, redirects the authenticated `Account Holder` away from sign-in and registration screens whenever they attempt to revisit them, and lands them in deterministic order: their last visited active warehouse, else their owned `Custom Warehouse`, else their first invited `Custom Warehouse`, else the empty onboarding screen.

### AC-02 (US-01) — error
**Given** an unauthenticated visitor on the sign-in or registration screen
**When** the visitor submits malformed registration fields or invalid credentials
**Then** the system blocks the request and displays clear, localized, plain-language validation messages beneath the offending inputs without exposing raw internal errors.

### AC-03 (US-01) — domain invariant
**Given** an email address already registered under one authentication method (either an unverified email-and-password account or a Google sign-in account)
**When** a visitor completes Google sign-in against an existing unverified password email, or attempts password registration against an existing Google account email
**Then** the system enforces the unverified-email identity isolation invariant in both directions: it refuses to silently merge Google sign-in into an unverified password account, blocks duplicate password registration on a Google-owned email with a clear prompt to sign in via Google, and allows an already-authenticated `Account Holder` to explicitly link Google sign-in or set a password only from inside Account Settings.

### AC-04 (US-01) — cross-context
**Given** an unexpired, unused `Pending Invitation` open bearer link for a `Custom Warehouse` opened by either an unauthenticated visitor or an already-authenticated `Account Holder`
**When** an unauthenticated visitor completes registration or Google sign-in in their chosen language (`uk` or `en`), or an already-authenticated `Account Holder` reviews the confirmation screen (showing the target warehouse, pre-assigned roles, and signed-in account with options to join or switch accounts) and explicitly confirms joining
**Then** the system preserves the chosen language and invitation intent across authentication, never auto-redeems silently on page visit for signed-in accounts, refuses redemption without consuming the link if the signed-in `Account Holder` already holds a `Seat` in that warehouse, and upon valid confirmation atomically redeems the `Pending Invitation` into an active `Seat` with its pre-assigned roles and opens that `Custom Warehouse` workspace instead of empty onboarding.

### AC-05 (US-02) — happy path
**Given** an authenticated `Account Holder` who currently owns zero `Custom Warehouse`s
**When** the `Account Holder` submits a valid warehouse name (2 to 80 characters after trimming leading and trailing whitespace, plus optional address or timezone) on the onboarding screen or from the shell warehouse switcher
**Then** the system creates the isolated `Custom Warehouse`, assigns the `Account Holder` as its `Warehouse Owner` with `System Administrator` access, and opens the workspace shell for that warehouse.

### AC-06 (US-02) — domain invariant
**Given** an authenticated `Account Holder` on the Free tier who already owns 1 `Custom Warehouse`
**When** the `Account Holder` attempts to create a second `Custom Warehouse`
**Then** the system blocks creation and explains plainly that the Free tier allows at most 1 owned `Custom Warehouse`; conversely, holding an invited `Seat` in another owner's warehouse does not block the `Account Holder` from creating their own 1 `Custom Warehouse`.

### AC-07 (US-03) — happy path
**Given** an active `System Administrator` in a `Custom Warehouse` with fewer than 5 occupied `Seat`s
**When** the `System Administrator` creates an open bearer `Pending Invitation` with at least 1 selected operational role, directly adds an existing `Account Holder` by email or username with at least 1 selected role, removes an invited member explicitly, or revokes an unexpired `Pending Invitation`
**Then** creating a `Pending Invitation` produces a single-use expiring copyable link (not bound to a pre-entered email) and immediately reserves 1 `Seat`; direct-add grants the selected roles, immediately occupies 1 `Seat`, and displays the member in the staff list (telling the admin plainly if that person already holds a `Seat` in this warehouse, and returning one uniform non-enumerating error suggesting to check the input or send a `Pending Invitation` link for any missing, ineligible, or self identifier); explicitly removing an invited member immediately revokes their access and frees 1 `Seat`; and revoking a `Pending Invitation` invalidates the link and releases its reserved `Seat`.

### AC-08 (US-03) — domain invariant
**Given** a `Custom Warehouse` on the Free tier where active members plus unexpired `Pending Invitation`s already equal 5 `Seat`s
**When** a `System Administrator` attempts to create another `Pending Invitation` or directly add another `Account Holder`, or when anyone attempts to redeem an expired, revoked, or already-used invitation link
**Then** the system enforces the 5-`Seat` Free quota and single-use invitation invariant by blocking the action and explaining plainly that the 5-`Seat` limit is reached or that the invitation link is no longer valid.

### AC-09 (US-03) — authorization
**Given** an authenticated member in a `Custom Warehouse`
**When** a non-admin member attempts to manage staff, or another `System Administrator` attempts to edit the role grants of or remove the `Warehouse Owner`, or attempts to save zero operational roles on any active member, or attempts to revoke the last remaining `System Administrator`, or revokes an invited member's currently active role while leaving at least 1 other role
**Then** the system denies non-admin staff management, blocks editing or removing the `Warehouse Owner`, blocks leaving an active member with zero roles (directing the admin to use explicit member removal to free the `Seat`), blocks removing the last `System Administrator`, and immediately enforces active-role revocation on the affected member's next action by clamping them to their highest-priority remaining granted role with a clear localized notice.

### AC-10 (US-04) — authorization
**Given** an authenticated member viewing a `Custom Warehouse` via the `Role Switcher`
**When** a member enters the warehouse for the first time, or a `Warehouse Owner` switches among any of the 9 fixed operational roles, or an invited member switches among their Admin-granted roles, or an invited member attempts to activate an ungranted role or act in a warehouse where they hold no `Seat`
**Then** the initial active role defaults deterministically to `System Administrator` for the `Warehouse Owner` and to the highest-priority granted role (in canonical order: `System Administrator`, `Warehouse Manager / Supervisor`, `WMS Operator / Dispatcher`, `Receiver`, `Picker / Storekeeper`, `Checker`, `Packer`, `Loader / Shipper`, `Inventory Auditor`) for an invited member; the system enforces the currently active role on navigation and actions (while the `Warehouse Owner` always retains the irrevocable ability to switch back to `System Administrator` via the `Role Switcher`), denies any ungranted role or cross-tenant action, and persists active role strictly per `(Account Holder, warehouse)` pair with explicit warehouse context on every action (completely isolating different warehouses across tabs, while same-warehouse tabs share and synchronize that warehouse's active role on the next action).

### AC-11 (US-04) — cross-context
**Given** an authenticated member viewing a `Custom Warehouse`
**When** the read-only active-work state contract reports an in-progress task or a non-empty virtual cart belonging to that member in the current warehouse whose owning operational role differs from the member's currently selected role in the `Role Switcher`
**Then** the workspace shell displays a persistent, non-overlapping `Active Task/Cart Banner` warning the member about the active work with an interactive switch-back and resume action supplied by the contract until the work is resumed or cleared, and hides the banner whenever the member is viewing the owning role or when the active-work provider reports empty state.

### AC-12 (US-05) — happy path
**Given** an authenticated `Account Holder` using the workspace shell on either a desktop screen or a narrow mobile phone
**When** the `Account Holder` switches warehouses or initiates creating their first owned `Custom Warehouse` (when owning 0) via the shell warehouse switcher, expands or collapses role-filtered navigation groups (live Step 2 destinations plus localized empty-state placeholders for upcoming WMS modules), collapses or resizes the desktop sidebar, opens the mobile navigation drawer, switches Light or Dark theme, switches language between `uk` and `en`, or uses bottom-left account settings (editing display name, username, password change or setup, explicit Google sign-in linking, viewing current Free-tier quota usage with a link to the future Pricing page, and logging out of the current session)
**Then** every control is accessible via click or tap with identical functionality across desktop and mobile, displays layout-matched loading skeletons while loading, preserves text selection under the default arrow cursor, and renders Ukrainian and English labels without horizontal overflow or hidden controls.

### AC-13 (US-06) — authorization
**Given** an authenticated member viewing warehouse settings for a `Custom Warehouse`
**When** an active `System Administrator` updates warehouse metadata (name of 2 to 80 trimmed characters, optional address, or timezone), or a non-owner (including an invited `System Administrator`) attempts to access `Danger Zone` deletion, or the `Warehouse Owner` submits a confirmation name that does not match the current warehouse name exactly (case-sensitive), or the `Warehouse Owner` reads the irreversibility warning and confirms by typing the exact current warehouse name verbatim
**Then** the system allows `System Administrator` metadata edits, denies `Danger Zone` deletion to all non-owners, keeps deletion blocked until the typed confirmation matches the current warehouse name case-sensitively verbatim, and upon valid owner confirmation atomically removes the warehouse along with all its memberships and `Pending Invitation`s, immediately releases the owner's Free-tier warehouse quota, routes the owner to their next warehouse or empty onboarding, and cleanly routes displaced members on their next action to their next available warehouse or onboarding with a clear localized notice.

### AC-14 (US-07) — domain invariant
**Given** an authenticated member in a `Custom Warehouse`
**When** an invited non-owner chooses to leave the warehouse, or the `Warehouse Owner` attempts to leave a warehouse they own
**Then** the invited member's `Seat` is immediately released and they are routed to their next available warehouse or empty onboarding, whereas the `Warehouse Owner` is blocked from leaving their own warehouse and informed that only `Danger Zone` deletion can remove it.

## 6. Non-functional requirements

| Aspect | Target | Measurement |
|---|---|---|
| Latency p95 authentication & warehouse/staff writes | ≤ 400 ms (warm) | Server action / handler timing in staging & integration smoke checks (excluding serverless cold-start wakeup) |
| Latency p95 workspace shell & membership reads | ≤ 250 ms (warm) | Server render / query timing in CI & staging checks |
| Throughput | ≥ 20 req/s per instance | Smoke load check in CI/staging within Free-tier connection pool bounds |
| Availability | 99.5% | Passive monthly SLI: ratio of non-server-error responses across real user traffic and CI verification runs from hosting request logs (no background database health polling, preserving 5-minute serverless scale-to-zero) |
| Concurrency & quota accuracy | 0 quota overcommits (`≤ 1` owned `Custom Warehouse`, `≤ 5` `Seat`s incl. unexpired `Pending Invitation`s) and 0 duplicate invitation redemptions | Atomic transactional enforcement verified by concurrent integration tests in CI |
| Mobile & desktop layout stability | 0 px horizontal overflow at 360 px viewport in both `uk` and `en`; CLS ≤ 0.1 on shell load | Automated desktop and mobile browser E2E checks in CI |

## 6.1 Security / privacy

- **Data classification:** Confidential — stores personal account identifiers, salted credential hashes, external sign-in links, warehouse membership and role grants, and single-use invitation tokens.
- **Personal data touched:** Email address (personal, confidential), username (personal, internal), display name (personal, internal), salted password hash (credential secret, confidential), external sign-in subject identifier (confidential), active session records (confidential).
- **AuthZ/AuthN impact:** Establishes the global authentication boundary (unauthenticated visitors blocked from workspace views; authenticated `Account Holder`s redirected away from sign-in and registration views) and the tenant-scoped authorization boundary (every protected read and mutation verifies active membership in the target `Custom Warehouse` and live role grants for the `(Account Holder, warehouse)` pair on every request, never trusting client-supplied role state).
- **Abuse cases:**
  - *Cross-tenant access & multi-tab context bleed:* Any attempt to access or mutate a `Custom Warehouse` where the caller lacks an active `Seat` is denied (or hidden as non-existent to prevent warehouse-existence probing); active role and warehouse context are bound per view/action rather than a global mutable session pointer.
  - *Unverified-email external sign-in pre-hijacking:* Because signup has no mandatory email verification gate, verified Google sign-in is never silently merged into an existing unverified password account; automatic merging is blocked and explained plainly to protect account ownership.
  - *Direct-add account enumeration & invite-link replay:* Direct-add lookups are rate-limited (`≤ 10` lookup attempts per minute per `Account Holder`) and return one uniform non-enumerating error for missing, ineligible, or self identifiers while valid adds update the staff list immediately (and already-members receive a plain duplicate-member notice); `Pending Invitation` links use high-entropy single-use expiring tokens immediately invalidated on redemption, revocation, or warehouse deletion.
  - *Privilege escalation & admin lockout:* Non-owners are denied `Danger Zone` deletion; non-admins are denied staff management; another `System Administrator` is blocked from removing the `Warehouse Owner` or the last `System Administrator`; revoking an active role takes effect on the member's very next action.
  - *Auth brute-force / spam:* Failed sign-in attempts are rate-limited to `≤ 10` failed attempts per 15 minutes per `(source IP, account identifier)` pair plus a higher `≤ 50` failed attempts per 15 minutes per source IP ceiling (preventing cross-IP account lockout while supporting shared warehouse NAT Wi-Fi); registration is rate-limited to `≤ 10` total attempts per 15 minutes per source IP, all returning friendly localized cooldown feedback.
- **Security review:** Required — M-sized feature introducing authentication, multi-tenant isolation, 9-role RBAC, and confidential PII handling.

## 7. Metrics / KPIs

- **Onboarding completion rate (sign-up to ready warehouse)** — baseline: 0 (new feature), target: ≥ 90% of new `Account Holder` sign-ups complete first `Custom Warehouse` creation or `Pending Invitation` redemption within 2 minutes on their first session (measured via E2E timing and session completion telemetry within 30 days of launch).
- **Tenant & quota integrity defect rate** — baseline: 0 (new feature), target: 0 cross-tenant leaks, 0 Free-tier quota overcommits (warehouses or seats), and 0 unverified-email external sign-in merge incidents across CI concurrency/security suites and production logs (measured continuously per release).
- **Mobile-and-desktop shell parity & bilingual coverage** — baseline: 0 (new feature), target: 100% of Step 2 flows passing automated desktop and mobile (360 px) E2E checks with 0 untranslated copy keys and 0 px horizontal overflow in both `uk` and `en` (measured in CI on every PR).

## 8. Open questions

- [ ] What exact default expiration window should `Pending Invitation` links use (e.g., 7 days vs. 72 hours), and should expired links be auto-pruned or kept visible as Expired in the invitations history (consuming 0 `Seat`s)? Default now: 7 days expiry with expired rows shown in history. — owner: Nazarii Lesniak, due: before `/sdd:data-model auth-warehouses-shell`
- [ ] Should meaningful Ukrainian (`uk`) and English (`en`) UI microcopy for auth validation messages, `Danger Zone` warnings, and 9-role display labels be batch-approved during `/sdd:screens` or immediately before `/sdd:implement`? Default now: batch-approved in `/sdd:screens` per `docs/design-system.md`. — owner: Nazarii Lesniak, due: before `/sdd:implement auth-warehouses-shell`
