import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { loadLocaleMessages } from "@/shared/i18n/load-messages";
import { filterGlossaryEntries, GLOSSARY_TERM_ACRONYMS, GLOSSARY_TERM_IDS } from "../domain";
import { GlossaryClient } from "./glossary-client";
import { GuideClient } from "./guide-client";

const ukMessages = loadLocaleMessages("uk") as Record<string, unknown>;
const enMessages = loadLocaleMessages("en") as Record<string, unknown>;

describe("T11: SCR-14 WMS Glossary and SCR-15 Role-Scoped System Guide (AC-13..AC-16)", () => {
  it("renders SCR-14 WMS Glossary with search input, 2-column layout, all WMS terms, and System Guide CTA", () => {
    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={enMessages} timeZone="UTC">
        <GlossaryClient locale="en" warehouseId="wh-1" />
      </NextIntlClientProvider>,
    );
    expect(html).toContain("WMS Glossary");
    expect(html).toContain("System Guide");
    expect(html).toContain('href="/en/w/wh-1/glossary/guide"');
    expect(html).toContain("FEFO");
    expect(html).toContain("Recount Queue / Stock Recount");
    expect(html).toContain("md:grid-cols-");

    const ukHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="uk" messages={ukMessages} timeZone="UTC">
        <GlossaryClient locale="uk" warehouseId="wh-1" />
      </NextIntlClientProvider>,
    );
    expect(ukHtml).toContain("Довідник WMS");
    expect(ukHtml).toContain("Посібник системи");
    expect(ukHtml).toContain("Черга перерахунків / Контрольний перерахунок");
  });

  it("filters glossary entries case-insensitively in <= 50 ms across titles, definitions, and acronyms", () => {
    const entries = GLOSSARY_TERM_IDS.map((id) => ({
      id,
      term: id,
      definition: `Operational definition for ${id}`,
      acronyms: GLOSSARY_TERM_ACRONYMS[id],
    }));

    const start = performance.now();
    const fefoMatches = filterGlossaryEntries(entries, "FEFO");
    const asnMatches = filterGlossaryEntries(entries, "asn");
    const noneMatches = filterGlossaryEntries(entries, "nonexistent-term-xyz");
    const elapsedMs = performance.now() - start;

    expect(fefoMatches.length).toBeGreaterThan(0);
    expect(asnMatches.length).toBeGreaterThan(0);
    expect(noneMatches).toHaveLength(0);
    expect(elapsedMs).toBeLessThanOrEqual(50);
  });

  it("renders SCR-15 full A-to-Z guide for Admin/Manager/Dispatcher and strictly role-scoped guide for Inventory Auditor", () => {
    const adminHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={enMessages} timeZone="UTC">
        <GuideClient locale="en" warehouseId="wh-1" activeRole="system_administrator" />
      </NextIntlClientProvider>,
    );
    expect(adminHtml).toContain("Full A-to-Z Guide");
    expect(adminHtml).toContain("1. Getting Started, Warehouses &amp; Roles");
    expect(adminHtml).toContain("8. Analytics, Staff &amp; Settings");
    expect(adminHtml).toContain('href="/en/w/wh-1/glossary"');

    const auditorHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={enMessages} timeZone="UTC">
        <GuideClient locale="en" warehouseId="wh-1" activeRole="inventory_auditor" />
      </NextIntlClientProvider>,
    );
    expect(auditorHtml).toContain("Role-Scoped Guide");
    expect(auditorHtml).toContain("Inventory Auditor Workflow");
    expect(auditorHtml).not.toContain("1. Getting Started");
    expect(auditorHtml).not.toContain("8. Analytics, Staff &amp; Settings");
  });
});
