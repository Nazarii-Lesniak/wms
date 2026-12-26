import { describe, expect, it, vi } from "vitest";

vi.mock("next-intl/server", () => ({
  getTranslations: async () => (key: string) => key,
}));
vi.mock("@/modules/auth", () => ({ getSession: vi.fn() }));
vi.mock("@/modules/warehouses", async () => {
  const actual =
    await vi.importActual<typeof import("@/modules/warehouses")>("@/modules/warehouses");
  return {
    ...actual,
    resolvePostLoginLanding: vi.fn(),
  };
});

describe("SCR-02 Features and SCR-03 Pricing pages (AC-03, AC-03b, AC-13)", () => {
  it("features/page.tsx exports generateMetadata with reciprocal alternates", async () => {
    const featuresModule = await import("../features/page");
    expect(typeof featuresModule.generateMetadata).toBe("function");
    const meta = await featuresModule.generateMetadata?.({
      params: Promise.resolve({ locale: "en" }),
    });
    expect(meta?.alternates?.canonical).toMatch(/\/en\/features$/);
    expect(meta?.alternates?.languages?.["x-default"]).toMatch(/\/uk\/features$/);
  });

  it("pricing/page.tsx exports generateMetadata and builds 10-row matrix from live quotas", async () => {
    const pricingModule = await import("./page");
    expect(typeof pricingModule.generateMetadata).toBe("function");
    expect(typeof pricingModule.buildPricingMatrixRows).toBe("function");

    const meta = await pricingModule.generateMetadata?.({
      params: Promise.resolve({ locale: "en" }),
    });
    expect(meta?.alternates?.canonical).toMatch(/\/en\/pricing$/);
    expect(meta?.alternates?.languages?.["x-default"]).toMatch(/\/uk\/pricing$/);

    const rows = pricingModule.buildPricingMatrixRows((key: string) => key);
    expect(rows).toHaveLength(10);
    expect(rows[0]?.freeLimit).toBe(1);
    expect(rows[2]?.freeLimit).toBe(5);
    expect(rows[3]?.freeLimit).toBe(100);
    expect(rows[4]?.freeLimit).toBe(200);
  });
});
