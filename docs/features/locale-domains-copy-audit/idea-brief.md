---
status: Draft
owner: "Nazarii Lesniak"
updated_at: "2026-12-28"
depth: "medium"
---

# Idea brief — locale-domains-copy-audit

## 1. Raw idea

Session prompt (translated to English from the owner's original Ukrainian prompt at the owner's explicit request):

> /sdd-interview
> - The final number of execution stages should be as small as possible. Optimizing and rewriting wording is not as complex a task as writing code with business logic.
> - Also verify whether key terms are used in tests. If so and those words change, make sure to update the tests as well.
> - First and primary task: split the monolithic `en.json` and `uk.json` files into domains with the structure `messages/en/<domain>.json` and `messages/uk/<domain>.json`, in order to better understand and manage text content and languages.
> - `"C:\Users\nazarii\dev\references\wms\softeon-glossary.json"` — glossary of terms from the Softeon website.
> - `"C:\Users\nazarii\dev\references\wms\logimax-glossary.json"` — glossary of terms from the Logimax website.
> - These two files are needed for a general understanding of WMS terms and functions. If terms are missing or inconsistent, it is better to ask me how to name a given term by offering choices. You can also check online for a Ukrainian WMS terminology glossary to match modern standards.
> - I need a full audit of the text content of my project in the locale files. This also covers pages such as `http://localhost:3000/en/features`, `http://localhost:3000/en/pricing`, and others (including modal dialogs).
> - Right now this text reads very artificially, machine-generated.
> - Many unnecessary terms, complex definitions, and constructions are used (for example, "Interactive concept simulation", "Three-counter zero-sum ledger"), anglicisms (for example, "Solo Sandbox warehouse", "Transparent scope", etc.) in the Ukrainian translation, and different terms are used for the same meaning in different parts of the project.
> - Check all glossary files present in the project and, if needed, update the terms in them later so that one consistent terminology is used across the entire project.
> - Check whether all auxiliary indicators (for example, "Concept / Coming soon (simulation)") are necessary. If they are redundant, remove them from the project altogether.
> - All text must be clear to the user (for example, "Seamless operational loop: Every movement between receiving, racks, and shipping is recorded in an immutable zero-sum ledger."). Who even knows what "zero-sum" means? All such text definitions must be reworked into clearer wording.
> - I want all your suggestions and observations.
> - Build an execution plan for all of these tasks following the `/sdd` methodology.

## 2. Problem

- **Monolithic locale catalogs (`source-verified`, `messages/en.json`, `messages/uk.json`):** Both files hold 1,751 leaf keys across 34 top-level namespaces (~2,059 lines each), making content review, translation auditing, and domain ownership difficult to manage.
- **Artificial copy, technical jargon, anglicisms, mistranslations, and inconsistent terminology (`owner-reported`; `source-verified` across `messages/uk.json`, `messages/en.json`, `src/app/[locale]/*`, `src/shared/ui/simulated-upgrade-dialog.tsx`):**
  - Public and workspace UI text leaks internal engineering jargon (*"Трьохлічильниковий журнал з нульовою сумою"*, *"SKIP LOCKED"*, *"PostgreSQL transaction locks"*, *"Інтерактивна концепт-симуляція"*).
  - Ukrainian copy mixes heavy anglicisms (*"Соло Sandbox-склад"*, *"Прозорий скоуп"*, *"Seats"*, *"Bins"*, *"staging-комірки"*, *"static-комірки"*, *"у статусі open"*) and contains a meaning-inverting mistranslation (*"Редактування очікуваних залишків"* instead of hiding/redacting expected stock in `features.pillars.auditBody`).
  - Identical domain concepts use conflicting Ukrainian terms across modules (`Soft Freeze` uses 3 variants; `Picking` uses 3 variants; `Partners` uses 2; `Cycle Count` uses 2; `Simulate Scan` uses 4; `Sandbox Warehouse` uses 3).
  - Redundant decorative `StatusBadge` indicators (`features.exclusionsBadge`, `pricing.paidBadge`, `simulatedUpgrade.badgeDisclose`/`badgeConfirmed`, and unused `app.status`) clutter public pages and dialogs.
- **Desired observable outcome (`owner-accepted`, Q1–Q4):** Split `messages/` into 12 per-domain files (`messages/en/<domain>.json`, `messages/uk/<domain>.json`) backed by a single shared loader while keeping existing `t(...)` namespace keys intact, rewrite all `uk` and `en` UI copy into clear, natural SaaS & WMS language using the locked canonical terminology, remove redundant decorative indicators, enrich `CONTEXT.md` with canonical UK/EN UI display labels, and update all affected unit and Playwright E2E tests — delivered via the minimal SDD `quick` route (`specify -> tasks -> implement -> ship`) as Roadmap Step 11.

## 3. Users

