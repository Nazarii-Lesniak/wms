---
status: Draft
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-12-29"
feature_size: "XS"
---

# Spec — portfolio-readme-favicons

> **Glossary:** [CONTEXT](../../../CONTEXT.md)
> **Reference module / docs / channels used:** None — only the interview + [CONTEXT](../../../CONTEXT.md) + [architecture-map](../../architecture-map.md).

## 1. Context

Technical recruiters, engineering managers, and potential collaborators evaluating RackLoop as a portfolio project currently land on a repository without a front-page overview, license file, or visual preview, and browse a deployed web application lacking cross-platform adaptive icons and web application identity metadata. Without an immediate, jargon-free explanation of what the warehouse system does, why the author built it from real warehouse floor experience, and how it was engineered using an AI-assisted spec-driven workflow, evaluators cannot assess the project within their first thirty seconds.

With the core bilingual warehouse workflow and public product pages now complete and deployed, the repository needs to serve as a self-contained portfolio showcase alongside a polished browser and mobile installation identity. At the same time, routine repository hygiene gaps — missing package metadata, no pinned runtime version file, no cross-platform line-ending rules protecting binary assets, and an environment ignore pattern that could mask the example environment template — need to be closed before publishing the showcase.

The committed approach delivers a concise, bilingual portfolio front page (English default at the repository root, Ukrainian translation in a dedicated documentation subfolder, shared theme-adaptive visual assets, and an MIT license), a complete modern set of adaptive application icons and web app identity metadata derived from the RackLoop emblem, and minimal repository hygiene files.

## 2. Goals

- Enable any `Public Visitor` evaluating the repository to understand RackLoop's purpose, real-world domain origin, AI-assisted spec-driven engineering process, and live demo path within the first screen.
- Present a consistent, theme-adaptive brand identity across desktop browsers, mobile home screens, and light/dark viewing modes without clipping or legibility loss.
- Align repository licensing, package metadata, runtime pinning, binary line-ending protection, and secret-ignore rules so contributors and evaluators can inspect or run the project cleanly across operating systems.

## 3. Non-goals

- Implementing anonymous or passwordless demo access — entering the `Sandbox Warehouse` continues to require registering as an `Account Holder`.
- Adding open-source community governance scaffolding (contribution guides, issue templates, code of conduct, or automated dependency-update pull-request bots) — out of scope for a solo portfolio repository.
- Recording or hosting long-form walkthrough videos or animated demonstrations in this iteration — deferred as optional future media enhancements.
- Altering warehouse domain workflows, database schemas, or authenticated workspace business rules.

## 4. User stories

### US-01: Bilingual portfolio repository overview

**As a** `Public Visitor`
**I want** to read a concise English portfolio overview at the repository root with a one-click switch to a Ukrainian version
**So that** I can immediately understand what RackLoop does, the author's warehouse background, how it was built with AI coding agents, and how to try the live demo or contact the author

### US-02: Theme-adaptive and language-matched visuals

**As a** `Public Visitor`
**I want** the repository documentation to display light or dark dashboard screenshots matching both my viewing theme and the selected documentation language, paired with the brand emblem
**So that** the product presentation looks polished and demonstrates real bilingual and dark-mode support

### US-03: Adaptive cross-platform application icons

**As a** `Public Visitor`
**I want** the deployed web application to provide adaptive light/dark browser tab icons, a legacy icon fallback, mobile home-screen icons, and an adaptive browser chrome theme color
**So that** tabs, bookmarks, and installed shortcuts remain legible and unclipped on desktop and mobile devices

### US-04: Safe cross-platform repository hygiene

**As an** `Account Holder`
**I want** the repository to pin its runtime version, protect binary assets from line-ending corruption, keep the example environment template trackable while blocking local secret files, and declare consistent license metadata
**So that** local setup and version-control diffs stay clean and safe across operating systems

### US-05: Clear public-versus-authenticated boundary

**As a** `Public Visitor`
**I want** public brand icons, web app identity metadata, and repository documentation to load without sign-in while the documentation accurately states that trying the `Sandbox Warehouse` requires account registration
**So that** there are no broken public assets and no misleading expectations when opening the live demo

## 5. Acceptance criteria

### AC-01 (US-01) — happy path

**Given** a `Public Visitor` opens the repository front page
**When** the `Public Visitor` reads the landing documentation and clicks the language switcher to Ukrainian and back to English
**Then** the repository displays the English portfolio overview by default (including domain origin story, AI-assisted spec-driven workflow summary, key engineering decisions, live demo steps, MIT license link, and author contacts), switches cleanly to the Ukrainian version stored in its dedicated subfolder, and switches back to English with zero broken links

### AC-02 (US-02) — happy path

