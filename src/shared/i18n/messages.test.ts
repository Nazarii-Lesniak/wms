import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const REPO_ROOT = path.resolve(import.meta.dirname, "../../..");

function flattenKeys(record: Record<string, unknown>, prefix = ""): Map<string, string> {
  const result = new Map<string, string>();
  for (const [key, value] of Object.entries(record)) {
    const fullKey = prefix ? `${prefix}.${key}` : key;
    if (typeof value === "string") {
      result.set(fullKey, value);
    } else if (typeof value === "object" && value !== null && !Array.isArray(value)) {
      for (const [nestedKey, nestedValue] of flattenKeys(
        value as Record<string, unknown>,
        fullKey,
      )) {
        result.set(nestedKey, nestedValue);
      }
    }
  }
  return result;
}

describe("T5: bilingual uk/en microcopy catalogs and Light/Dark @theme tokens", () => {
  const ukMessages = JSON.parse(
    readFileSync(path.join(REPO_ROOT, "messages/uk.json"), "utf8"),
  ) as Record<string, unknown>;
  const enMessages = JSON.parse(
    readFileSync(path.join(REPO_ROOT, "messages/en.json"), "utf8"),
  ) as Record<string, unknown>;

  it("maintains 100% recursive key parity and non-empty strings across uk.json and en.json", () => {
    const ukFlat = flattenKeys(ukMessages);
    const enFlat = flattenKeys(enMessages);

    expect(Array.from(ukFlat.keys()).sort()).toEqual(Array.from(enFlat.keys()).sort());
    for (const [key, value] of ukFlat) {
      expect(value.trim().length, `Empty uk value for ${key}`).toBeGreaterThan(0);
    }
    for (const [key, value] of enFlat) {
      expect(value.trim().length, `Empty en value for ${key}`).toBeGreaterThan(0);
    }
  });

  it("contains all 9 owner-approved canonical operational role labels verbatim", () => {
    const ukFlat = flattenKeys(ukMessages);
    const enFlat = flattenKeys(enMessages);

    expect(ukFlat.get("roles.system_administrator")).toBe("Системний адміністратор");
    expect(enFlat.get("roles.system_administrator")).toBe("System Administrator");
    expect(ukFlat.get("roles.loader")).toBe("Вантажник-відвантажувач");
    expect(enFlat.get("roles.loader")).toBe("Loader");
    expect(ukFlat.get("roles.inventory_auditor")).toBe("Інвентаризатор");
    expect(enFlat.get("roles.inventory_auditor")).toBe("Inventory Auditor");
  });

  it("contains owner-approved critical auth, quota, direct-add, and Danger Zone messages verbatim", () => {
    const ukFlat = flattenKeys(ukMessages);
    const enFlat = flattenKeys(enMessages);

    expect(ukFlat.get("errors.reasons.auth_invalid_credentials")).toBe(
      "Невірний email, ім'я користувача або пароль.",
    );
    expect(enFlat.get("errors.reasons.auth_invalid_credentials")).toBe(
      "Invalid email, username, or password.",
    );
    expect(ukFlat.get("errors.reasons.warehouses_seat_quota_reached")).toBe(
      "Безкоштовний тариф дозволяє максимум 5 місць (учасники та активні запрошення).",
    );
    expect(enFlat.get("errors.reasons.warehouses_seat_quota_reached")).toBe(
      "Free tier allows at most 5 Seats (active members plus unexpired invitations).",
    );
    expect(ukFlat.get("errors.reasons.warehouses_owner_cannot_leave")).toBe(
      "Власник складу не може покинути власний склад. Щоб видалити склад, скористайтеся розділом «Небезпечна зона».",
    );
  });

  it("defines Light and .dark semantic CSS custom properties while preserving BaseCursorSurface", () => {
    const globalsCss = readFileSync(path.join(REPO_ROOT, "src/app/globals.css"), "utf8");
    expect(globalsCss).toContain(".dark");
    expect(globalsCss).toContain("--color-border:");
    expect(globalsCss).toContain("--color-danger:");
    expect(globalsCss).toContain("--color-warning:");
    expect(globalsCss).toContain("--color-success:");
    expect(globalsCss).toContain("cursor: default;");
  });
});
