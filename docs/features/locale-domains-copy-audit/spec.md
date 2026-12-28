---
status: Draft
owner: "Nazarii Lesniak"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-12-28"
feature_size: "S"
---

# Spec — locale-domains-copy-audit

> **Glossary:** [CONTEXT](../../../CONTEXT.md)
> **Reference module / docs / channels used:** [idea-brief.md](./idea-brief.md), [architecture-map.md](../../architecture-map.md), [design-system.md](../../design-system.md)

## 1. Context

`RackLoop` currently stores all bilingual (`uk` default, `en`) interface copy in two monolithic locale catalogs (1,751 leaf keys across 34 namespaces each). Over ten completed roadmap steps, the user-facing text accumulated artificial, machine-translated phrasing, internal engineering jargon exposed directly to end users (such as "zero-sum three-counter ledger" and database lock terminology), heavy anglicisms in Ukrainian, a meaning-inverting mistranslation of blind-count redaction, and conflicting Ukrainian terms for identical warehouse concepts across modules. Public product and pricing surfaces also display redundant decorative status badges that add visual clutter without conveying live operational state.

This initiative runs immediately after all ten MVP roadmap steps reached `shipped` status (Step 11 on the roadmap). With the full operational surface now live, refactoring the locale architecture and auditing every bilingual string before external showcase delivers high usability and presentation value with zero business-logic or schema risk.

The committed approach splits each language's monolithic catalog into twelve domain-scoped locale files loaded through a single shared localization loader (preserving all existing runtime translation namespace keys so screen bindings remain stable), rewrites all Ukrainian and English copy into natural SaaS and modern WMS terminology locked by the owner, removes the redundant decorative public/dialog badges while keeping a plain human demo-preview disclosure inside the simulated paid upgrade dialog, enriches the project glossary (`CONTEXT.md`) with canonical Ukrainian and English display labels, and updates all text-coupled automated tests.

Traceability: reuses owner-accepted decisions, scope boundaries, canonical terminology table, and source-verified evidence from [idea-brief.md](./idea-brief.md) (`§2`–`§7`), respects the microcopy and functional badge canon in [design-system.md](../../design-system.md), preserves the simulated-upgrade honesty invariant from [landing-pricing-brand/spec.md](../landing-pricing-brand/spec.md) (`AC-04`), and grounds domain wording in the inspected external WMS reference glossaries (`softeon-glossary.json`, `logimax-glossary.json`) and Ukrainian logistics standards.

## 2. Goals

- Organize all bilingual interface copy into twelve clear, domain-scoped locale catalogs per language with guaranteed key and placeholder parity, making ongoing copy governance fast and unambiguous.
- Replace artificial wording, internal engineering jargon, Ukrainian anglicisms, mistranslations, and terminology drift across every public page, modal, and workspace screen with clear, consistent, modern Ukrainian and English WMS language.
- Eliminate redundant decorative status indicators on public and upgrade-preview surfaces while preserving every functional operational status badge and honest demo-preview billing disclosure.
- Align the project glossary (`CONTEXT.md`) and all automated test suites with the locked canonical terminology and domain-scoped locale structure so future changes cannot silently reintroduce drift.

## 3. Non-goals

- Modifying database schemas, migrations, API contracts, URL routes, business logic, or internal code/enum identifiers — excluded because this is strictly a localization-structure, copy-quality, glossary, and test-alignment initiative (`idea-brief.md` `§5`).
- Renaming runtime translation namespace keys across UI components — excluded to avoid unnecessary component churn when twelve grouped domain files can merge cleanly into the existing namespace map.
- Removing functional operational badges (such as document/order/bin statuses, `VIP`, `Warehouse Owner`, current Free-plan badge, or `404` recovery indicator) or adding real payment/billing flows — excluded because functional state clarity and the zero-cost simulated upgrade invariant remain required (`design-system.md`, `idea-brief.md` `§5`).
- Altering historical MVP discovery records (`docs/idea-brief.md`) or past feature specifications — excluded to preserve audit history; `CONTEXT.md` retains technical/historical term names in parentheses alongside the new canonical display labels.

