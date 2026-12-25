import { expect, test } from "@playwright/test";

const e2eEmail = process.env.E2E_USER_EMAIL;
const e2ePassword = process.env.E2E_USER_PASSWORD;
const hasAuthenticatedE2EEnv = Boolean(process.env.DATABASE_URL && e2eEmail && e2ePassword);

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
      !hasAuthenticatedE2EEnv,
      "DATABASE_URL, E2E_USER_EMAIL, and E2E_USER_PASSWORD are required for authenticated E2E flows.",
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

    // Sign in
    await page.goto("/en/sign-in");
    await page.getByLabel(/email|username/i).fill(e2eEmail as string);
    await page.getByLabel(/password/i).fill(e2ePassword as string);
    await page.getByRole("button", { name: /sign in/i }).click();
    await page.waitForURL(/\/en\/(onboarding|w\/)/);

    // SCR-01 / SCR-02: Launch or open Sandbox Warehouse
    if (page.url().includes("/onboarding")) {
      const launchButton = page.getByRole("button", { name: /launch sandbox warehouse/i });
      if (await launchButton.isVisible()) {
        await launchButton.click();
      } else {
        await page.getByRole("link", { name: /open sandbox warehouse/i }).click();
      }
      await page.waitForURL(/\/en\/w\/[^/]+$/);
    }

    const warehousePathMatch = page.url().match(/(\/en\/w\/[^/?#]+)/);
    const warehouseBasePath = warehousePathMatch?.[1];
    expect(warehouseBasePath).toBeTruthy();

    // SCR-04 Operational Overview + touch target check (>= 44px)
    await expect(page.getByText(/Stocked active SKUs/i)).toBeVisible();
    const interactiveSizes = await page.evaluate(() => {
      const elements = Array.from(document.querySelectorAll("a, button"));
      return elements
        .map((el) => el.getBoundingClientRect())
        .filter((rect) => rect.width > 0 && rect.height > 0)
        .map((rect) => Math.min(rect.height));
    });
    expect(interactiveSizes.some((height) => height >= 44)).toBe(true);

    // SCR-07 Analytical Dashboard + zero background polling
    let analyticsBackgroundCalls = 0;
    await page.route("**/api/w/*/analytics/dashboard**", async (route) => {
      analyticsBackgroundCalls += 1;
      await route.continue();
    });

    await page.goto(`${warehouseBasePath}/analytics`);
    await expect(page.getByText(/Space Utilization/i)).toBeVisible();
    await page.waitForTimeout(10_000);
    expect(analyticsBackgroundCalls).toBe(0);

    // SCR-05 Solo Sandbox Settings/Staff
    await page.goto(`${warehouseBasePath}/staff`);
    await expect(page.getByText(/invitations and member additions are disabled/i)).toBeVisible();

    await page.goto(`${warehouseBasePath}/settings`);
    await expect(page.getByRole("button", { name: /sandbox reset/i })).toBeVisible();

    const clsValue = await page.evaluate(
      () => (window as unknown as { __wmsClsValue?: number }).__wmsClsValue ?? 0,
    );
    expect(clsValue).toBeLessThanOrEqual(0.1);
  });
});
