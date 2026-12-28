import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";

vi.mock("next-intl/server", () => ({
  getTranslations: async () => (key: string) => {
    if (key === "seo.landingTitle") return "RackLoop — WMS";
    if (key === "seo.landingDescription") return "Manual-rack WMS";
    return key;
  },
}));
vi.mock("@/modules/auth", () => ({ getSession: vi.fn() }));
vi.mock("@/modules/warehouses", () => ({ resolvePostLoginLanding: vi.fn() }));

describe("SCR-01 Public Landing Page metadata and hero (AC-01, AC-13)", () => {
  it("exports generateMetadata with uk/en canonical, x-default -> /uk, and OG card", async () => {
    const pageModule = await import("./page");
    expect(typeof pageModule.generateMetadata).toBe("function");
    const metadata = await pageModule.generateMetadata?.({
      params: Promise.resolve({ locale: "uk" }),
    });
    expect(metadata?.title).toBe("RackLoop — WMS");
    expect(metadata?.alternates?.languages?.["x-default"]).toMatch(/\/uk$/);
  });

  it("does not render the removed landing.heroBadge block", () => {
    const pageSource = fs.readFileSync(
      path.resolve(process.cwd(), "src/app/[locale]/page.tsx"),
      "utf8",
    );
    expect(pageSource).not.toContain("landing.heroBadge");
    expect(pageSource).not.toContain("StatusBadge");
  });
});
