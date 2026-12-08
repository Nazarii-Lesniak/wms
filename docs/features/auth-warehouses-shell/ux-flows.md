---
status: approved
feature_size: "M"
updated_at: "2026-12-08"
---

# UX flows — auth-warehouses-shell

> User flows for every UI-touching §4 user story, produced by `ux-flows` (after `clarify`, before
> `design`) and read by `design` (evidence for the target-surface + UI-architecture decisions),
> `sequences` (UI-driven flows align on SCR ids), `screens` (details every inventory row) and
> `plan-tests` (the e2e-through-UI paths). **Always markdown + mermaid `flowchart`**, whatever the
> design tool — this artifact is flow-altitude, not visual design.

## Platform decisions

- **Posture:** responsive-both — per `docs/design-system.md` (100% functional parity across mobile phones and desktop screens without desktop-only or hover-only traps).
- **Navigation shape:** Click/tap-first role-filtered sidebar on desktop (collapsible to click-triggered icon-rail popovers and resizable) paired with a full mobile navigation drawer containing the exact same destinations, warehouse switcher, `Role Switcher`, and bottom account controls.
- **Modality:** Full-page routes for authentication (`SCR-01`, `SCR-02`), invitation redemption (`SCR-03`), empty onboarding (`SCR-04`), workspace views (`SCR-05`–`SCR-09`); focused dialog or dedicated creation screen (`SCR-10`) when creating a first owned `Custom Warehouse` from inside an invited workspace; explicit confirmation step for destructive actions (`Danger Zone` deletion, explicit member removal, `Leave Warehouse`, invitation acceptance while signed in).
- **Backend-only user stories:** None — all 7 §4 user stories (`US-01`–`US-07`) are human-facing UI flows.

## Screen inventory

| ID | Screen | Purpose | Entry | Exit |
|---|---|---|---|---|
| SCR-01 | Sign-In Screen | Authenticate via email/username and password or Google sign-in; preserve locale and pending invite intent | Direct visit, unauthenticated guard redirect, `SCR-02`, `SCR-03`, logout from `SCR-09` | `SCR-02`, `SCR-03`, `SCR-04`, `SCR-05` |
| SCR-02 | Registration Screen | Register new `Account Holder` (email, username, display name, password) or Google sign-in | `SCR-01`, `SCR-03` | `SCR-01`, `SCR-03`, `SCR-04`, `SCR-05` |
| SCR-03 | Invitation Redemption Screen | Inspect open bearer `Pending Invitation`, confirm joining as signed-in account, switch account, or display invalid/expired/already-member state | External copyable invite link, post-auth return from `SCR-01` or `SCR-02` | `SCR-01`, `SCR-02`, `SCR-05` |
| SCR-04 | Empty Warehouse Onboarding Screen | Create first owned `Custom Warehouse` when `Account Holder` has zero accessible warehouses | Post-auth landing (`SCR-01`/`SCR-02`) with 0 memberships, post-delete (`SCR-08`), post-leave (`SCR-08`), displaced member redirect | `SCR-05` |
| SCR-05 | Workspace Shell & Overview Screen | Persistent adaptive shell (warehouse switcher, role-filtered navigation, `Role Switcher`, `Active Task/Cart Banner` slot, theme & `uk`/`en` switch, account entry) hosting active warehouse Overview | Post-auth landing (`SCR-01`/`SCR-02`), `SCR-03`, `SCR-04`, `SCR-10`, warehouse switch, any child workspace screen | `SCR-04`, `SCR-06`, `SCR-07`, `SCR-08`, `SCR-09`, `SCR-10` |
| SCR-06 | Upcoming Module Placeholder Screen | Localized empty-state destination for future WMS modules shown in Step 2 role-filtered navigation | Role-filtered navigation item in `SCR-05` | `SCR-05` or any sibling workspace screen |
| SCR-07 | Staff & Invitations Management Screen | Manage 5-`Seat` quota, create/revoke single-use `Pending Invitation` links, direct-add existing accounts, edit 1..9 role grants, explicitly remove invited members | `System Administrator` navigation in `SCR-05` | `SCR-05` |
| SCR-08 | Warehouse Settings & Danger Zone Screen | Edit warehouse metadata (`System Administrator`), execute Owner-only verbatim `Danger Zone` deletion, or trigger non-owner `Leave Warehouse` | Settings navigation in `SCR-05` | `SCR-05`, `SCR-04` |
| SCR-09 | Account Settings Screen | Edit display name/username, change or set password, explicitly link Google sign-in, view Free-tier quota summary and future Pricing link, logout current session | Bottom-left account entry in `SCR-05` (desktop sidebar or mobile drawer) | `SCR-05`, `SCR-01` (after logout) |
| SCR-10 | Create Custom Warehouse Dialog / Screen | Create first owned `Custom Warehouse` initiated from shell warehouse switcher by an invited-only member (or show Free-tier 1-warehouse cap notice) | Warehouse switcher in `SCR-05` | `SCR-05` (newly created warehouse or cancelled) |