- **Public visitors, evaluators, and small-warehouse teams (`owner-reported`; `source-verified`, `docs/idea-brief.md` §3):** Read landing, `/features`, `/pricing`, modals, and operational workspace screens in Ukrainian (`uk`) or English (`en`) and expect plain, consistent warehouse terminology rather than database/implementation jargon.
- **Project owner / maintainer (`owner-reported`):** Needs modular per-domain locale files and a single canonical glossary so future copy edits and reviews are fast and unambiguous.

## 4. Why now

- **Trigger (`owner-reported`; `source-verified`, `docs/roadmap.md`):** All 10 MVP roadmap steps (including Step 10 landing/pricing/brand) are now `shipped`, exposing accumulated terminology drift and overly technical copy across the full bilingual surface; refactoring locales and copy before external showcase has low logic risk and high presentation impact.

## 5. Out of scope

**Confirmed exclusions and constraints (`owner-accepted`, Q1–Q4):**
- **No business-logic, DB schema, or API contract changes:** Scope is strictly locale architecture refactoring (`messages/{en,uk}/<domain>.json`), bilingual UI copy & terminology rewrite, removal of redundant decorative `StatusBadge` indicators, glossary alignment (`CONTEXT.md`), and syncing affected unit/E2E tests. Code identifiers, DB columns, enum values, and URL routes remain unchanged.
- **SDD process constraint (`owner-accepted`, Q1):** Preserve historical MVP `docs/idea-brief.md` intact; anchor this initiative as Step 11 in `docs/roadmap.md` with its feature brief at `docs/features/locale-domains-copy-audit/idea-brief.md`, following the minimal `quick` route (`specify -> tasks -> implement -> ship`) — skipping `clarify`, `design`, `sequences`, `data-model`, `api`, `ux-flows`, and `screens`.
- **Public positioning & decorative indicators (`owner-accepted`, Q2):** Use natural SaaS product language (no internal engineering jargon such as *"zero-sum"*, *"SKIP LOCKED"*, *"PostgreSQL locks"*, or repetitive *"portfolio / concept simulation"* labels); remove decorative badges (`features.exclusionsBadge`, `pricing.paidBadge`, `simulatedUpgrade.badgeDisclose`, `simulatedUpgrade.badgeConfirmed`, and unused `app.status`); keep only a plain human explanation inside the Paid (`$19.99`) upgrade modal that billing is not connected yet (demo preview, no real charges). Functional workspace status badges (`ownerBadge`, order/bin statuses, `VIP`, `freeCurrentBadge`, `404`) stay intact with cleaned-up wording.
- **Canonical terminology (`owner-accepted`, Q3):**
  - `Sandbox Warehouse` / `Custom Warehouse` -> UK: **«Демо-склад»** / **«Власний склад»** (EN: **Demo Warehouse** / **Custom Warehouse**).
  - `Soft Freeze` / `Batch Hold` -> UK: **«Блокування комірки / Заблокована комірка»** / **«Блокування партії / Заблокована партія»** (EN: **Bin Hold** / **Batch Hold**).
  - `Picking` / `Picker` -> UK: **«Відбір»** (process) / **«Комплектувальник»** (role) everywhere (remove *«збирання»*, *«комплектування»*, *«комірник»*).
  - `Partners` -> UK: **«Контрагенти»** everywhere (replace all *«Партнери»*).
  - `ASN` -> UK: **«Поставка (ASN)»** in UI / **«Накладна приймання (ASN)»** in explanations.
  - `SKU` -> keep **«SKU»**; `Base UoM` -> **«Базова од. вим.»**.
  - `Simulate Scan` -> UK: **«Тестове сканування»** (unify all 4 variants).
  - `Putback` -> UK: **«Повернення на полицю»**; `Short-Pick` -> **«Нестача при відборі»**; `Cycle Count` -> **«Циклічна інвентаризація» / «Перерахунок»** (replace *«переоблік»*); `Lost & Found` -> **«Коригування залишків» / «Списання та надлишки»**.
  - `Zero-sum three-counter ledger` -> UK: **«Журнал руху товарів»** with plain explanation of the three live balances (*в наявності, в резерві, очікується*) and automatic reconciliation (EN: **Stock Movement Ledger** with plain three-state balance explanation).
- **12-file domain split & `CONTEXT.md` rule (`owner-accepted`, Q4):**
  - Split `messages/{en,uk}.json` into 12 domain files per locale (`common`, `public`, `auth`, `workspace`, `topology`, `catalog`, `inventory`, `inbound`, `outbound`, `tasks`, `audit`, `analytics`), merged via one shared loader in `src/shared/i18n/` so existing `t(...)` namespace keys remain unchanged across components.
  - Update root `CONTEXT.md` by adding canonical UK + EN UI display labels to glossary entries and removing awkward jargon from prose while retaining technical/historical term names in parentheses so prior feature specs remain readable.

## 6. Risks