## 4. User stories

### US-01: Read Clear Public Product and Pricing Pages

**As a** Public Visitor or Account Holder
**I want** to browse the landing page, product overview, pricing comparison, and simulated upgrade dialog in natural Ukrainian or English without internal engineering jargon or redundant decorative status badges, while still seeing a plain explanation that paid billing is a demo preview with no real charges
**So that** I immediately understand what `RackLoop` does and how plans compare without technical confusion or visual clutter.

### US-02: Execute Floor and Inventory Operations Using Standard WMS Terms

**As a** Receiver, Picker / Storekeeper, Checker, Packer, Loader / Shipper, or Inventory Auditor
**I want** one consistent, modern WMS vocabulary across inbound receiving, putaway, picking, packing, shipping, inventory, blind cycle counts, and barcode scanning without Ukrainian anglicisms, conflicting synonyms, or inverted translations
**So that** every floor action, scan prompt, and exception message is immediately clear during a shift.

### US-03: Supervise Warehouses, Counterparties, and Analytics Clearly

**As a** Warehouse Manager / Supervisor or WMS Operator / Dispatcher
**I want** clear, unambiguous labels and plain-language explanations across counterparties, bin holds, batch holds, stock movements, discrepancy adjustments, and dashboards
**So that** I can manage orders, holds, and audit decisions accurately without decoding internal database jargon.

### US-04: Configure Workspaces, Staff, and Demo Environments Unambiguously

**As a** Warehouse Owner, System Administrator, or Account Holder
**I want** consistent Ukrainian and English copy across authentication, onboarding, invitations, account settings, role switching, command-palette search aliases, and Demo Warehouse vs. Custom Warehouse management while keeping functional status indicators intact
**So that** setting up teams, switching roles, and finding screens work predictably in both languages.

### US-05: Switch Languages Seamlessly Across Domain-Scoped Catalogs

**As a** Public Visitor or Account Holder
**I want** every public and workspace surface backed by domain-scoped bilingual catalogs to render complete, structurally aligned Ukrainian and English text with intact dynamic values and glossary-aligned terminology
**So that** switching languages never shows missing keys, broken placeholders, or contradictory terms across any module.

## 5. Acceptance criteria

### AC-01 (US-01) — happy path

**Given** a `Public Visitor` or `Account Holder` opens the public landing page, the product overview page, or the pricing page in Ukrainian or English
**When** the page finishes rendering
**Then** all visible copy reads in natural product language without internal engineering jargon (no zero-sum ledger jargon, database locking terms, or repetitive portfolio-concept phrasing), without Ukrainian anglicisms, with the blind-count redaction description accurately explaining that expected stock balances are hidden from auditors rather than edited, and without the redundant decorative status badges on the product overview exclusions section or the Paid plan card (while preserving the current Free-plan badge and all interactive navigation controls).

### AC-02 (US-02) — happy path

**Given** a `Receiver`, `Picker / Storekeeper`, `Checker`, `Packer`, `Loader / Shipper`, or `Inventory Auditor` works across inbound receiving, putaway, picking, packing, shipping, inventory, blind cycle counts, or barcode scanning in Ukrainian or English
**When** the actor reads screen headings, buttons, form labels, empty states, scan prompts, or operational alerts
**Then** the system uses one canonical WMS vocabulary everywhere in Ukrainian and English — specifically «Відбір» for picking and «Комплектувальник» for picker, «Поставка» in Ukrainian UI controls (without parenthetical ASN) and «Накладна приймання» in Ukrainian explanations (while keeping «ASN» in English UI), «SKU» and «Базова од. вим.», «Тестове сканування» for simulated barcode scans, «Повернення на полицю» for putback, «Нестача при відборі» for short-pick, «Циклічна інвентаризація» or «Перерахунок» for cycle counting, and «Коригування залишків» or «Списання та надлишки» for discrepancy write-offs — with zero conflicting synonyms or raw English insertions inside Ukrainian operational strings.