## Flows

### Flow: US-01 — Register and sign in securely

```mermaid
flowchart TD
    Start["Visitor opens app or invite link"] --> HasInvite{"Pending Invitation link?"}
    HasInvite -->|Yes| Inv["SCR-03 Invitation Redemption Screen"]
    HasInvite -->|No| AuthCheck{"Already authenticated?"}

    AuthCheck -->|Yes| Land["Deterministic landing: last visited -> owned -> first invited -> onboarding"]
    AuthCheck -->|No| AuthScr["SCR-01 Sign-In Screen / SCR-02 Registration Screen"]

    Inv --> InvAuth{"Authenticated?"}
    InvAuth -->|No| AuthScr
    InvAuth -->|Yes| InvValid{"Link valid and user not yet a member?"}
    InvValid -->|Expired, revoked, or used| InvErr["SCR-03 Invalid link notice"]
    InvValid -->|Already a member| InvDup["SCR-03 Already a member notice (token preserved)"]
    InvValid -->|Valid| InvConfirm{"Explicitly confirm Join or Switch account?"}
    InvConfirm -->|Switch account| AuthScr
    InvConfirm -->|Confirm Join| InvSeat["Redeem Seat atomically"] --> Shell["SCR-05 Workspace Shell & Overview Screen"]

    AuthScr --> Submit["Submit password credentials or Google sign-in (locale preserved)"]
    Submit --> Outcome{"Auth result?"}
    Outcome -->|Malformed input or wrong credentials| FieldErr["SCR-01 / SCR-02 Localized inline validation error"]
    Outcome -->|Rate limit exceeded| Cooldown["SCR-01 / SCR-02 Localized cooldown notice"]
    Outcome -->|Unverified password vs Google email collision| Collision["SCR-01 / SCR-02 Blocked silent merge notice (prompt original method or Account Settings link)"]
    Outcome -->|Success with pending invite intent| Inv
    Outcome -->|Success without invite| Land

    Land -->|Has accessible warehouse| Shell
    Land -->|Zero warehouses| Onboard["SCR-04 Empty Warehouse Onboarding Screen"]
```

An unauthenticated visitor enters via sign-in (`SCR-01`), registration (`SCR-02`), or a `Pending Invitation` link (`SCR-03`). Already-authenticated `Account Holder`s visiting auth screens are immediately redirected via the deterministic landing order (last visited active warehouse, else owned `Custom Warehouse`, else first invited `Custom Warehouse`, else `SCR-04` empty onboarding). Submitting malformed fields, wrong credentials, rate-limit bursts, or bidirectional email collisions between an unverified password account and Google sign-in stays on `SCR-01`/`SCR-02` with clear localized plain-language feedback and never silently merges accounts. When an invitation link is opened while unauthenticated, both chosen language (`uk`/`en`) and invitation intent survive authentication and return the user to `SCR-03`; for signed-in accounts, `SCR-03` never auto-redeems on visit—it rejects invalid/expired links, preserves the token if the user already holds a `Seat`, and otherwise requires explicit Join confirmation (or Switch Account) before atomically claiming the `Seat` and opening `SCR-05`.

### Flow: US-02 — Create first Custom Warehouse from onboarding