- **Weakest consequential assumption (`assumption`):** Rewriting copy across 1,751 keys and removing decorative badges may break exact-string assertions in unit or Playwright E2E tests beyond the 26 files that read `messages/*.json` directly. Mitigated by running full Vitest + Playwright suites and updating all text-coupled assertions in the same implementation pass.
- **Reversibility & operational ownership (`owner-accepted`):** Fully reversible via Git (no DB migrations, auth, or public API contract changes). Owned by Nazarii Lesniak. Inline risk check performed; independent `devils-advocate` critique skipped because there are no access, data, or hard-to-reverse contract risks.

**Evidence ledger:**

| Claim / Question | Class | Source / Origin | Finding / Limit |
| :--- | :--- | :--- | :--- |
| Locale catalogs contain 1,751 leaf keys across 34 namespaces; 26 test files read monolithic JSON directly | `source-verified` | `messages/uk.json`, `messages/en.json`, `git grep "messages/"` (2026-12-28) | Splitting requires a shared `src/shared/i18n/` loader imported by `request.ts` and tests; keeping merged runtime namespace keys avoids component key churn |
| Single project glossary exists at repo root (`CONTEXT.md`, 54 terms); no per-feature glossaries | `source-verified` | `CONTEXT.md`, recursive `docs/` scan (2026-12-28) | Aligning glossary terms touches one canonical file |
| Redundant decorative badges exist on `/features`, `/pricing`, and `SimulatedUpgradeDialog`; all public copy comes from `t(...)` | `source-verified` | `src/app/[locale]/features/page.tsx:114`, `pricing/page.tsx:184`, `page.tsx`, `src/shared/ui/simulated-upgrade-dialog.tsx:51-55` (2026-12-28) | Removing decorative badges touches 3 components + corresponding unit/E2E tests |
| WMS industry terminology (ASN, Directed Putaway, Discrete Picking, Cycle Counting, Lot/Batch Control, Bin Location) | `source-verified` | `C:\Users\nazarii\dev\references\wms\softeon-glossary.json`, `logimax-glossary.json` (inspected 2026-12-28) | Grounded English WMS definitions; confirms plain terms (`Bin Location`, `Cycle Counting`, `Lot/Batch Hold`) over internal engineering jargon |
| Ukrainian WMS standard terminology (комірка, приймання, відбір, циклічна інвентаризація, акт розбіжностей) | `source-verified` | Web search across `jungheinrich.ua`, `winhub.com.ua`, `tqm.com.ua` (2026-12-28) | Confirms natural Ukrainian logistics terms; owner confirmed canonical picks in Q3 |

## 7. Recommendation

- **Chosen direction (`owner-accepted`, Q1–Q4):** Add Roadmap Step 11 (`locale-domains-copy-audit`, size `S`, route `quick`) and execute in 4 minimal SDD stages (`specify -> tasks -> implement -> ship`):
  1. Refactor `messages/en.json` and `messages/uk.json` into 12 paired domain files (`messages/{en,uk}/<domain>.json`) with one shared loader in `src/shared/i18n/` and 100% recursive key parity checks.
  2. Perform a full bilingual (`uk` + `en`) copy audit and rewrite across all 12 domain files (including `/`, `/features`, `/pricing`, `SimulatedUpgradeDialog`, and all workspace screens/modals/errors) applying the owner-locked SaaS tone and canonical WMS terminology.
  3. Remove the redundant decorative `StatusBadge` elements (`features.exclusionsBadge`, `pricing.paidBadge`, `simulatedUpgrade.badgeDisclose`/`badgeConfirmed`) and unused `app.status` key.
  4. Update `CONTEXT.md` with canonical UK/EN UI labels and sync all affected unit and Playwright E2E test assertions.
- **Observable intended result:** `messages/en/` and `messages/uk/` each contain 12 cleanly organized domain JSON files with 100% key parity; every public page, modal, and workspace screen reads naturally in Ukrainian and English with zero engineering jargon, zero mistranslations, zero redundant decorative badges, and 100% consistent WMS terminology backed by `CONTEXT.md`; all Vitest and Playwright tests pass.
- **Major tradeoff:** Keeping existing merged `next-intl` namespace keys (`t("pricing.title")`, etc.) slightly decouples file names from top-level key names for grouped domains (`common`, `public`, `auth`, `workspace`, `catalog`, `analytics`), in exchange for zero component key-rename churn and minimal execution stages.
- **Rejected credible alternatives:**
  1. *34 one-namespace-per-file split or ~16 micro-files (`rejected by owner`, Q4):* Creates tiny 3–10 key files with higher maintenance overhead.
  2. *Keeping portfolio/concept-simulation framing or decorative badges (`rejected by owner`, Q2):* Preserves the artificial tone the owner wants eliminated.
  3. *Full SDD standard/full pipeline (`clarify` + `design` + `sequences` + `data-model` + `api` + `screens`) (`rejected by owner`, Q1):* Unnecessary ceremony for a zero-schema, zero-API copy and i18n refactor.
- **Outcome:** `ready-for-specify`
- **Next action:** Run `/sdd-specify locale-domains-copy-audit` (classify as size `S` / `quick` route, then `tasks -> implement -> ship`; Step 11 is already anchored in `docs/roadmap.md`).

## 8. Open questions

None identified.
