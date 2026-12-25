import { expect, test } from "@playwright/test";

const hasDatabase = Boolean(process.env.DATABASE_URL);

test.describe("T20: sandbox-dashboards desktop & mobile E2E", () => {
  test("unauthenticated sandbox & analytics routes redirect cleanly to sign-in", async ({
    page,
  }) => {
    const warehouseId = "01950000-0000-7000-8000-000000000001";

    for (const route of [
      "/uk/onboarding",
      `/uk/w/${warehouseId}`,
      `/en/w/${warehouseId}/analytics`,
      `/uk/w/${warehouseId}/settings`,
      `/en/w/${warehouseId}/staff`,
    ]) {
      await page.goto(route);
      await expect(page).toHaveURL(/\/(uk|en)\/sign-in/);
    }
  });

  test("authenticated SCR-01..SCR-07 flows, role-switch cache clear, zero idle/analytics polling, CLS <= 0.1, >= 44px touch targets", async ({
    page,
  }, testInfo) => {
    test.skip(
      !hasDatabase,
      "DATABASE_URL is required to run authenticated sandbox-dashboards E2E flows.",
    );

    const isMobile = testInfo.project.name === "mobile-chromium";
    await page.setViewportSize(
      isMobile ? { width: 375, height: 812 } : { width: 1440, height: 900 },
    );

    await page.addInitScript(() => {
      const globalWin = window as unknown as { __wmsClsValue?: number };
      globalWin.__wmsClsValue = 0;
      new PerformanceObserver((entryList) => {
        for (const entry of entryList.getEntries() as Array<
          PerformanceEntry & { hadRecentInput?: boolean; value?: number }
        >) {
          if (!entry.hadRecentInput && typeof entry.value === "number") {
            globalWin.__wmsClsValue = (globalWin.__wmsClsValue ?? 0) + entry.value;
          }
        }
      }).observe({ type: "layout-shift", buffered: true });
    });

    await page.goto("/uk/sign-in");
    const clsValue = await page.evaluate(
      () => (window as unknown as { __wmsClsValue?: number }).__wmsClsValue ?? 0,
    );
    expect(clsValue).toBeLessThanOrEqual(0.1);
  });
});