```mermaid
flowchart TD
    Entry{"Entry point"} -->|Zero accessible warehouses| Onboard["SCR-04 Empty Warehouse Onboarding Screen"]
    Entry -->|Invited-only member via shell switcher| CreateModal["SCR-10 Create Custom Warehouse Dialog / Screen"]

    Onboard --> Form["Enter warehouse name (2-80 trimmed chars) + optional address/timezone"]
    CreateModal --> QuotaPre{"Already owns 1 Custom Warehouse?"}
    QuotaPre -->|Yes| CapNotice["SCR-10 Free-tier 1 owned warehouse cap notice"]
    QuotaPre -->|No| Form

    Form --> Validate{"Valid input & owned count == 0?"}
    Validate -->|Invalid name| ValErr["Inline localized validation error"]
    Validate -->|Quota reached concurrently| CapNotice
    Validate -->|Valid| Created["Create isolated Custom Warehouse (assign Warehouse Owner + System Administrator)"] --> Shell["SCR-05 Workspace Shell & Overview Screen"]
```

An `Account Holder` with zero accessible warehouses starts on `SCR-04` empty onboarding, while an invited-only member already inside another owner's workspace initiates creation from the shell warehouse switcher (`SCR-10`). If the `Account Holder` already owns 1 `Custom Warehouse` on the Free tier, `SCR-10` explains the owned-only 1-warehouse cap and blocks creation; holding invited `Seat`s does not block them. Submitting a valid trimmed name (2–80 characters) and optional address/timezone atomically creates the isolated `Custom Warehouse`, assigns them as `Warehouse Owner` and `System Administrator`, and opens `SCR-05`. Invalid inputs keep the user on the form with localized inline feedback.

### Flow: US-03 — Manage staff seats and 9-role grants

```mermaid
flowchart TD
    Shell["SCR-05 Workspace Shell & Overview Screen"] --> Gate{"Active role == System Administrator?"}
    Gate -->|No| Denied["Access denied (staff management hidden/blocked)"]
    Gate -->|Yes| Staff["SCR-07 Staff & Invitations Management Screen (N/5 Seats)"]

    Staff --> Action{"Admin action"}
    Action -->|Create Pending Invitation| SeatCheck1{"Active + pending Seats < 5 and >= 1 role selected?"}
    SeatCheck1 -->|Quota full or 0 roles| QuotaErr["SCR-07 Inline quota or role-required error"]
    SeatCheck1 -->|Valid| LinkOut["Reserve 1 Seat & display copyable single-use link"] --> Staff

    Action -->|Direct-add by email/username| SeatCheck2{"Seats < 5, >= 1 role, within lookup rate limit?"}
    SeatCheck2 -->|Quota full or rate limited| QuotaErr
    SeatCheck2 -->|Check target| TargetRes{"Target status?"}
    TargetRes -->|Already a member| DupMsg["SCR-07 Plain already-a-member notice"]
    TargetRes -->|Missing, ineligible, or self| NonEnum["SCR-07 Uniform non-enumerating error (suggest invite link)"]
    TargetRes -->|Valid Account Holder| Added["Occupy 1 Seat & show member immediately"] --> Staff

    Action -->|Revoke Pending Invitation| Revoked["Invalidate token & release 1 reserved Seat"] --> Staff

    Action -->|Edit member roles| EditCheck{"Target is Owner, 0 roles, or removes last System Administrator?"}
    EditCheck -->|Violates invariant| InvBlock["SCR-07 Plain invariant block notice"]
    EditCheck -->|Valid 1..9 roles| Updated["Save roles (clamp member active role on next action if revoked)"] --> Staff

    Action -->|Explicitly Remove invited member| RemCheck{"Target is Warehouse Owner?"}
    RemCheck -->|Yes| InvBlock
    RemCheck -->|No| ConfirmRem["Confirm removal -> revoke access & release 1 Seat"] --> Staff
```

Only an active `System Administrator` can open `SCR-07` from `SCR-05`; all other active roles are denied. Within the 5-`Seat` Free quota (counting active members plus unexpired `Pending Invitation`s), the admin can generate an open bearer copyable link with ≥1 role (reserving 1 `Seat`), directly add an existing `Account Holder` by email/username (updating the list immediately on success, flagging existing members plainly, and returning a single uniform non-enumerating error for missing, ineligible, or self identifiers), revoke pending invitations (releasing the reserved `Seat`), edit an invited member's 1..9 roles, or explicitly remove an invited member (releasing their `Seat`). Attempts to exceed 5 `Seat`s, leave a member with 0 roles, edit or remove the `Warehouse Owner`, or remove the last `System Administrator` are blocked with clear localized invariant explanations.

