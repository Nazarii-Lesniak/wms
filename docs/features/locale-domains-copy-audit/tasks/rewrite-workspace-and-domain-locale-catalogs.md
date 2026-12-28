---
id: T3
title: "Audit and rewrite workspace domain locale catalogs with canonical WMS terms"
layer: "ui"
deps: ["T1"]
blocks: ["T5"]
acs: ["AC-02", "AC-03", "AC-04", "AC-05", "AC-08", "AC-09"]
files_hint: [
  "messages/uk/common.json",
  "messages/en/common.json",
  "messages/uk/auth.json",
  "messages/en/auth.json",
  "messages/uk/workspace.json",
  "messages/en/workspace.json",
  "messages/uk/topology.json",
  "messages/en/topology.json",
  "messages/uk/catalog.json",
  "messages/en/catalog.json",
  "messages/uk/inventory.json",
  "messages/en/inventory.json",
  "messages/uk/inbound.json",
  "messages/en/inbound.json",
  "messages/uk/outbound.json",
  "messages/en/outbound.json",
  "messages/uk/tasks.json",
  "messages/en/tasks.json",
  "messages/uk/audit.json",
  "messages/en/audit.json",
  "messages/uk/analytics.json",
  "messages/en/analytics.json"
]
owner: "Nazarii Lesniak"
estimate: "M"
context_budget: "L"   # justified: covers 6 ACs across 11 domain locale catalogs so canonical terminology stays consistent in one atomic pass
status: "done"
step: "COMMIT"
---

# T3 — Audit and rewrite workspace domain locale catalogs with canonical WMS terms

## Place in the sequence

- **Blocked by:** T1 (split locales & loader) · **Blocks:** T5 (sync tests & verify) · **Wave:** 2 (parallel with T2).
- **Lane:** own lane (`files_hint` covers the 11 non-public domain catalogs, disjoint from T2).

## Why (user story)

> **As a** Receiver, Picker / Storekeeper, Checker, Packer, Loader / Shipper, or Inventory Auditor
> **I want** one consistent, modern WMS vocabulary across inbound receiving, putaway, picking, packing, shipping, inventory, blind cycle counts, and barcode scanning without Ukrainian anglicisms, conflicting synonyms, or inverted translations
> **So that** every floor action, scan prompt, and exception message is immediately clear during a shift.
>
> — `spec.md §4, US-02, verbatim` · full text: [spec.md](../spec.md)

> **As a** Warehouse Manager / Supervisor or WMS Operator / Dispatcher
> **I want** clear, unambiguous labels and plain-language explanations across counterparties, bin holds, batch holds, stock movements, discrepancy adjustments, and dashboards
> **So that** I can manage orders, holds, and audit decisions accurately without decoding internal database jargon.
>
> — `spec.md §4, US-03, verbatim` · full text: [spec.md](../spec.md)

> **As a** Warehouse Owner, System Administrator, or Account Holder
> **I want** consistent Ukrainian and English copy across authentication, onboarding, invitations, account settings, role switching, command-palette search aliases, and Demo Warehouse vs. Custom Warehouse management while keeping functional status indicators intact
> **So that** setting up teams, switching roles, and finding screens work predictably in both languages.
>
> — `spec.md §4, US-04, verbatim` · full text: [spec.md](../spec.md)

This task rewrites all 11 workspace and shared domain catalogs in both `uk` and `en` to enforce the owner-locked canonical WMS vocabulary, natural Ukrainian/English phrasing, plain error messages, and updated `commandPalette` search aliases.

## Inlined context

> **Locked canonical terminology (`spec.md §5 AC-02..AC-04`):**
> - Sandbox / Custom Warehouse → UK: **«Демо-склад»** / **«Власний склад»** (EN: **Demo Warehouse** / **Custom Warehouse**)
> - Soft Freeze / Batch Hold → UK: **«Блокування комірки / Заблокована комірка»** / **«Блокування партії / Заблокована партія»** (EN: **Bin Hold** / **Batch Hold**)
> - Picking / Picker → UK: **«Відбір»** / **«Комплектувальник»** (remove «збирання», «комплектування», «комірник»)
> - Partners → UK: **«Контрагенти»** everywhere (replace all «Партнери»)
> - ASN → UK: **«Поставка»** in UI controls (NO `(ASN)`) / **«Накладна приймання»** in explanations; EN: **ASN**
> - SKU / Base UoM → **«SKU»** / **«Базова од. вим.»**
> - Simulate Scan → UK: **«Тестове сканування»** (unify all 4 variants)
> - Putback → UK: **«Повернення на полицю»**; Short-Pick → UK: **«Нестача при відборі»**
> - Cycle Count → UK: **«Циклічна інвентаризація» / «Перерахунок»** (replace «переоблік»)
> - Lost & Found → UK: **«Коригування залишків» / «Списання та надлишки»**
> - Zero-sum three-counter ledger → UK: **«Журнал руху товарів»** (EN: **Stock Movement Ledger**) with plain 3-state explanation (*в наявності, в резерві, очікується*) and automatic reconciliation.
>
> — `spec.md §5, AC-02..AC-04, abridged` · full text: [spec.md](../spec.md)