### AC-03 (US-03) — happy path

**Given** a `Warehouse Manager / Supervisor` or `WMS Operator / Dispatcher` opens counterparties, warehouse topology, stock balances, movement history, discrepancy adjustments, or analytical dashboards in Ukrainian or English
**When** the actor views labels, explanations, and modal dialogs
**Then** the system consistently displays «Контрагенти» for partners everywhere, «Блокування комірки» and «Заблокована комірка» (English: «Bin Hold») and «Блокування партії» and «Заблокована партія» (English: «Batch Hold»), and «Журнал руху товарів» (English: «Stock Movement Ledger») accompanied by a plain-language explanation of the three live stock states (available on hand, reserved for orders, and expected in transit) and automatic reconciliation, without exposing internal database or accounting jargon.

### AC-04 (US-04) — happy path

**Given** a `Warehouse Owner`, `System Administrator`, or `Account Holder` uses authentication, onboarding, invitations, account settings, warehouse settings, role switching, or the workspace command palette in Ukrainian or English
**When** the actor views warehouse types, roles, or searches for a screen by its new canonical name
**Then** the system consistently labels the demonstration space as «Демо-склад» (English: «Demo Warehouse») and tenant spaces as «Власний склад» (English: «Custom Warehouse»), keeps all functional status indicators intact (owner badge, document and bin statuses, priority indicator, current Free-plan badge, and not-found recovery indicator), and matches command-palette queries typed in either Ukrainian or English using the updated canonical terms.

### AC-05 (US-05) — happy path

**Given** a `Public Visitor` or `Account Holder` switches the active interface language between Ukrainian and English on any public page, modal dialog, or workspace screen
**When** the interface re-renders in the selected language
**Then** every screen across all twelve functional domains (common, public, auth, workspace, topology, catalog, inventory, inbound, outbound, tasks, audit, and analytics) displays complete localized copy with intact dynamic values (such as counts, codes, dates, and warehouse names) and zero untranslated keys or missing fallback strings.

### AC-06 (US-05) — domain invariant

**Given** the bilingual localization catalog is organized into twelve domain-scoped catalogs per language (common, public, auth, workspace, topology, catalog, inventory, inbound, outbound, tasks, audit, and analytics) loaded through one shared loader
**When** automated parity verification runs across Ukrainian and English catalogs
**Then** both languages contain identical domain files and identical leaf translation keys with zero duplicate top-level namespaces across domain files, identical dynamic interpolation placeholders on every paired string, zero obsolete monolithic catalog files remaining, and zero unused decorative status keys left behind.

### AC-07 (US-01) — domain invariant

**Given** a `Public Visitor` or `Account Holder` opens the simulated Paid plan upgrade dialog from the pricing page in Ukrainian or English
**When** the actor inspects the initial dialog step and confirms the demo preview
**Then** neither step displays redundant decorative concept or simulation badges, both steps explain in plain human language that billing is not connected yet and that this is a demo preview with zero real charges and zero payment inputs, and confirming never alters the actor's real Free-tier quotas or plan label.

### AC-08 (US-05) — error

**Given** a domain catalog introduces a missing translation key, an extra unmatched key, a mismatched dynamic placeholder between Ukrainian and English, or a duplicate top-level namespace across two domain files
**When** automated catalog validation runs
**Then** the validation fails immediately and reports the exact domain, key path, and mismatch reason in plain language so broken or asymmetric translations cannot ship; similarly, when an actor triggers any form validation or operational error in the interface, the displayed message explains the problem and next step in plain, jargon-free Ukrainian or English.

### AC-09 (US-02, US-04) — authorization