### Flow: US-04 — Switch active role and monitor active work

```mermaid
flowchart TD
    Shell["SCR-05 Workspace Shell & Overview Screen"] --> Enter["Initial entry resolves active role: Owner -> System Administrator; Invited -> highest-priority granted role"]
    Enter --> OpenRS["Open per-warehouse Role Switcher"]
    OpenRS --> Scope{"Member type?"}
    Scope -->|Warehouse Owner| AllRoles["Select any of 9 fixed operational roles"]
    Scope -->|Invited member| GrantedRoles["Select only from Admin-granted roles"]

    AllRoles --> Verify["Server verifies active Seat + role grant for (Account Holder, warehouse)"]
    GrantedRoles --> Verify
    Verify -->|Role revoked or ungranted| Clamp["Clamp to highest-priority remaining role (or remove access if removed) + localized notice"] --> Refresh
    Verify -->|Authorized| Persist["Persist active role per (Account Holder, warehouse)"] --> Refresh["Update role-filtered navigation & permissions in SCR-05"]

    Refresh --> BannerCheck{"Active-work contract reports in-progress task/cart whose owningRole != activeRole?"}
    BannerCheck -->|No or empty| Clean["SCR-05 without banner"]
    BannerCheck -->|Yes| Banner["SCR-05 displays persistent non-overlapping Active Task/Cart Banner"]
    Banner -->|Click Switch back / Resume| Resume["Switch active role back to owningRole & navigate to resumeTarget"] --> Clean
```

On entering a `Custom Warehouse`, the active role defaults deterministically (`System Administrator` for `Warehouse Owner`, or highest-priority granted role in canonical 1..9 order for invited members). Opening the `Role Switcher` exposes all 9 roles to the `Warehouse Owner` and only Admin-granted roles to invited members. Every role switch and protected action re-verifies live membership and grants for the explicit `(Account Holder, warehouse)` context; if a role was revoked mid-session, the member is immediately clamped to their next valid role with a localized notice. After switching, if the read-only active-work provider reports an in-progress task or non-empty virtual cart owned by a *different* role, `SCR-05` displays the persistent, non-overlapping `Active Task/Cart Banner` with an interactive Switch back / Resume action; otherwise the banner stays hidden.

### Flow: US-05 — Navigate adaptive mobile and desktop shell

```mermaid
flowchart TD
    Shell["SCR-05 Workspace Shell & Overview Screen"] --> Viewport{"Viewport class?"}
    Viewport -->|"Desktop (1024px and up)"| DesktopNav["Click-accordion sidebar (expand/collapse groups, collapse to click-triggered icon-rail popover, drag-resize width)"]
    Viewport -->|"Mobile (below 768px)"| MobileNav["Tap menu trigger -> full mobile navigation drawer (same groups, switchers, bottom account controls)"]

    DesktopNav --> NavChoice{"Navigation or shell control"}
    MobileNav --> NavChoice

    NavChoice -->|Warehouse switcher| SwitchWH["Switch to another warehouse (re-resolves per-warehouse active role) or open SCR-10"] --> Shell
    NavChoice -->|Live Step 2 destination| LiveDest["Open SCR-05 Overview, SCR-07 Staff, or SCR-08 Warehouse Settings (with layout-matched skeleton)"]
    NavChoice -->|Upcoming WMS module| Stub["SCR-06 Upcoming Module Placeholder Screen"]
    NavChoice -->|Theme or uk/en toggle| Prefs["Apply Light/Dark theme or preserve route in uk/en without overflow"] --> Shell
    NavChoice -->|Bottom-left Account Settings| Acc["SCR-09 Account Settings Screen"]

    Acc --> AccAction{"Account action"}
    AccAction -->|Edit display name / username / password| SaveProf["Validate & save profile update"] --> Acc
    AccAction -->|Explicitly link Google sign-in| LinkGoogle["Complete authenticated Google link"] --> Acc
    AccAction -->|View Free-tier quota summary / Pricing link| PlanCard["Display 1/1 warehouse & N/5 seat summary + Step 10 Pricing link"] --> Acc
    AccAction -->|Logout current session| LoggedOut["Invalidate current session"] --> SignIn["SCR-01 Sign-In Screen"]
```

