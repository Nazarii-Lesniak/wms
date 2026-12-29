---
status: Draft
owner: "Nazarii Lesniak"
updated_at: "2026-12-29"
depth: "medium"
---

# Idea brief — ui-ux-overhaul-and-guide

## 1. Raw idea

Session prompt (translated to English from the owner's original Ukrainian prompt at the owner's explicit request):

> - Use `/sdd-interview` to discuss this session for fixing most of the visual issues in the project — specifically layout, styles, etc., as well as additional functionality.
> - I want to do all of this using the SDD approach that already exists in this project.
> - I need you to build a work plan for all subsequent fixes, or we can first discuss the necessary details and then think through the solutions.
>
> Sign-in, Sign-up, Landing page, etc.:
> - On the sign-in and sign-up pages, add a left-arrow icon to the left of the logo that returns the user to the home page, with a hover effect.
> - Clarify which inputs are truly needed for sign-up: email is obviously needed, as is password. I believe editing Display Name should only happen in the account settings page. Also add another input to confirm the password.
> - Add localized placeholders for inputs on the sign-in and sign-up pages (for example, Email: `example.manager@gmail.com`, Name: `name_lastname`).
> - Proportionally scale down the entire form block by approximately 20%.
> - Analyze the necessity of all buttons, their equivalents, and duplicates: `Sign in` (`/uk/sign-in`), `Start for free` (`/uk/sign-up`), `Try Demo Warehouse`, `Create free account` (`/uk/sign-up`), `View pricing` (`/uk/pricing`). Keep what is necessary and remove the rest from functionality, guided by industry standards.
> - Review interactive elements and determine which ones need hover effects and smooth animations.
> - Find out the exact reason why switching language on the sign-up and sign-in pages triggers a full page reload, whereas on the landing page and inside `/w` everything works properly.
> - Determine whether two modal windows are needed on `/uk/pricing`. After clicking `Review upgrade terms`, a first modal appears with `Cancel` or `Continue preview`, and choosing `Continue preview` opens a second one. I think the second modal can be cut from the project for now, replacing `Continue preview` with `Create free account` (`/uk/sign-up`). Remove the `Cancel` button because it duplicates the `X` button. Stretch the remaining button full-width, center it, or keep it as-is — advise or pick what works best. Also vertically center the `lucide-info` icon inside that dialog (currently pinned to the top edge).
>
> Warehouse pages — Settings:
> - Render the Account Settings page identically to other pages inside the main system workspace window where dashboards, catalogs, tasks, etc. are displayed.
> - Adapt Account Settings content to match the visual style of dashboards, catalogs, tasks, etc. (currently styled like the sign-in/sign-up card).
> - Remove the `Go to workspace` button once Account Settings is integrated into the workspace window.
> - Display settings sections (changing name, password, etc.) in a card layout similar to the reference image (layout/placement of elements, not colors).
> - Move the theme and language switchers out of the workspace header into Settings (this does not apply to the public landing, features, and pricing pages).
>
> Account / Warehouse settings:
> - In the Danger Zone, vertically center the alert icon just like in the pricing modal (ideally via a shared reusable component), and remove the `Cancel` button in its confirmation modal as well.
> - Cut Timezone functionality from the project completely.
> - Update Warehouse Name and Address (optional) to use the same sectioned card layout shown in the reference image.
> - Replace the Ukrainian demo-reset text `"Відновлює базовий 95-денний набір даних, зберігаючи сам склад, його назву, часовий пояс та журнали перегляду залишків."` with `"Відновлює базовий набір даних, зберігаючи сам склад, його назву, часовий пояс та журнали перегляду залишків."`.
>
> Header, sidebar, workspace:
> - Reference recording `"C:\Users\nazarii\dev\references\wms\Записування 2026-12-29 145706.gif"` shows how the sidebar should work together with the header and main page content.
> - The main page content must scroll independently without scrolling the sidebar.
> - The sidebar must scroll independently without scrolling the main page.
> - Fix the `Account settings` button when the sidebar is collapsed (currently renders full text instead of icon-only).
> - Move the warehouse switcher into Warehouse Settings.
> - When the sidebar is expanded, show the collapse icon opposite the logo to close the sidebar.
> - When collapsed, hovering the logo should reveal the expand-sidebar icon that opens the sidebar.
> - Allow collapsing the sidebar via a single click on the resize border line.
> - Allow expanding the collapsed sidebar by clicking in the empty space between or outside the rail items (reference image 2), while keeping rail items themselves interactive as intended.
> - Center the Command Palette on screen.
> - Move the badge showing who uses the system (Owner / role context) into the sidebar beneath the user's name.
> - Move the Role Switcher to the right side of the header.
> - Rename the live polling badge `Наживо (9с)` to `Online` and `Offline` in both locales.
> - Keep the user block (name, settings, etc.) pinned to the bottom of the sidebar so only the navigation section scrolls.
> - Collapse all sidebar dropdown groups by default, then persist the user's open/closed choices.
> - When the sidebar is collapsed and the user picks a page from a rail popover list, automatically close that popover (currently stays open until an outside click).
> - Prevent displaying a visible scrollbar inside the sidebar when items overflow (advise first if hiding it has UX drawbacks).
> - Fix Command Palette keyboard navigation (`ArrowUp` / `ArrowDown`) so off-screen active items scroll into view automatically.
>
> Modals:
> - When creating SKUs, bins, zones, and other entities, modal action buttons appear vertically centered / broken in layout instead of pinned to the bottom of the modal.
> - Form inputs in multi-column modal rows misalign vertically when one field's label wraps onto multiple lines.
>
> Topology:
> - Warehouse zone cards render crookedly and table action buttons (`Details`, `Edit`, `Deactivate`) break layout (reference image 3).
> - Render warehouse zones in alphabetical order in two equal-width columns.
> - Allow filtering the bins table by clicking a zone card.
> - Left-align all table column headers and cell contents.
> - Remove text labels from buttons in the `Actions` column (icon-only buttons).
>
> Inventory:
> - Move the header buttons (`Stock Movement Ledger`, `Putaway Rules`, `FEFO / FIFO Allocation Preview`) below the page description.
> - Fix broken text wrapping on the `Unplaced only` (`Лише нерозміщені`) filter option.
>
> New Administration page — Glossary (`Довідник`) & Guide (`Посібник`):
> - Create a new page under Administration (`Довідник` / Glossary) containing all WMS domain terms used in the project (e.g., `FEFO / FIFO`, `Stock Movement Ledger`, `Blind Recount Queue` — the latter also needs to be renamed to something simpler and clearer).
> - Layout: search input at the top for instant term lookup + two-column body (left column = term, right column = definition).
> - Include a button in the Glossary linking to a step-by-step System Guide (`Посібник`) covering how to start from scratch: creating a warehouse, zone, bin, SKU, ASN, outbound order, role-specific tasks, and full task execution flows from A to Z based strictly on how the system actually works.
> - Filter the Guide per operational role so floor roles see only their own responsibilities, while `System Administrator`, `Warehouse Manager`, and `WMS Operator` (plus Warehouse Owner) have full access to the entire guide.
>
> General:
> - Fix dropdowns (`<select>`) that truncate option/selected text prematurely.
> - Apply all wording changes consistently across both `uk` and `en` locales.

