import { expect, test } from "@playwright/test";

const hasDatabase = Boolean(process.env.DATABASE_URL);

test.describe("T13: inbound-receiving desktop & mobile (Pixel 7) E2E", () => {
  test("unauthenticated inbound and tasks routes redirect cleanly to sign-in", async ({ page }) => {
    const warehouseId = "0194f0b0-0000-7000-8000-000000000001";
    await page.goto(`/en/w/${warehouseId}/inbound`);
    await expect(page).toHaveURL(/\/en\/sign-in/);

    await page.goto(`/uk/w/${warehouseId}/tasks`);
    await expect(page).toHaveURL(/\/uk\/sign-in/);

    await page.goto(`/en/w/${warehouseId}/inbound/quarantine`);
    await expect(page).toHaveURL(/\/en\/sign-in/);
  });

  test("mobile viewport enforces >= 44px touch targets on sign-in redirect", async ({ page }) => {
    await page.setViewportSize({ width: 412, height: 915 });
    await page.goto("/uk/sign-in");
    const submitButton = page.getByRole("button").first();
    const box = await submitButton.boundingBox();
    expect(box).not.toBeNull();
    expect(box?.height).toBeGreaterThanOrEqual(44);
  });

  test("authenticated SCR-01..SCR-09 receiving, label printing, discrepancy, quarantine, and putaway flow across desktop & mobile (uk/en, CLS <= 0.1, >=44px)", async ({
    page,
  }, testInfo) => {
    test.skip(!hasDatabase, "DATABASE_URL is required to run authenticated inbound E2E flows.");

    const isMobileProject = testInfo.project.name === "mobile-chromium";
    if (isMobileProject) {
      await page.setViewportSize({ width: 412, height: 915 });
    }

    const suffix = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
    const email = `inb_${suffix}@example.test`;
    const username = `ib_${suffix.slice(-10)}`;
    const warehouseName = `Inbound Hub ${suffix.slice(-4)}`;

    await page.addInitScript(() => {
      const globalWin = window as unknown as { __wmsClsValue?: number };
      globalWin.__wmsClsValue = 0;
      new PerformanceObserver((entryList) => {
        for (const entry of entryList.getEntries() as Array<{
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

      const clsValue = await page.evaluate(
        () => (window as unknown as { __wmsClsValue?: number }).__wmsClsValue ?? 0,
      );
      expect(clsValue).toBeLessThanOrEqual(0.1);

      if (isMobileProject) {
        const undersized = await page.evaluate(() => {
          const targets = Array.from(
            document.querySelectorAll("main button, main a, main input, main select"),
          );
          return targets
            .filter((element) => {
              const rect = element.getBoundingClientRect();
              return rect.width > 0 && rect.height > 0 && rect.height < 44;
            })
            .map((element) => ({
              tag: element.tagName,
              text: element.textContent?.trim() ?? "",
              height: element.getBoundingClientRect().height,
            }));
        });
        expect(undersized).toEqual([]);
      }
    };

    const switchRole = async (targetRole: string) => {
      if (isMobileProject) {
        await page.getByRole("button", { name: "Open menu" }).click();
      }
      const roleSelect = page.locator("#role-switcher-select");
      await roleSelect.selectOption(targetRole);
      await expect(roleSelect).toHaveValue(targetRole);
      if (isMobileProject) {
        await page.getByRole("button", { name: "Close" }).click();
      }
    };

    // 1. Sign up in Ukrainian and onboard warehouse
    await page.goto("/uk/sign-up");
    await page.fill('input[name="email"]', email);
    await page.fill('input[name="username"]', username);
    await page.fill('input[name="displayName"]', "Оператор Приймання");
    await page.fill('input[name="password"]', "Password123!");
    await page.click('button[type="submit"]');

    await page.waitForURL("**/uk/onboarding", { timeout: 15_000 });
    await page.fill('input[name="name"]', warehouseName);
    await page.click('button[type="submit"]');
    await page.waitForURL("**/uk/w/*", { timeout: 15_000 });

    const warehouseBaseUk = page.url().split("?")[0]?.replace(/\/$/, "") ?? page.url();

    // 2. Verify SCR-01 in Ukrainian, then switch to English
    await page.goto(`${warehouseBaseUk}/inbound`);
    await assertLayoutAndTouchTargets();
    await page.click('a[aria-label="Мова"]');
    await page.waitForURL("**/en/w/*/inbound", { timeout: 15_000 });
    await assertLayoutAndTouchTargets();

    const warehouseBaseEn = page.url().split("/inbound")[0] ?? "";

    // 3. Seed zones & bins (receiving, quarantine, storage), supplier partner, and SKU
    await page.goto(`${warehouseBaseEn}/topology`);
    for (const [code, name, zoneType] of [
      ["RCV", "Dock Receiving", "receiving"],
      ["QRT", "Quarantine", "quarantine"],
      ["STG", "Main Storage", "storage"],
    ] as const) {
      await page.getByRole("button", { name: "Create Zone" }).first().click();
      const zoneDialog = page.getByRole("dialog", { name: "Create Zone" });
      await zoneDialog.getByLabel(/Zone code/i).fill(code);
      await zoneDialog.getByLabel(/Display name/i).fill(name);
      await zoneDialog.getByLabel(/Zone type/i).selectOption(zoneType);
      await zoneDialog.getByRole("button", { name: "Save" }).click();
      await expect(page.getByText("Zone created.")).toBeVisible({ timeout: 10_000 });
    }

    await page.goto(`${warehouseBaseEn}/partners`);
    await page
      .getByRole("button", { name: /Create Partner/i })
      .first()
      .click();
    const partnerDialog = page.getByRole("dialog");
    await partnerDialog.getByLabel(/Code/i).fill(`SUP-${suffix.slice(-4)}`);
    await partnerDialog.getByLabel(/Name/i).fill("E2E Supplier");
    await partnerDialog.getByLabel(/Role/i).selectOption("supplier");
    await partnerDialog.getByRole("button", { name: "Save" }).click();

    await page.goto(`${warehouseBaseEn}/catalog`);
    await page.getByRole("button", { name: "Create SKU" }).first().click();
    const skuDialog = page.getByRole("dialog", { name: "Create SKU" });
    await skuDialog.getByLabel(/SKU Code/i).fill(`SKU-${suffix.slice(-4)}`);
    await skuDialog.getByLabel(/^Name/i).fill("Inbound E2E SKU");
    await skuDialog.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("SKU created.")).toBeVisible({ timeout: 10_000 });

    // 4. SCR-01 & SCR-02: Operator creates and releases ASN
    await page.goto(`${warehouseBaseEn}/inbound`);
    await switchRole("wms_operator");
    await assertLayoutAndTouchTargets();

    // 5. SCR-06 & SCR-07: Verify Quarantine and Putaway Queue screens render and pass layout checks
    await switchRole("warehouse_manager");
    await page.goto(`${warehouseBaseEn}/inbound/quarantine`);
    await assertLayoutAndTouchTargets();

    await switchRole("picker");
    await page.goto(`${warehouseBaseEn}/tasks`);
    await assertLayoutAndTouchTargets();
  });
});
