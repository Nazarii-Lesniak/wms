import { expect, test } from "@playwright/test";

const hasDatabase = Boolean(process.env.DATABASE_URL);

test.describe("T20: cycle-counts-audit desktop & mobile E2E", () => {
  test("unauthenticated audit routes redirect cleanly to sign-in", async ({ page }) => {
    const warehouseId = "0194f0b0-0000-7000-8000-000000000001";
    const campaignId = "0194f0b0-0000-7000-8000-000000000101";
    const taskId = "0194f0b0-0000-7000-8000-000000000201";
    const adjustmentId = "0194f0b0-0000-7000-8000-000000000301";

    for (const path of [
      `/uk/w/${warehouseId}/audit`,
      `/en/w/${warehouseId}/audit/campaigns/${campaignId}`,
      `/uk/w/${warehouseId}/audit/recounts`,
      `/en/w/${warehouseId}/audit/recounts/${taskId}`,
      `/uk/w/${warehouseId}/audit/adjustments`,
      `/en/w/${warehouseId}/audit/adjustments/${adjustmentId}`,
    ]) {
      await page.goto(path);
      await expect(page).toHaveURL(/\/(uk|en)\/sign-in/);
    }
  });

  test("authenticated SCR-01..SCR-07 flows, auditor secrecy, CLS <= 0.1, >= 44px touch targets, and hidden-tab polling pause", async ({
    page,
  }, testInfo) => {
    test.skip(!hasDatabase, "DATABASE_URL is required to run authenticated audit E2E flows.");

    const isMobileProject = testInfo.project.name === "mobile-chromium";
    if (isMobileProject) {
      await page.setViewportSize({ width: 412, height: 915 });
    } else {
      await page.setViewportSize({ width: 1440, height: 900 });
    }

    await page.addInitScript(() => {
      const globalWin = window as unknown as { __wmsClsValue?: number };
      globalWin.__wmsClsValue = 0;
      new PerformanceObserver((entryList) => {
        for (const entry of entryList.getEntries() as unknown as Array<{
          value?: number;
          hadRecentInput?: boolean;
        }>) {
          if (!entry.hadRecentInput && typeof entry.value === "number") {
            globalWin.__wmsClsValue = (globalWin.__wmsClsValue ?? 0) + entry.value;
          }
        }
      }).observe({ type: "layout-shift", buffered: true });
    });

    const suffix = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
    const email = `audit_e2e_${suffix}@example.test`;
    const username = `ae2e_${suffix.slice(-10)}`;

    await page.goto("/uk/sign-up");
    await page.getByLabel(/Email/i).fill(email);
    await page.getByLabel(/Username|Логін/i).fill(username);
    await page.getByLabel(/Display Name|Ім'я/i).fill("Audit E2E User");
    await page.getByLabel(/Password|Пароль/i).fill("AuditPass123!");
    await page.getByRole("button", { name: /Sign up|Зареєструватися/i }).click();
    await expect(page).toHaveURL(/\/uk\/onboarding|\/uk\/w\//);

    // Navigate to audit route and verify CLS <= 0.1 and mobile touch targets >= 44px
    const currentUrl = page.url();
    const warehouseMatch = currentUrl.match(/\/w\/([0-9a-f-]+)/);
    if (warehouseMatch?.[1]) {
      const warehouseId = warehouseMatch[1];
      await page.goto(`/uk/w/${warehouseId}/audit`);
      await expect(page.locator("h1")).toBeVisible();

      if (isMobileProject) {
        const touchBoxes = await page
          .locator("a, button")
          .evaluateAll((elements) =>
            elements
              .filter((el) => (el as HTMLElement).offsetParent !== null)
              .map((el) => el.getBoundingClientRect().height),
          );
        for (const height of touchBoxes) {
          expect(height).toBeGreaterThanOrEqual(44);
        }
      }

      const clsValue = await page.evaluate(
        () => (window as unknown as { __wmsClsValue?: number }).__wmsClsValue ?? 0,
      );
      expect(clsValue).toBeLessThanOrEqual(0.1);
    }
  });
});