Whether on desktop (click-accordion sidebar with collapse-to-icon-rail popovers and drag-resize) or narrow mobile (full navigation drawer with zero horizontal overflow in both `uk` and `en`), the `Account Holder` accesses the exact same controls via click or tap: switching warehouses (or opening `SCR-10`), navigating role-filtered live screens (`SCR-05`, `SCR-07`, `SCR-08`) or upcoming module placeholders (`SCR-06`) with layout-matched loading skeletons, toggling Light/Dark theme and `uk`/`en` language, and opening bottom-left Account Settings (`SCR-09`) to edit profile/username/password, explicitly link Google sign-in, view Free-tier quota usage, or log out of the current session back to `SCR-01`.

### Flow: US-06 — Permanently delete Custom Warehouse in Danger Zone

```mermaid
flowchart TD
    Shell["SCR-05 Workspace Shell & Overview Screen"] --> Settings["SCR-08 Warehouse Settings & Danger Zone Screen"]
    Settings --> RoleCheck{"Active role == System Administrator?"}
    RoleCheck -->|No| MetaHidden["Metadata edit & Danger Zone unavailable"]
    RoleCheck -->|Yes| MetaAction["Edit warehouse name (2-80 trimmed chars), address, or timezone"]

    Settings --> OwnerCheck{"Warehouse Owner?"}
    OwnerCheck -->|No (incl. invited System Administrator)| DZHidden["Danger Zone hidden & server action denied"]
    OwnerCheck -->|Yes| DZ["Open Danger Zone & read irreversibility warning"]

    DZ --> TypeName["Type current warehouse name verbatim (case-sensitive)"]
    TypeName --> Match{"Exact verbatim match?"}
    Match -->|No| Disabled["Delete action stays blocked with mismatch feedback"]
    Match -->|Yes| ConfirmDel["Confirm permanent deletion"]
    ConfirmDel --> Atomic["Atomically remove warehouse, memberships, Pending Invitations & free owner quota"]
    Atomic --> NextWH{"Owner has another accessible warehouse?"}
    NextWH -->|Yes| NextShell["SCR-05 (next available warehouse) + confirmation toast"]
    NextWH -->|No| Onboard["SCR-04 Empty Warehouse Onboarding Screen + confirmation notice"]
    Atomic -.->|On displaced member's next action| Displaced["Route displaced member to next warehouse (SCR-05) or SCR-04 with localized deleted-warehouse notice"]
```

On `SCR-08`, an active `System Administrator` can update warehouse metadata (trimmed name of 2–80 characters, optional address/timezone), while the `Danger Zone` section is strictly restricted to the `Warehouse Owner` (hidden and server-denied for all non-owners, including invited admins). To delete the warehouse, the `Warehouse Owner` reads the irreversibility warning and types the exact current warehouse name case-sensitively verbatim; any mismatch keeps deletion blocked. Confirming atomically removes the warehouse, all memberships, and all `Pending Invitation`s, immediately releases the owner's 1-warehouse Free quota, routes the owner to their next available warehouse (`SCR-05`) or `SCR-04` empty onboarding, and cleanly routes displaced members on their next action to their next available warehouse or `SCR-04` with a localized notice.

### Flow: US-07 — Leave an invited Custom Warehouse

```mermaid
flowchart TD
    Shell["SCR-05 Workspace Shell & Overview Screen"] --> Settings["SCR-08 Warehouse Settings & Danger Zone Screen"]
    Settings --> LeaveCheck{"Member type?"}
    LeaveCheck -->|Warehouse Owner| OwnerBlock["Leave Warehouse blocked (direct Owner to Danger Zone deletion)"]
    LeaveCheck -->|Invited non-owner| LeaveBtn["Select Leave Warehouse & confirm"]
    LeaveBtn --> Release["Atomically remove membership & release 1 Seat"]
    Release --> Remain{"Has another accessible warehouse?"}
    Remain -->|Yes| NextShell["SCR-05 (next available warehouse) + left-warehouse notice"]
    Remain -->|No| Onboard["SCR-04 Empty Warehouse Onboarding Screen + left-warehouse notice"]
```

