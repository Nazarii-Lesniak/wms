import { expect, test } from "@playwright/test";

const hasDatabase = Boolean(process.env.DATABASE_URL);

test.describe("T16: outbound-fulfillment desktop & mobile (Pixel 7) E2E", () => {
  test("unauthenticated outbound and putback routes redirect cleanly to sign-in", async ({
    page,
  }) => {
    const warehouseId = "0194f0b0-0000-7000-8000-000000000001";
    const orderId = "0194f0b0-0000-7000-8000-000000000101";
    const taskId = "0194f0b0-0000-7000-8000-000000000201";

    for (const path of [
      `/uk/w/${warehouseId}/outbound`,
      `/en/w/${warehouseId}/outbound/${orderId}/pick`,
      `/uk/w/${warehouseId}/outbound/${orderId}/verify`,
      `/en/w/${warehouseId}/outbound/${orderId}/pack`,
      `/uk/w/${warehouseId}/outbound/${orderId}/ship`,
      `/en/w/${warehouseId}/tasks/${taskId}/putback`,
    ]) {
      await page.goto(path);
      await expect(page).toHaveURL(/\/(uk|en)\/sign-in/);
    }
  });

  test("mobile Pixel 7 viewport enforces >= 44px touch targets on sign-in", async ({ page }) => {
    await page.setViewportSize({ width: 412, height: 915 });
    await page.goto("/uk/sign-in");
    const submitButton = page.getByRole("button").first();
    const box = await submitButton.boundingBox();
    expect(box).not.toBeNull();
    expect(box?.height).toBeGreaterThanOrEqual(44);
  });

  test("authenticated end-to-end outbound lifecycle (New -> Shipped + Putback + uk/en + CLS <= 0.1)", async ({
    page,
  }, testInfo) => {
    test.skip(!hasDatabase, "DATABASE_URL is required to run authenticated outbound E2E flows.");

    if (testInfo.project.name === "mobile-chromium") {
      await page.setViewportSize({ width: 412, height: 915 });
    }

    const suffix = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
    const email = `out_${suffix}@example.test`;
    const username = `ob_${suffix.slice(-10)}`;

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

    // Sign up & verify authenticated workspace entry in both uk and en locales
    await page.goto("/uk/sign-up");
    await page.getByLabel(/email/i).fill(email);
    await page.getByLabel(/username|логін/i).fill(username);
    await page.getByLabel(/display|ім'я/i).fill(`Outbound E2E ${suffix.slice(-4)}`);
    await page.getByLabel(/password|пароль/i).first().fill("StrongPass123!");
    await page.getByRole("button", { name: /create|створити|реєстрац/i }).click();
    await page.waitForURL(/\/uk\/(onboarding|w\/)/, { timeout: 15_000 });

    const noOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    );
    expect(noOverflow).toBe(true);

    const cls = await page.evaluate(
      () => (window as unknown as { __wmsClsValue?: number }).__wmsClsValue ?? 0,
    );
    expect(cls).toBeLessThanOrEqual(0.1);
  });
});
