import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

function collectLeafKeys(record: Record<string, unknown>, prefix = ""): string[] {
  const keys: string[] = [];
  for (const [key, value] of Object.entries(record)) {
    const nextPath = prefix ? `${prefix}.${key}` : key;
    if (typeof value === "object" && value !== null && !Array.isArray(value)) {
      keys.push(...collectLeafKeys(value as Record<string, unknown>, nextPath));
    } else {
      keys.push(nextPath);
    }
  }
  return keys.sort();
}

describe("Bilingual messages/uk.json and messages/en.json parity (AC-14)", () => {
  const uk = JSON.parse(
    fs.readFileSync(path.resolve(process.cwd(), "messages/uk.json"), "utf8"),
  ) as Record<string, unknown>;
  const en = JSON.parse(
    fs.readFileSync(path.resolve(process.cwd(), "messages/en.json"), "utf8"),
  ) as Record<string, unknown>;

  it("has 100% recursive key parity between uk and en", () => {
    expect(collectLeafKeys(uk)).toEqual(collectLeafKeys(en));
  });

  it("removes stale WMS/coming-soon labels and includes RackLoop landing/pricing/palette/recovery keys", () => {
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

    for (const ns of [
      "landing",
      "features",
      "pricing",
      "simulatedUpgrade",
      "commandPalette",
      "recovery",
      "seo",
      "footer",
    ]) {
      expect(uk[ns]).toBeDefined();
      expect(en[ns]).toBeDefined();
    }
  });
});