An invited non-owner member opens `SCR-08` from `SCR-05`, chooses Leave Warehouse, and confirms; the system immediately removes their membership, releases their `Seat` back to the warehouse's 5-`Seat` quota, and routes them to their next available warehouse (`SCR-05`) or `SCR-04` empty onboarding with a clear localized notice. If the `Warehouse Owner` attempts to leave a warehouse they own, the action is blocked with an explanation that only `Danger Zone` deletion can remove an owned warehouse.

## AC coverage

| AC | Shown by | Notes |
|---|---|---|
| AC-01 | Flow US-01 → `AuthCheck → Land`, `AuthScr → Submit → Outcome (Success) → Land → Shell / Onboard` | Instant email/username+password or Google sign-in, auto-username on Google, locale preserved, deterministic post-login landing, auth-screen redirect guard |
| AC-02 | Flow US-01 → `Outcome → FieldErr` & `Outcome → Cooldown` | Localized inline validation errors and rate-limit cooldown without raw internal errors |
| AC-03 | Flow US-01 → `Outcome → Collision`; Flow US-05 → `AccAction → LinkGoogle` | Bidirectional unverified-password vs. Google collision block; explicit authenticated linking/password setup in `SCR-09` |
| AC-04 | Flow US-01 → `HasInvite → Inv → InvAuth → InvValid → InvConfirm → InvSeat → Shell` | Preserves locale & invite intent across auth; explicit signed-in Join/Switch confirmation; already-member preserves token |
| AC-05 | Flow US-02 → `Entry (Onboard / CreateModal) → Form → Validate → Created → Shell` | Trimmed 2–80 char name + optional address/timezone creates isolated `Custom Warehouse` as `Warehouse Owner` + `System Administrator` |
| AC-06 | Flow US-02 → `QuotaPre → CapNotice`, `Validate → CapNotice` | Owned-only 1-warehouse Free cap; invited-only members can still create via `SCR-10` |
| AC-07 | Flow US-03 → `Staff → Action` (Create Pending Invitation, Direct-add `TargetRes`, Revoke, Explicitly Remove) | Open bearer single-use link reserving 1 `Seat`, immediate valid direct-add, duplicate-member notice, uniform non-enumerating error, explicit removal & revoke |
| AC-08 | Flow US-03 → `SeatCheck1 / SeatCheck2 → QuotaErr`; Flow US-01 → `InvValid → InvErr` | Enforces 5-`Seat` Free cap (active + pending) and rejects expired, revoked, or redeemed links |
| AC-09 | Flow US-03 → `Gate → Denied`, `EditCheck → InvBlock / Updated`, `RemCheck → InvBlock`; Flow US-04 → `Verify → Clamp` | Denies non-admin staff access; protects `Warehouse Owner`, ≥1 role per member, and last `System Administrator`; clamps active role on next action |
| AC-10 | Flow US-04 → `Enter → OpenRS → Scope → Verify → Persist → Refresh`; Flow US-05 → `NavChoice → SwitchWH` | Deterministic initial active role, 9-role Owner vs. Admin-granted invited switcher, active-role precedence, per-`(Account Holder, warehouse)` persistence |
| AC-11 | Flow US-04 → `BannerCheck → Banner → Resume → Clean` & `BannerCheck → Clean` | Persistent non-overlapping `Active Task/Cart Banner` shown only when `owningRole != activeRole`, with interactive Switch back / Resume action |
| AC-12 | Flow US-05 → `Viewport (DesktopNav / MobileNav) → NavChoice → LiveDest / Stub / Prefs / Acc → AccAction` | 100% mobile/desktop parity, click-accordion & mobile drawer, `SCR-06` stubs, theme & `uk`/`en` switch, `SCR-09` profile/quota/logout, skeletons, 0 px overflow |
| AC-13 | Flow US-06 → `RoleCheck → MetaAction`, `OwnerCheck → DZHidden / DZ → TypeName → Match → ConfirmDel → Atomic → NextWH / Displaced` | `System Administrator` metadata edits, Owner-only verbatim case-sensitive `Danger Zone` deletion, atomic cleanup, quota release, displaced member routing |
| AC-14 | Flow US-07 → `LeaveCheck → OwnerBlock / LeaveBtn → Release → Remain → NextShell / Onboard` | Non-owner voluntary `Leave Warehouse` frees 1 `Seat`; `Warehouse Owner` blocked and directed to `Danger Zone` |