## 2. Problem

- **Accumulated UI/layout friction across public, auth, settings, workspace shell, modals, and dense operational tables (`owner-reported`; `source-verified` across `src/shared/ui/*`, `src/modules/{auth,warehouses,topology,inventory}/presentation/*`, `src/app/[locale]/*`):**
  - Auth pages (`sign-in`, `sign-up`) lack a back-to-home affordance, feel oversized, ask for display-name fields upfront without password confirmation or placeholders, and flash a unstyled top-aligned `PageSkeleton` (`src/app/[locale]/(auth)/sign-in/loading.tsx`) when switching locales.
  - Public CTAs duplicate `/sign-up` targets across hero/header/bands, and `SimulatedUpgradeDialog` forces an unnecessary two-step modal flow with top-pinned alert icons and redundant `Cancel` buttons.
  - Account Settings (`/account`) renders outside the workspace shell with standalone card styling, while workspace Header/Sidebar scroll together with the document instead of independent viewport panes, lack modern rail collapse/expand ergonomics, and keep theme/language/warehouse switchers scattered across header and rail.
  - `Timezone` adds user-facing configuration noise in Onboarding and Warehouse Settings despite single-warehouse / portfolio workflows not needing per-warehouse timezone configuration.
  - `FormDialog`, multi-column form grids, `<select>` dropdowns, Topology zone cards/action columns, and Inventory toolbar controls suffer from concrete layout/alignment regressions.
  - Evaluators and new warehouse users lack an in-app searchable WMS Glossary (`Довідник`) and role-tailored end-to-end onboarding Guide (`Посібник`).
