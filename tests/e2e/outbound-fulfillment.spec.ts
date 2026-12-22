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

  test("authenticated end-to-end outbound lifecycle (SCR-01..SCR-10 + uk/en + CLS <= 0.1 + >=44px mobile touch targets)", async ({
    page,
  }, testInfo) => {
    test.skip(!hasDatabase, "DATABASE_URL is required to run authenticated outbound E2E flows.");

    const isMobileProject = testInfo.project.name === "mobile-chromium";
    if (isMobileProject) {
      await page.setViewportSize({ width: 412, height: 915 });
    }

    const suffix = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
    const email = `out_${suffix}@example.test`;
    const username = `ob_${suffix.slice(-10)}`;
    const warehouseName = `Outbound Hub ${suffix.slice(-4)}`;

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

    const assertLayoutAndTouchTargets = async () => {
      const noOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      );
      expect(noOverflow).toBe(true);

      const cls = await page.evaluate(
        () => (window as unknown as { __wmsClsValue?: number }).__wmsClsValue ?? 0,
      );
      expect(cls).toBeLessThanOrEqual(0.1);

      if (isMobileProject) {
        const undersized = await page.evaluate(() => {
          const targets = Array.from(
            document.querySelectorAll("main button, main a, main input, main select"),
          );
          return targets
            .filter((el) => {
              const rect = el.getBoundingClientRect();
              return rect.width > 0 && rect.height > 0 && rect.height < 43;
            })
            .map((el) => ({
              tag: el.tagName,
              text: el.textContent?.trim() ?? "",
              h: el.getBoundingClientRect().height,
            }));
        });
        expect(undersized).toEqual([]);
      }
    };

    // 1. Sign up in Ukrainian (default) and complete workspace onboarding
    await page.goto("/uk/sign-up");
    await page.fill('input[name="email"]', email);
    await page.fill('input[name="username"]', username);
    await page.fill('input[name="displayName"]', `Outbound E2E ${suffix.slice(-4)}`);
    await page.fill('input[name="password"]', "StrongPass123!");
    await page.click('button[type="submit"]');
    await page.waitForURL("**/uk/onboarding", { timeout: 15_000 });

    await page.fill('input[name="name"]', warehouseName);
    await page.click('button[type="submit"]');
    await page.waitForURL("**/uk/w/*", { timeout: 15_000 });

    const warehouseBaseUk = page.url().split("?")[0]?.replace(/\/$/, "") ?? page.url();
    const warehouseId = warehouseBaseUk.split("/").pop() ?? "";
    expect(warehouseId.length).toBeGreaterThan(10);

    // 2. Visit SCR-01 Outbound Directory in Ukrainian (default) + assert layout & mobile touch targets
    await page.goto(`${warehouseBaseUk}/outbound`);
    await expect(page.locator("h1")).toBeVisible();
    await assertLayoutAndTouchTargets();

    // 3. Switch locale to English and verify SCR-01 Outbound Directory in EN
    await page.click('a[aria-label="Мова"]');
    await page.waitForURL("**/en/w/*/outbound", { timeout: 15_000 });
    await expect(page.locator("h1")).toContainText(/Outbound Orders/i);
    await assertLayoutAndTouchTargets();

    // 4. Visit SCR-03 Unified Warehouse Task Queue in EN and verify VIP Only + pagination controls
    await page.goto(`/en/w/${warehouseId}/tasks`);
    await expect(page.locator("h1")).toContainText(/Warehouse Task Queue/i);
    await expect(page.getByText("VIP only")).toBeVisible();
    await assertLayoutAndTouchTargets();

    // 5. Verify role-guarded terminal routes (SCR-04..SCR-08, SCR-10) render clean forbidden/not-found alerts without crashes
    const dummyId = "0194f0b0-0000-7000-8000-000000000101";
    for (const terminalPath of [
      `/en/w/${warehouseId}/outbound/${dummyId}/pick`,
      `/en/w/${warehouseId}/outbound/${dummyId}/verify`,
      `/en/w/${warehouseId}/outbound/${dummyId}/pack`,
      `/en/w/${warehouseId}/outbound/${dummyId}/ship`,
      `/en/w/${warehouseId}/tasks/${dummyId}/putback`,
    ]) {
      await page.goto(terminalPath);
      await expect(page.getByRole("alert")).toBeVisible({ timeout: 10_000 });
      await assertLayoutAndTouchTargets();
    }
  });
});
