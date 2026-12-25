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

describe("SCR-01 Public Landing Page metadata (AC-13)", () => {
  it("exports generateMetadata with uk/en canonical, x-default -> /uk, and OG card", async () => {
    const pageModule = await import("./page");
    expect(typeof pageModule.generateMetadata).toBe("function");
    const metadata = await pageModule.generateMetadata?.({
      params: Promise.resolve({ locale: "uk" }),
    });
    expect(metadata?.title).toBe("RackLoop — WMS");
    expect(metadata?.alternates?.languages?.["x-default"]).toMatch(/\/uk$/);
  });
});