- **Desired observable outcome (`owner-accepted`, Q1):** Deliver a cohesive UI/UX, layout, navigation, settings, and in-app Glossary + Role-Based Guide upgrade as a single unified post-MVP SDD feature (`ui-ux-overhaul-and-guide`, anchored as Step 13 in living `docs/roadmap.md` while preserving historical `docs/idea-brief.md` untouched).

## 3. Users

- **Public visitors & technical evaluators (`owner-reported`; `source-verified`, `docs/idea-brief.md` §3):** Evaluate public pages, sign-up/sign-in ergonomics, workspace navigation polish, and need an in-app Glossary + Guide to master the full WMS flow solo from zero.
- **Warehouse operational roles (`System Administrator`, `Warehouse Manager`, `WMS Operator`, and floor roles `Receiver`, `Picker`, `Checker`, `Packer`, `Loader`, `Inventory Auditor`):** Rely on clean viewport-locked sidebar/table ergonomics, aligned modals, and role-scoped operational documentation in `uk` and `en`.

## 4. Why now

- **Trigger (`owner-reported`; `source-verified`, `docs/roadmap.md` Steps 1–12):** Functional MVP, locale domain split (Step 11), and portfolio README/favicons (Step 12) are all `shipped`; live visual testing on Vercel (`rackloop.vercel.app`) exposed concrete layout bugs, redundant controls, and missing in-app onboarding documentation.

## 5. Out of scope

**Agreed exclusions (`owner-accepted`, Q1–Q7):**
- Core WMS stock ledger invariants, double-entry balancing, `SELECT ... FOR UPDATE` lock ordering, Free-tier numeric quotas (`1` owned custom warehouse, `5` seats, `100` bins, `200` SKUs), and `$0` hosting infrastructure remain unchanged.
- Live payment processing / paid billing checkout (Step 2 of `SimulatedUpgradeDialog` is removed entirely in favor of a single-step notice linking to `/sign-up` or the active workspace).
- Per-warehouse timezone configuration and display (`warehouses.timezone` is dropped from UI, domain/application DTOs, and PostgreSQL).
- Global removal of `Cancel` buttons from operational floor/mobile `ConfirmDialog` instances (e.g., `outbound`, `topology`, `catalog`, `inventory`, `sandbox`) — `Cancel` removal is scoped strictly to `SimulatedUpgradeDialog` and Settings/Danger Zone confirmation dialogs (`owner-accepted`, Q7).

