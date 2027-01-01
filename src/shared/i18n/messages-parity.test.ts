import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  extractMessagePlaceholders,
  LOCALE_DOMAINS,
  loadLocaleDomainCatalogs,
  loadLocaleMessages,
  mergeLocaleDomainCatalogs,
} from "./load-messages";

const REPO_ROOT = path.resolve(import.meta.dirname, "../../..");

function collectLeafEntries(record: Record<string, unknown>, prefix = ""): Map<string, string> {
  const entries = new Map<string, string>();
  for (const [key, value] of Object.entries(record)) {
    const nextPath = prefix ? `${prefix}.${key}` : key;
    if (typeof value === "object" && value !== null && !Array.isArray(value)) {
      for (const [childKey, childValue] of collectLeafEntries(
        value as Record<string, unknown>,
        nextPath,
      )) {
        entries.set(childKey, childValue);
      }
    } else if (typeof value === "string") {
      entries.set(nextPath, value);
    }
  }
  return entries;
}

describe("Domain-scoped bilingual locale catalogs & shared loader (AC-05, AC-06, AC-08)", () => {
  it("stores exactly 13 paired domain JSON files per language including guide and removes monolithic catalogs", () => {
    expect(LOCALE_DOMAINS).toHaveLength(13);
    expect(LOCALE_DOMAINS).toContain("guide");
    expect(fs.existsSync(path.join(REPO_ROOT, "messages/en.json"))).toBe(false);
    expect(fs.existsSync(path.join(REPO_ROOT, "messages/uk.json"))).toBe(false);

    const expectedFiles = [...LOCALE_DOMAINS].map((domain) => `${domain}.json`).sort();
    const enFiles = fs
      .readdirSync(path.join(REPO_ROOT, "messages/en"))
      .filter((name) => name.endsWith(".json"))
      .sort();
    const ukFiles = fs
      .readdirSync(path.join(REPO_ROOT, "messages/uk"))
      .filter((name) => name.endsWith(".json"))
      .sort();

    expect(enFiles).toEqual(expectedFiles);
    expect(ukFiles).toEqual(expectedFiles);
  });

  it("maintains 100% leaf-key and placeholder parity per domain and across merged catalogs", () => {
    const ukDomains = loadLocaleDomainCatalogs("uk");
    const enDomains = loadLocaleDomainCatalogs("en");

    for (const domain of LOCALE_DOMAINS) {
      const ukEntries = collectLeafEntries(ukDomains[domain]);
      const enEntries = collectLeafEntries(enDomains[domain]);

      expect(
        Array.from(ukEntries.keys()).sort(),
        `Leaf key mismatch in domain "${domain}"`,
      ).toEqual(Array.from(enEntries.keys()).sort());

      for (const [keyPath, ukValue] of ukEntries) {
        const enValue = enEntries.get(keyPath) ?? "";
        expect(
          extractMessagePlaceholders(ukValue),
          `Placeholder mismatch in domain "${domain}" at "${keyPath}"`,
        ).toEqual(extractMessagePlaceholders(enValue));
      }
    }

    const ukMerged = loadLocaleMessages("uk");
    const enMerged = loadLocaleMessages("en");
    expect(Array.from(collectLeafEntries(ukMerged).keys()).sort()).toEqual(
      Array.from(collectLeafEntries(enMerged).keys()).sort(),
    );
  });

  it("fails immediately with a descriptive error when two domain catalogs define a duplicate top-level namespace", () => {
    expect(() =>
      mergeLocaleDomainCatalogs([
        { domain: "common", messages: { shared: { title: "One" } } },
        { domain: "public", messages: { shared: { title: "Two" } } },
      ]),
    ).toThrow(/Duplicate top-level locale namespace "shared".*common.*public/i);
  });

  it("extracts sorted unique dynamic interpolation placeholders accurately", () => {
    expect(
      extractMessagePlaceholders("Moved {quantity} units of {sku} to {location} ({quantity})"),
    ).toEqual(["location", "quantity", "sku"]);
    expect(extractMessagePlaceholders("Plain label without placeholders")).toEqual([]);
  });

  it("keeps core RackLoop public and workspace namespaces present after domain merge", () => {
    const uk = loadLocaleMessages("uk");
    const en = loadLocaleMessages("en");

    const ukAccount = uk.account as Record<string, string>;
    const enAccount = en.account as Record<string, string>;
    expect(ukAccount.pricingLink).toBeDefined();
    expect(enAccount.pricingLink).toBeDefined();
    expect((ukAccount.pricingLink ?? "").toLowerCase()).not.toContain("скоро");
    expect((enAccount.pricingLink ?? "").toLowerCase()).not.toContain("coming soon");

    const ukApp = uk.app as Record<string, string>;
    const enApp = en.app as Record<string, string>;
    expect(ukApp.title).toContain("RackLoop");
    expect(enApp.title).toContain("RackLoop");

    for (const namespace of [
      "landing",
      "features",
      "pricing",
      "simulatedUpgrade",
      "commandPalette",
      "recovery",
      "seo",
      "footer",
    ]) {
      expect(uk[namespace]).toBeDefined();
      expect(en[namespace]).toBeDefined();
    }
  });

  it("removes redundant decorative public and upgrade-dialog badge keys while keeping freeCurrentBadge (AC-01, AC-07)", () => {
    for (const locale of ["uk", "en"] as const) {
      const messages = loadLocaleMessages(locale);
      const features = messages.features as Record<string, unknown>;
      const pricing = messages.pricing as Record<string, unknown>;
      const simulatedUpgrade = messages.simulatedUpgrade as Record<string, unknown>;

      expect(features.exclusionsBadge).toBeUndefined();
      expect(pricing.paidBadge).toBeUndefined();
      expect(pricing.freeCurrentBadge).toBeDefined();
      expect(simulatedUpgrade.badgeDisclose).toBeUndefined();
      expect(simulatedUpgrade.badgeConfirmed).toBeUndefined();
    }
  });

  it("removes unused app.status key and syncs commandPalette canonical aliases (AC-04, AC-06)", () => {
    for (const locale of ["uk", "en"] as const) {
      const messages = loadLocaleMessages(locale);
      const app = messages.app as Record<string, unknown>;
      const commandPalette = messages.commandPalette as {
        aliases: Record<string, string>;
      };

      expect(app.status).toBeUndefined();
      expect((commandPalette.aliases.partners ?? "").toLowerCase()).toContain("контрагенти");
      expect((commandPalette.aliases.outbound ?? "").toLowerCase()).toContain("відбір");
      expect((commandPalette.aliases.inbound ?? "").toLowerCase()).toContain("поставка");
      expect((commandPalette.aliases.inventoryLedger ?? "").toLowerCase()).toContain(
        "журнал руху товарів",
      );
      expect((commandPalette.aliases.auditAdjustments ?? "").toLowerCase()).toContain(
        "коригування залишків",
      );
    }
  });

  it("removes all 9s / 9с technical polling-interval copy and UTC header badges across both uk and en catalogs (AC-01, AC-07)", () => {
    for (const locale of ["uk", "en"] as const) {
      const merged = loadLocaleMessages(locale);
      const entries = collectLeafEntries(merged);
      for (const [keyPath, value] of entries) {
        expect(value, `Found prohibited 9s polling copy at ${locale}:${keyPath}`).not.toMatch(
          /\b9\s?(?:s|с|sec|сек)\b/iu,
        );
        expect(
          keyPath,
          `Found prohibited UTC header badge key at ${locale}:${keyPath}`,
        ).not.toMatch(/\.utcBadge$/u);
      }
    }
  });
});