**Given** an `Account Holder` holds a restricted role (such as `Picker / Storekeeper` or `Inventory Auditor`) in a `Custom Warehouse`
**When** the actor opens workspace navigation, operational overview, or the command palette and searches using updated Ukrainian or English canonical terms (such as «Контрагенти», «Коригування залишків», or «Журнал руху товарів»)
**Then** the system continues to hide unauthorized screens and redact expected stock balances and variance hints for `Inventory Auditor`, ensuring that copy and search-alias updates never expose restricted destinations or blind-count secrets.

### AC-10 (US-03, US-05) — cross-context

**Given** canonical Ukrainian and English display labels are locked across all twelve domain catalogs and decorative badges are removed from public surfaces
**When** the project glossary, workspace command-palette aliases, and all automated verification suites run together
**Then** every glossary entry reflects the canonical Ukrainian and English display labels (retaining historical technical names in parentheses for backward readability of prior specs), every automated test loads translations through the shared domain loader, and all text-coupled unit and end-to-end assertions pass against the updated copy with zero stale-term failures.

## 6. Non-functional requirements

| Aspect | Target | Measurement |
|---|---|---|
| Bilingual key & placeholder parity | `100%` (0 missing/extra keys, 0 placeholder mismatches, 0 duplicate top-level namespaces across the 12 domain catalogs) | Existing localization parity test suite updated for domain catalogs |
| Automated build, lint, typecheck & test pass rate | `100%` (0 lint/type errors, 100% pass rate across existing unit and E2E suites) | Local and CI test/build runs before merge |
| Bundle & visual stability ceiling | `0` new runtime dependencies; `CLS <= 0.1` preserved | Production build output and existing Playwright E2E checks |
| Canonical terminology consistency | `0` known terminology conflicts or mistranslations remaining in UI copy | Owner and reviewer copy audit against the locked terminology table before merge |

## 6.1 Security / privacy

- **Data classification:** `public` — UI copy, locale catalogs, and project glossary contain zero tenant records, credentials, or personal data.
- **Personal data touched:** `none`.
- **AuthZ/AuthN impact:** `none` — no permission rules or role boundaries change; existing role filtering in workspace navigation and command palette and `Inventory Auditor` blind-count redaction remain enforced unchanged.
- **Abuse cases:**
  - *Cross-tenant / role leak via search aliases:* command-palette aliases remain static in-memory navigation labels with zero entity or tenant queries; unauthorized destinations remain omitted and server-side access denial remains enforced.
  - *Blind-count secrecy leak:* `Inventory Auditor` redaction remains intact after copy and alias updates, never revealing expected stock balances or variance hints.
  - *Deceptive billing / credential harvesting on pricing preview:* simulated upgrade dialog collects zero payment or card inputs and discloses plainly in human language that billing is not connected.
- **Security review:** `N/A — S-sized localization, copy, and glossary refactor with zero schema, auth, API, or PII changes.`

## 7. Metrics / KPIs

- **Locale catalog modularity** — baseline: `2` monolithic files (`~2,059` lines each, `34` mixed namespaces); target: `24` domain-scoped files (`12` per language) with `100%` parity and `0` monolithic files remaining at merge.
- **Terminology & copy defect count** — baseline: `7` multi-variant Ukrainian terminology drifts, `1` meaning-inverting audit translation, `4` redundant decorative public/dialog badges + `1` unused status key; target: `0` terminology conflicts, `0` mistranslations, `0` redundant decorative badges, and `0` banned internal-jargon phrases in UI copy at merge.
- **Glossary & test suite alignment** — baseline: `26` test files directly reading monolithic locale files and `54` `CONTEXT.md` terms lacking canonical UK/EN UI labels; target: `100%` of locale-reading tests migrated to the shared domain loader, `100%` of UI-facing `CONTEXT.md` terms annotated with canonical UK/EN labels, and `100%` green unit and E2E test suites at merge.

## 8. Open questions

<!-- N/A: zero open questions — all domain grouping, canonical terminology, decorative badge removal, and glossary alignment decisions are resolved with the owner. Any newly discovered ambiguous WMS term during copy rewriting is escalated to the owner inline during implementation per docs/design-system.md microcopy approval rules. -->