**Given** a `Public Visitor` views either the English or Ukrainian documentation page in a light or dark color scheme
**When** the page renders the hero visual and brand emblem
**Then** the visitor sees a single theme-appropriate dashboard screenshot in the matching interface language (English interface on the English page, Ukrainian interface on the Ukrainian page) alongside the brand emblem

### AC-03 (US-03) — happy path

**Given** a `Public Visitor` or `Account Holder` opens, bookmarks, or installs the web application on a desktop browser, iOS device, or Android device
**When** the platform resolves application icons and web app identity metadata
**Then** the application provides a light/dark adaptive vector browser tab icon, a multi-size legacy icon fallback, an opaque full-bleed Apple home-screen icon, standard and safe-zone-padded maskable mobile icons, and an adaptive browser chrome theme color derived from the RackLoop emblem

### AC-04 (US-04) — error

**Given** an `Account Holder` or local developer creates a local secret environment file or modifies files on Windows alongside binary icons and screenshots
**When** version-control status and ignore rules are evaluated
**Then** local secret environment files are excluded from tracking, the example environment template remains trackable, and binary icon and screenshot files are never altered by text line-ending conversion

### AC-05 (US-05) — authorization

**Given** a `Public Visitor` has no authenticated session
**When** the `Public Visitor` loads public application icons, web app identity metadata, or follows the documented live-demo steps toward the `Sandbox Warehouse`
**Then** public icons and web app identity metadata are served without requiring authentication, while entering the `Sandbox Warehouse` requires registering and signing in as an `Account Holder`, matching the documented steps

### AC-06 (US-02, US-04) — domain invariant

**Given** both language versions of the repository documentation, the license file, and package metadata exist in the repository
**When** a reviewer verifies the documentation against the repository contents
**Then** every relative link resolves to an existing artifact, the declared license matches MIT consistently across documentation, license file, and package metadata, and every technical claim reflects verified repository behavior

### AC-07 (US-03, US-05) — cross-context

**Given** the application enforces locale routing and authenticated workspace guards across public and private surfaces
**When** a browser or platform requests static application icons or web app identity metadata
**Then** those icon and identity requests are served directly without locale redirection or authentication redirection, while private workspace access guards remain enforced

## 6. Non-functional requirements

| Aspect | Target | Measurement |
|---|---|---|
| Hero screenshot asset weight | ≤ 250 KB per screenshot image | File size check in repository (`docs/readme/assets/`) |
| Vector icon & logo weight | ≤ 5 KB per vector asset | File size check in repository |
| Maskable icon safe zone | Logo fits within central 80% safe circle | Visual inspection of generated maskable icon |
| Relative link integrity | 100% of internal links resolve (0 broken links) | Automated link verification across both README files |
| Static icon & manifest generation | 0 build, typecheck, or lint errors | Automated typecheck, lint, unit test, and production build checks |

## 6.1 Security / privacy

- **Data classification:** public — all documentation, license text, screenshots (captured exclusively from seeded `Sandbox Warehouse` data), and application icons are intentionally public portfolio assets.
- **Personal data touched:** author's own chosen public portfolio contact details (name, portfolio link, LinkedIn profile, contact email) explicitly provided by the owner; zero user or tenant PII.
- **AuthZ/AuthN impact:** none — no new authenticated capabilities or permission boundaries are introduced; public static icons and web app identity metadata bypass session redirects while all private workspace routes retain existing guards.
- **Abuse cases:**
  - Accidental secret exposure: environment ignore rules block local secret files from being committed while preserving the example environment template.
  - Sensitive tenant data in screenshots: all screenshots are captured solely from deterministic `Sandbox Warehouse` baseline data, never from real customer warehouses.
  - Misleading unauthenticated access claims: documentation explicitly states that account registration is required before launching the `Sandbox Warehouse`.
- **Security review:** N/A — XS public documentation, static brand icon assets, and repository configuration with no new authentication boundary, database mutation, or user PII.

## 7. Metrics / KPIs

- **Repository comprehension clarity** — baseline: no repository README (0%), target: 100% of core portfolio sections (overview, domain origin, AI workflow, engineering decisions, demo steps, contacts) present in both English and Ukrainian at release.
- **Cross-platform icon coverage** — baseline: 0 custom application icons and no web app manifest, target: 100% coverage across modern adaptive tab icon, legacy fallback, Apple home-screen icon, Android standard + maskable icons, and adaptive chrome theme color at release.
- **Repository hygiene & build gate** — baseline: missing license, runtime pin, line-ending rules, and package metadata, target: 0 broken internal links, 0 lint/typecheck/build errors, and 100% passing unit tests before PR creation.

## 8. Open questions

<!-- N/A: all scope, licensing, demo registration, media, and repository hygiene decisions were confirmed by the owner during the interview. -->
