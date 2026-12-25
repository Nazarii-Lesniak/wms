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

    // SCR-04 Operational Overview + touch target check (>= 44px on every primary interactive control)
    await expect(page.getByText(/Stocked active SKUs/i)).toBeVisible();
    const interactiveHeights = await page.evaluate(() => {
      const elements = Array.from(document.querySelectorAll("main a, main button"));
      return elements
        .map((el) => el.getBoundingClientRect())
        .filter((rect) => rect.width > 0 && rect.height > 0)
        .map((rect) => rect.height);
    });
    expect(interactiveHeights.length).toBeGreaterThan(0);
    expect(interactiveHeights.every((height) => height >= 44)).toBe(true);

    // AC-11: Overview 9s polling fires while active
    let overviewPollCalls = 0;
    await page.route("**/api/w/*/analytics/overview**", async (route) => {
      overviewPollCalls += 1;
      await route.continue();
    });
    await page.waitForTimeout(10_500);
    expect(overviewPollCalls).toBeGreaterThanOrEqual(1);

    // SCR-02 Warehouse Switcher: open switcher and navigate via Sandbox item
    if (isMobile) {
      const openMenuButton = page.getByRole("button", { name: /open menu/i });
      if (await openMenuButton.isVisible()) {
        await openMenuButton.click();
      }
    }
    const warehouseSwitcher = page.getByRole("button", { name: /warehouse switcher/i });
    await expect(warehouseSwitcher).toBeVisible();
    await warehouseSwitcher.click();
    const sandboxMenuItem = page
      .getByRole("menuitem", { name: /open sandbox warehouse|launch sandbox warehouse/i })
      .first();
    await expect(sandboxMenuItem).toBeVisible();
    await sandboxMenuItem.click();
    await page.waitForURL(/\/en\/w\/[^/?#]+$/);

    // SCR-07 Analytical Dashboard + zero background polling
    let analyticsBackgroundCalls = 0;
    await page.route("**/api/w/*/analytics/dashboard**", async (route) => {
      analyticsBackgroundCalls += 1;
      await route.continue();
    });

    await page.goto(`${warehouseBasePath}/analytics`);
    await expect(page.getByRole("heading", { name: /space utilization/i })).toBeVisible();
    await page.waitForTimeout(10_000);
    expect(analyticsBackgroundCalls).toBe(0);

    // SCR-02 Role Switcher: Warehouse Manager -> Inventory Auditor clears cache, renders SCR-04, & denies SCR-07
    const roleSwitcher = page.locator("#role-switcher-select");
    await expect(roleSwitcher).toBeVisible();
    await roleSwitcher.selectOption("inventory_auditor");
    await expect(roleSwitcher).toHaveValue("inventory_auditor");
    await page.waitForLoadState("networkidle");
    await page.goto(`${warehouseBasePath}/analytics`);
    await expect(page.getByText(/Management Role Required/i)).toBeVisible();
    await page.goto(`${warehouseBasePath}`);
    await expect(page.getByText(/Blind Recount Queue/i)).toBeVisible();
    await expect(page.getByText(/Stocked active SKUs/i)).toBeHidden();

    // Switch back to Warehouse Manager for settings/reset
    await roleSwitcher.selectOption("warehouse_manager");
    await expect(roleSwitcher).toHaveValue("warehouse_manager");
    await page.waitForLoadState("networkidle");

    // SCR-05 Solo Sandbox Staff + SCR-03 Sandbox Reset dialog & toast + SCR-06 Danger Zone
    await page.goto(`${warehouseBasePath}/staff`);
    await expect(page.getByText(/invitations and member additions are disabled/i)).toBeVisible();

    await page.goto(`${warehouseBasePath}/settings`);
    const resetButton = page.getByRole("button", { name: /sandbox reset/i });
    await expect(resetButton).toBeVisible();
    const preflightResponsePromise = page.waitForResponse((response) =>
      response.url().includes("/sandbox/reset-preflight"),
    );
    await resetButton.click();
    const resetDialog = page.getByRole("dialog");
    await expect(resetDialog).toBeVisible();
    const preflightResponse = await preflightResponsePromise;
    const preflightPayload = (await preflightResponse.json().catch(() => null)) as {
      readonly isResetInProgress?: boolean;
      readonly cooldown?: { readonly canResetNow?: boolean; readonly retryAfterSeconds?: number };
    } | null;
    const canResetNow =
      preflightResponse.status() === 200 &&
      !preflightPayload?.isResetInProgress &&
      preflightPayload?.cooldown?.canResetNow !== false;
    const confirmResetButton = resetDialog.getByRole("button", {
      name: /confirm reset|wait \d+s before next reset/i,
    });
    if (canResetNow) {
      await expect(confirmResetButton).toBeEnabled();
      await confirmResetButton.click();
      await page.waitForURL(/notice=sandbox_reset/);
      await expect(page.getByText(/reset to a fresh baseline/i)).toBeVisible();
    } else {
      await expect(confirmResetButton).toBeDisabled();
      await resetDialog
        .getByRole("button", { name: /^cancel$/i })
        .filter({ hasText: /^cancel$/i })
        .click();
      await expect(resetDialog).toBeHidden();
    }

    // SCR-06 Danger Zone modal verification under System Administrator
    await page.goto(`${warehouseBasePath}/settings`);
    await roleSwitcher.selectOption("system_administrator");
    await expect(roleSwitcher).toHaveValue("system_administrator");
    await page.waitForLoadState("networkidle");

    const dangerZoneHeading = page.getByRole("heading", { name: /danger zone/i });
    await expect(dangerZoneHeading).toBeVisible();
    const deleteWarehouseButton = page.getByRole("button", {
      name: /delete warehouse permanently/i,
    });
    await expect(deleteWarehouseButton).toBeVisible();
    await deleteWarehouseButton.click();

    const dangerDialog = page.getByRole("dialog");
    await expect(dangerDialog).toBeVisible();
    const confirmDeleteButton = dangerDialog.getByRole("button", {
      name: /delete warehouse permanently/i,
    });
    await expect(confirmDeleteButton).toBeDisabled();
    await dangerDialog
      .getByLabel(/type the exact warehouse name to confirm/i)
      .fill("Wrong Warehouse Name");
    await expect(confirmDeleteButton).toBeDisabled();
    await dangerDialog
      .getByRole("button", { name: /^cancel$/i })
      .filter({ hasText: /^cancel$/i })
      .click();
    await expect(dangerDialog).toBeHidden();

    await roleSwitcher.selectOption("warehouse_manager");
    await expect(roleSwitcher).toHaveValue("warehouse_manager");
    await expect(dangerZoneHeading).toBeHidden();

    const clsValue = await page.evaluate(
      () => (window as unknown as { __wmsClsValue?: number }).__wmsClsValue ?? 0,
    );
    expect(clsValue).toBeLessThanOrEqual(0.1);
  });
});