> **Hard rule:** Remove unused `app.status` key. Preserve all functional status indicators (`ownerBadge`, document/bin statuses, `VIP`, `404`), preserve all `{placeholder}` variables identically across `uk`/`en`, and keep `commandPalette` aliases static without weakening role filtering or `Inventory Auditor` blind-count redaction. If any newly discovered ambiguous WMS term surfaces, ask the owner with choices before finalizing.
>
> — `spec.md §3, §5 AC-06/AC-09, §6.1, §8, abridged` · full text: [spec.md](../spec.md)

**Fallback:** insufficient or contradicted by the code → read [spec.md](../spec.md) or [idea-brief.md](../idea-brief.md) in full and follow it. Do not guess.

## Data delta

No DB changes.

## API contract

Internal — no API surface.

## Acceptance criteria

### AC-02 — happy path

> **Given** a `Receiver`, `Picker / Storekeeper`, `Checker`, `Packer`, `Loader / Shipper`, or `Inventory Auditor` works across inbound receiving, putaway, picking, packing, shipping, inventory, blind cycle counts, or barcode scanning in Ukrainian or English
> **When** the actor reads screen headings, buttons, form labels, empty states, scan prompts, or operational alerts
> **Then** the system uses one canonical WMS vocabulary everywhere in Ukrainian and English — specifically «Відбір» for picking and «Комплектувальник» for picker, «Поставка» in Ukrainian UI controls (without parenthetical ASN) and «Накладна приймання» in Ukrainian explanations (while keeping «ASN» in English UI), «SKU» and «Базова од. вим.», «Тестове сканування» for simulated barcode scans, «Повернення на полицю» for putback, «Нестача при відборі» for short-pick, «Циклічна інвентаризація» or «Перерахунок» for cycle counting, and «Коригування залишків» or «Списання та надлишки» for discrepancy write-offs — with zero conflicting synonyms or raw English insertions inside Ukrainian operational strings.
>
> — `spec.md §5, AC-02, verbatim` · full text: [spec.md](../spec.md)

### AC-03 — happy path

> **Given** a `Warehouse Manager / Supervisor` or `WMS Operator / Dispatcher` opens counterparties, warehouse topology, stock balances, movement history, discrepancy adjustments, or analytical dashboards in Ukrainian or English
> **When** the actor views labels, explanations, and modal dialogs
> **Then** the system consistently displays «Контрагенти» for partners everywhere, «Блокування комірки» and «Заблокована комірка» (English: «Bin Hold») and «Блокування партії» and «Заблокована партія» (English: «Batch Hold»), and «Журнал руху товарів» (English: «Stock Movement Ledger») accompanied by a plain-language explanation of the three live stock states (available on hand, reserved for orders, and expected in transit) and automatic reconciliation, without exposing internal database or accounting jargon.
>
> — `spec.md §5, AC-03, verbatim` · full text: [spec.md](../spec.md)

### AC-04 — happy path

> **Given** a `Warehouse Owner`, `System Administrator`, or `Account Holder` uses authentication, onboarding, invitations, account settings, warehouse settings, role switching, or the workspace command palette in Ukrainian or English
> **When** the actor views warehouse types, roles, or searches for a screen by its new canonical name
> **Then** the system consistently labels the demonstration space as «Демо-склад» (English: «Demo Warehouse») and tenant spaces as «Власний склад» (English: «Custom Warehouse»), keeps all functional status indicators intact (owner badge, document and bin statuses, priority indicator, current Free-plan badge, and not-found recovery indicator), and matches command-palette queries typed in either Ukrainian or English using the updated canonical terms.
>
> — `spec.md §5, AC-04, verbatim` · full text: [spec.md](../spec.md)

### AC-05 — happy path

> **Given** a `Public Visitor` or `Account Holder` switches the active interface language between Ukrainian and English on any public page, modal dialog, or workspace screen
> **When** the interface re-renders in the selected language
> **Then** every screen across all twelve functional domains (common, public, auth, workspace, topology, catalog, inventory, inbound, outbound, tasks, audit, and analytics) displays complete localized copy with intact dynamic values (such as counts, codes, dates, and warehouse names) and zero untranslated keys or missing fallback strings.
>
> — `spec.md §5, AC-05, verbatim` · full text: [spec.md](../spec.md)