**Confirmed owner-required constraints & decisions (`owner-accepted`, Q1–Q7):**
- **SDD artifact organization (`owner-accepted`, Q1, Q7):** Preserve historical `docs/idea-brief.md` untouched; maintain `docs/roadmap.md` as the single living repository roadmap (anchoring this initiative as Step 13 `ui-ux-overhaul-and-guide`) and execute this initiative as one unified SDD feature folder `docs/features/ui-ux-overhaul-and-guide/`.
- **Sign-up input scope & Auth UX (`owner-accepted`, Q2, Q7):** Cut `username` and `displayName` inputs from `SignUpForm` so registration collects strictly 3 fields — `Email`, `Password`, and `Confirm Password` — with localized placeholders, a left back-arrow icon next to `RackLoopLogo` linking to `/${locale}` with a hover effect, ~20% more compact `AuthCard` geometry, and elimination of the full-page skeleton flash when switching locales on `/sign-in` and `/sign-up`. Both `@username` (via a DB collision-retried `generateAutoUsername` loop inside `signUpWithPassword` *before* calling Better Auth so `better-auth.ts:117` never misclassifies credential sign-up as Google OAuth) and `displayName` are auto-generated from the email prefix at sign-up and remain editable solely in Account Settings; `SignInForm` continues accepting email or `@username`.
- **Public CTA deduplication & single-step Pricing modal (`owner-accepted`, Q3):** Keep `Sign in` + `Start for free` in `PublicHeader`; replace the duplicate `/sign-up` `Try Demo Warehouse` hero button on `/` with `Explore features` (`/${locale}/features`); reduce the bottom CTA band on `/` to a single primary `Start for free` (`/${locale}/sign-up`) button; simplify `SimulatedUpgradeDialog` on `/pricing` to a single modal step (cutting step 2 and the `Cancel` button, vertically centering `lucide-info` in `ErrorAlert`, and rendering a full-width `w-full` primary CTA linking to `/sign-up` or workspace).
- **Full Timezone removal & Demo Reset copy cleanup (`owner-accepted`, Q4, Q7):** Cut per-warehouse `Timezone` across all UI, domain/application DTOs, and PostgreSQL (`DROP COLUMN timezone` paired SQL migration on `warehouses`), standardizing all 7 consuming modules (`warehouses`, `inbound`, `inventory`, `outbound`, `audit`, `analytics`, `sandbox`) — including daily analytics bucketing and `YYYY-MM-DD` batch-expiry stock-safety cutoffs — to `UTC`; update Demo Reset copy in both locales to remove both the `"95-day"` prefix and the `"timezone"` mention (`"Відновлює базовий набір даних, зберігаючи сам склад, його назву та журнали перегляду залишків."`).
- **Workspace shell, independent scrolling & Account/Warehouse Settings integration (`owner-accepted`, Q5, Q7):**
  - Lock independent viewport scrolling between the sidebar navigation pane and main content while keeping the user profile block (with the user's Owner/role context badge beneath the name) pinned to the bottom of the sidebar; hide the native OS scrollbar (`scrollbar-none`) on the sidebar navigation list while rendering a subtle top/bottom overflow gradient fade whenever items overflow.
  - Render icon-only Account Settings when collapsed, collapse icon opposite logo when expanded, expand icon on logo hover when collapsed, single-click collapse on the resize handle, click-on-empty-rail expand when collapsed (preserving item clicks), collapsed nav groups by default persisted per user, auto-close collapsed rail Popovers on navigation, right-aligned Role Switcher in header, `Online` / `Offline` polling badge in both locales, and centered `CommandPalette` with `scrollIntoView` keyboard navigation.
  - Embed Account Settings inside the workspace shell at `/[locale]/w/[warehouseId]/account` using Vercel-style sectioned cards (including relocated Theme and Language switchers, route-aware Google OAuth `callbackURL`/`errorCallbackURL`, and workspace layout revalidation on profile save; removing `Go to workspace`), and redirect `/[locale]/account` there (preserving `?error=...`) while keeping a standalone fallback with a return link to `/[locale]/onboarding` solely when an authenticated user holds zero warehouses.
  - Relocate the Warehouse Switcher (including `Open/Launch Demo Warehouse` and `Create Custom Warehouse`) into Warehouse Settings (`/[locale]/w/[warehouseId]/settings`) rendered unconditionally for **all 9 operational roles** (independent of `system_administrator` metadata-edit gating), and adopt the same Vercel-style sectioned cards for Warehouse Name and optional Address.
  - Vertically center the alert icon in shared `ErrorAlert` (reused by Pricing modal and Danger Zone), add an opt-in `hideCancel` prop to `ConfirmDialog` for Settings/Danger Zone confirmation modals, and harden `ConfirmDialog`'s `X` close button (`>= 44px` touch target + `disabled={pending}`).
- **Modals, Topology, Inventory & Glossary/Guide (`owner-accepted`, Q6):**
  - Fix `FormDialog` bottom footer pinning, multi-column field vertical alignment on wrapped labels, `<select>` text truncation, and hover/transition polish across interactive elements.
  - Render Topology zones alphabetically in 2 equal-width columns with click-to-filter, left-aligned table headers and cells, and icon-only action buttons (`aria-label`/`title` preserved).
  - Move Inventory action buttons (`Stock Movement Ledger`, `Putaway Rules`, `FEFO / FIFO Allocation Preview`) below the page description and fix text wrapping on `Unplaced only` (`Лише нерозміщені`).
  - Rename `"Черга сліпих перерахунків"` / `"Сліпий перерахунок"` to `"Черга перерахунків"` / `"Контрольний перерахунок"` (EN: `"Recount Queue"` / `"Stock Recount"`) across UI, `messages/{uk,en}/`, `CONTEXT.md`, and affected tests (explaining the hidden-expected-balance rule inside the Glossary).
  - Add `Довідник` (`/[locale]/w/[warehouseId]/glossary`, searchable 2-column WMS glossary) under `Administration` for all 9 roles with a button to `Посібник` (`/[locale]/w/[warehouseId]/glossary/guide`), filtered dynamically by current `activeRole` (full A-to-Z system guide for `system_administrator`, `warehouse_manager`, and `wms_operator`; role-specific workflow section when a floor `activeRole` is active).

## 6. Risks

- **Weakest consequential assumption (`assumption`):** Executing a cross-cutting `L`-sized overhaul (DB migration dropping `warehouses.timezone`, 3-field sign-up + auto-username refactor, workspace shell viewport/sidebar rewrite, Account & Warehouse Settings redesign, modal/table fixes, and a new bilingual Glossary + role-scoped Guide) in a single unified SDD feature carries higher regression blast radius across unit and Playwright E2E tests than splitting into 3–4 smaller steps. Mitigated by layered dependency-ordered tasks in `tasks.json` (DB/domain -> auth/settings -> shell/shared UI -> topology/inventory -> glossary/guide -> full Vitest + Playwright verification).
- **Reversibility & operational ownership (`owner-accepted`, Q4, Q7):** `DROP COLUMN timezone` on `warehouses` permanently drops per-row timezone values (paired `.down.sql` can only restore a static default such as `'UTC'` / `'Europe/Kyiv'`), and all 7 operational modules shift `YYYY-MM-DD` batch-expiry cutoffs and analytics day boundaries to `UTC` (2–3h delta vs local `Europe/Kyiv` midnight — explicitly accepted by owner in Q7). All UI/navigation/copy/glossary changes are fully reversible via Git. Nazarii Lesniak owns deployment, migration execution, and copy sign-off.

**Evidence & independent critique ledger** (independent clean-context `devils-advocate` ran in `mode: interview` over this brief and the repository codebase on 2026-12-29, returning 3 source-verified findings — all 3 resolved with owner in Q7):

| Claim / Question | Class | Source / Origin | Finding / Limit |
| :--- | :--- | :--- | :--- |
| Switching locale on `/sign-in` and `/sign-up` flashes an unstyled top-aligned skeleton and resets form state, unlike `/` and `/w/*` | `source-verified` | `src/app/[locale]/(auth)/sign-in/loading.tsx:1-11`, `sign-up/loading.tsx`, `src/app/[locale]/page.tsx` (inspected 2026-12-29) | Auth routes ship a top-aligned `PageSkeleton` `loading.tsx` under `dynamic = "force-dynamic"`, whereas `/`, `/features`, and `/pricing` have no `loading.tsx`; switching `[locale]` also crosses `src/app/[locale]/layout.tsx` |
| Public `/` duplicates `/sign-up` CTA targets (`startFreeCta` & `trySandboxCta`) and repeats header/footer links in the bottom band; `/pricing` modal runs a 2-step flow with top-aligned `ErrorAlert` icon | `source-verified` | `src/app/[locale]/page.tsx:78-94,136-156`, `src/shared/ui/simulated-upgrade-dialog.tsx:29-113`, `src/shared/ui/error-alert.tsx:28-30` (inspected 2026-12-29) | Confirms duplicate CTAs, 2-step upgrade dialog, and `items-start` + `mt-0.5` icon alignment in `ErrorAlert` |
| `warehouses.timezone` (DB default `'Europe/Kyiv'`) drives not only analytics/audit bucketing but also transactional `YYYY-MM-DD` batch-expiry stock-safety gates across 7 modules (`warehouses`, `inbound`, `inventory`, `outbound`, `audit`, `analytics`, `sandbox`) | `source-verified` (independent `devils-advocate` #1) | `migrations/0004_create_warehouses.up.sql:6`, `src/shared/db/schema/warehouses.ts:26`, `src/modules/inbound/domain/batch-expiry-rules.ts:49-56`, `src/modules/inventory/domain/fefo-fifo-selector.ts:51`, `src/modules/outbound/application/picking.ts:7,198`, `src/modules/audit/application/adjustment-use-cases.ts:13,296`, `src/modules/analytics/domain/calculations.ts:137-220` (inspected 2026-12-29) | Resolved with owner (Q7): drop `warehouses.timezone` via paired migration and standardize all 7 modules (including batch-expiry gates) to `UTC`; verify deployed warehouse rows before prod migration |
| Passing empty `username` to Better Auth misclassifies credential sign-up as Google OAuth (`better-auth.ts:117`); moving `/account` into `/w/[warehouseId]/account` affects hardcoded Google `link-social` callbacks, sidebar footer revalidation, and 0-warehouse onboarding return path | `source-verified` (independent `devils-advocate` #2) | `src/modules/auth/infrastructure/better-auth.ts:117,130-145`, `src/modules/auth/application/auth-session.ts:28-83`, `src/modules/auth/presentation/account-settings-client.tsx:192-199`, `src/modules/auth/presentation/actions.ts:122,145`, `src/app/[locale]/account/page.tsx:23,41-43` (inspected 2026-12-29) | Resolved with owner (Q7): run collision-retried `generateAutoUsername` inside `signUpWithPassword` before Better Auth, pass route-aware OAuth callback URLs + revalidate workspace layout, and retain onboarding return link on standalone `/account` when user has 0 warehouses |
| `ConfirmDialog` is shared across 7 modules (including mobile bottom sheets with 36px non-pending-disabled `X` button), and `WarehouseSettingsClient` gates edits to `system_administrator` while Demo Warehouse defaults to `warehouse_manager` | `source-verified` (independent `devils-advocate` #3) | `src/shared/ui/confirm-dialog.tsx:13-125`, `src/shared/ui/dashboard-charts.test.tsx:172-194`, `src/modules/warehouses/presentation/warehouse-settings-client.tsx:50`, `src/modules/warehouses/presentation/settings-posture.ts:9-19`, `src/modules/sandbox/application/sandbox-use-cases.ts:53` (inspected 2026-12-29) | Resolved with owner (Q7): scope `Cancel` removal to `SimulatedUpgradeDialog` + opt-in `hideCancel` on Settings/Danger Zone modals (hardening `X` to `>= 44px` and `disabled={pending}`), and render the relocated Warehouse Switcher card unconditionally for all 9 roles |
| `Administration` nav group already exposes `settings` to `ALL_ROLES`; `audit.nav.recounts` / `audit.recounts.title` currently use `"Черга сліпих перерахунків"` | `source-verified` | `src/modules/warehouses/domain/roles.ts:199-219`, `messages/uk/audit.json:24,69` (inspected 2026-12-29) | Placing `Довідник` under `Administration` with `ALL_ROLES` lets every operational role open `Довідник` and reach its role-filtered `Посібник` |
| External sidebar reference recording `"C:\Users\nazarii\dev\references\wms\Записування 2026-12-29 145706.gif"` was not directly viewable inside the workspace sandbox | `unknown` (tooling limit) | Outside workspace root (`c:\Users\nazarii\dev\pet\wms`) | Behavioral requirements were explicitly enumerated by the owner in §1 and Reference Image 2; remaining micro-animation nuances stay non-blocking |

## 7. Recommendation

- **Chosen direction (`owner-accepted`, Q1–Q7):** Anchor `ui-ux-overhaul-and-guide` as Roadmap Step 13 (preserving historical `docs/idea-brief.md` untouched) and execute it as one unified `L`-sized SDD feature covering:
  1. **Auth & Public/Pricing UX:** 3-field Sign-Up (`Email`, `Password`, `Confirm Password`) with collision-retried auto-generated `@username` + `displayName`, localized placeholders, back-to-home arrow with hover, ~20% tighter `AuthCard`, smooth non-flashing locale switch on `/sign-in` & `/sign-up`, SaaS-standard CTA deduplication on `/` & `PublicHeader`, and 1-step `SimulatedUpgradeDialog` (no `Cancel`, vertically centered `ErrorAlert` icon, full-width `w-full` CTA).
  2. **Timezone Removal & Settings Redesign:** Paired SQL migration dropping `warehouses.timezone` with `UTC` standardization across all 7 modules + cleaned Demo Reset copy; embedded Account Settings at `/[locale]/w/[warehouseId]/account` (Vercel-style sectioned cards, relocated Theme & Language switchers, route-aware OAuth link callbacks, workspace layout revalidation, `/account` redirect + 0-warehouse onboarding fallback); Warehouse Settings Vercel-style cards, unconditionally visible Warehouse Switcher card for all 9 roles, and Danger Zone / Settings `ConfirmDialog` (`hideCancel`, centered `ErrorAlert` icon, `>= 44px` pending-safe `X`).
  3. **Workspace Shell, Header, Sidebar & Command Palette:** Independent viewport scrolling for sidebar nav vs main page with sticky bottom user footer (Owner/role badge under name), hidden native scrollbar (`scrollbar-none`) + top/bottom overflow gradient fade, icon-only collapsed Account Settings, collapse opposite logo / expand on logo hover, single-click resize-line collapse, empty-rail click expand, persisted default-collapsed nav groups, auto-closing collapsed rail Popovers, right-aligned Role Switcher, `Online`/`Offline` polling badge in both locales, and centered `CommandPalette` with `scrollIntoView` arrow navigation.
  4. **Modals, Dropdowns, Topology & Inventory Fixes:** Bottom-pinned `FormDialog` footer, multi-column label-wrap input alignment, `<select>` non-truncating sizing, interactive hover/animation polish, Topology 2-column alphabetical clickable zones + left-aligned table columns + icon-only action buttons, and Inventory buttons moved beneath subtitle + non-wrapping `Unplaced only` filter.
  5. **Bilingual WMS Glossary (`Довідник`) & Role-Scoped Guide (`Посібник`):** Rename `"Черга сліпих перерахунків"` / `"Сліпий перерахунок"` to `"Черга перерахунків"` / `"Контрольний перерахунок"` (`Recount Queue` / `Stock Recount`) across UI and `CONTEXT.md`; build searchable 2-column `Довідник` (`/w/[warehouseId]/glossary`, all 9 roles under `Administration`) linked to `Посібник` (`/w/[warehouseId]/glossary/guide`), filtered by active operational role (full A-to-Z workflow for `System Administrator`, `Warehouse Manager`, and `WMS Operator`; role-focused guide for floor roles).
- **Observable intended result:** Every public, auth, settings, shell, modal, topology, and inventory screen renders cleanly with zero layout breakage or redundant controls in both `uk` and `en`; `warehouses.timezone` is gone from UI, domain, and PostgreSQL (`UTC` everywhere); any evaluator or team member can open `Довідник` and follow the role-adapted `Посібник` from zero to completed tasks; and `pnpm typecheck`, `pnpm lint`, `pnpm test:unit`, `db:migrate -> db:rollback -> db:migrate`, `pnpm test:integration`, `pnpm build`, and `pnpm test:e2e` all pass.
- **Major tradeoff:** Bundling DB migration, auth contract change, shell/settings overhaul, table/modal fixes, and a new bilingual Glossary/Guide into one `L` feature increases per-PR review size and test-update surface, in exchange for running the SDD specification-to-ship cycle once with guaranteed cross-screen visual consistency.
- **Rejected credible alternatives:**
  1. *Decomposing into 3–4 separate SDD roadmap steps (`ready-for-roadmap`) (`rejected by owner`, Q1, Q7):* Smaller individual PRs and isolated risk per wave, but requires repeating the full SDD stage handoff cycle 4 times.
  2. *UI-only `Timezone` hiding without a DB migration (`rejected by owner`, Q4):* Avoids touching 7 modules and a migration, but leaves dead schema/DTO baggage contradicting the request to cut Timezone completely.
  3. *Global `Cancel` button removal across every `ConfirmDialog` (`rejected by owner`, Q7):* Uniform single-button dialog look, but degrades mobile bottom-sheet confirmation ergonomics and breaks operational floor safety.
- **Outcome:** `ready-for-specify`
- **Next action:** Run `/sdd-specify ui-ux-overhaul-and-guide` (classify size `L` / `standard` route: `specify -> clarify -> ux-flows -> design -> data-model -> screens -> tasks -> plan-tests -> implement -> review -> ship`, anchoring Step 13 in `docs/roadmap.md`).

## 8. Open questions

- **Sidebar motion micro-details in external reference recording `"C:\Users\nazarii\dev\references\wms\Записування 2026-12-29 145706.gif"`:** Only affects exact sidebar collapse/hover transition easing/timing beyond the owner's explicit behavioral rules in §1 and Reference Image 2 | **nonblocking** | Owner can optionally place a copy or short `.mp4`/frames inside the workspace during `/sdd-screens` if custom transition curves beyond standard Tailwind/Motion easing are desired | **Owner:** Nazarii Lesniak.