### AC-08 — error

> **Given** a domain catalog introduces a missing translation key, an extra unmatched key, a mismatched dynamic placeholder between Ukrainian and English, or a duplicate top-level namespace across two domain files
> **When** automated catalog validation runs
> **Then** the validation fails immediately and reports the exact domain, key path, and mismatch reason in plain language so broken or asymmetric translations cannot ship; similarly, when an actor triggers any form validation or operational error in the interface, the displayed message explains the problem and next step in plain, jargon-free Ukrainian or English.
>
> — `spec.md §5, AC-08, verbatim` · full text: [spec.md](../spec.md)

### AC-09 — authorization

> **Given** an `Account Holder` holds a restricted role (such as `Picker / Storekeeper` or `Inventory Auditor`) in a `Custom Warehouse`
> **When** the actor opens workspace navigation, operational overview, or the command palette and searches using updated Ukrainian or English canonical terms (such as «Контрагенти», «Коригування залишків», or «Журнал руху товарів»)
> **Then** the system continues to hide unauthorized screens and redact expected stock balances and variance hints for `Inventory Auditor`, ensuring that copy and search-alias updates never expose restricted destinations or blind-count secrets.
>
> — `spec.md §5, AC-09, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [ ] Rewrite `messages/{uk,en}/common.json` (`app`, `common`, `roles`, `notices`, `errors`, `recovery`, `labels`): remove unused `app.status`, replace `roles.picker` («Комплектувальник») and other drifted terms, and simplify technical error/validation copy into plain human guidance.
- [ ] Rewrite `messages/{uk,en}/auth.json` (`auth`, `invite`, `onboarding`, `account`) and `messages/{uk,en}/workspace.json` (`shell`, `staff`, `warehouseSettings`, `warehouses`, `commandPalette`): apply «Демо-склад» / «Власний склад» (EN: Demo Warehouse / Custom Warehouse), remove Ukrainian anglicisms (`Seats`, `Sandbox`, etc.), and update `commandPalette` bilingual search aliases to match all new canonical terms.
- [ ] Rewrite `messages/{uk,en}/topology.json`, `catalog.json` (`catalog`, `partners`), and `inventory.json`: apply «Контрагенти», «Блокування комірки / Заблокована комірка» (Bin Hold), «Блокування партії / Заблокована партія» (Batch Hold), «Базова од. вим.», and «Журнал руху товарів» (Stock Movement Ledger) with plain 3-state explanation; eliminate `staging-комірки`, `static-комірки`, `Bins`, `у статусі open`, and raw DB jargon.
- [ ] Rewrite `messages/{uk,en}/inbound.json`, `outbound.json`, and `tasks.json`: apply «Поставка» (no `(ASN)`) in UK UI controls, «Накладна приймання» in UK explanations, «Відбір», «Комплектувальник», «Тестове сканування», «Повернення на полицю», and «Нестача при відборі».
- [ ] Rewrite `messages/{uk,en}/audit.json` and `analytics.json` (`sandbox`, `overview`, `analytics`): apply «Циклічна інвентаризація» / «Перерахунок», «Коригування залишків» / «Списання та надлишки», «Демо-склад», and clear, non-technical operational descriptions while preserving blind-count wording that never leaks expected balances.

## Edge cases

| Case | Behaviour |
|---|---|
| Restricted role searches updated canonical Ukrainian/English alias in `CommandPalette` | Unauthorized destinations remain omitted; `Inventory Auditor` continues to see redacted blind-count screens. |
| Dynamic interpolation in error or alert strings (e.g. `{count}`, `{code}`, `{warehouse}`) | Placeholder names remain identical between `uk` and `en` and match runtime component calls. |
| Newly discovered ambiguous WMS term during rewrite | Pause and offer choices to the owner before locking the wording. |

## Definition of Done

- [ ] `src/shared/i18n/messages-parity.test.ts` passes with 100% key, placeholder, and non-empty string parity across all 12 domains and confirms `app.status` is removed.
- [ ] Manual grep audit confirms zero remaining drifted synonyms («Партнери», «переоблік», «Соло Sandbox», «Прозорий скоуп», «нульовою сумою», «Редактування очікуваних залишків», «Поставка (ASN)» in UK UI controls).
- [ ] `pnpm typecheck` and `pnpm lint` pass with zero errors.
