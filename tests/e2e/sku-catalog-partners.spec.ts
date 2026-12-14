import { expect, test } from "@playwright/test";

const hasDatabase = Boolean(process.env.DATABASE_URL);

// Minimal 1x1 transparent PNG bytes for submit-time thumbnail upload E2E verification.
const TINY_PNG_BYTES = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);

test.describe("T17: sku-catalog-partners desktop & mobile E2E", () => {
  test("unauthenticated catalog & partners routes redirect cleanly without error", async ({
    page,
  }) => {
    const warehouseId = "0194f0b0-0000-7000-8000-000000000001";
    await page.goto(`/en/w/${warehouseId}/catalog`);
    await expect(page).toHaveURL(/\/en\/sign-in/);

    await page.goto(`/uk/w/${warehouseId}/partners`);
    await expect(page).toHaveURL(/\/uk\/sign-in/);
  });

  test("mobile viewport enforces >= 44px interactive touch targets on sign-in redirect", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 412, height: 915 });
    await page.goto("/uk/sign-in");
    const submitButton = page.getByRole("button").first();
    const box = await submitButton.boundingBox();
    if (box) {
      expect(box.height).toBeGreaterThanOrEqual(44);
    }
  });

  test("authenticated SCR-01..SCR-09 lifecycle across desktop & mobile (uk/en, CLS <= 0.1, >=44px targets)", async ({
    page,
  }, testInfo) => {
    test.skip(!hasDatabase, "DATABASE_URL is required to run authenticated catalog E2E flows.");

    const isMobileProject = testInfo.project.name === "mobile-chromium";
    if (isMobileProject) {
      await page.setViewportSize({ width: 412, height: 915 });
    }

    const suffix = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
    const email = `cat_${suffix}@example.test`;
    const username = `ct_${suffix.slice(-10)}`;
    const warehouseName = `Catalog Hub ${suffix.slice(-4)}`;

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

    // 1. Sign up in Ukrainian (default locale) and create workspace.
    await page.goto("/uk/sign-up");
    await page.fill('input[name="email"]', email);
    await page.fill('input[name="username"]', username);
    await page.fill('input[name="displayName"]', "Адмін Каталогу");
    await page.fill('input[name="password"]', "Password123!");
    await page.click('button[type="submit"]');

    await page.waitForURL("**/uk/onboarding", { timeout: 15_000 });
    await page.fill('input[name="name"]', warehouseName);
    await page.click('button[type="submit"]');
    await page.waitForURL("**/uk/w/*", { timeout: 15_000 });

    const warehouseBaseUk = page.url().split("?")[0]?.replace(/\/$/, "") ?? page.url();

    // 2. Open SKU Catalog (SCR-01) in Ukrainian -> switch to English.
    await page.goto(`${warehouseBaseUk}/catalog`);
    await expect(page.locator("h1")).toContainText("Каталог SKU");
    await assertLayoutAndTouchTargets();

    await page.click('a[aria-label="Мова"]');
    await page.waitForURL("**/en/w/*/catalog", { timeout: 15_000 });
    await expect(page.locator("h1")).toContainText("SKU Catalog");
    await expect(page.getByText("No SKUs found")).toBeVisible();
    await assertLayoutAndTouchTargets();

    // 3. Manage Categories (SCR-07): create and rename inline.
    await page.getByRole("button", { name: "Manage Categories" }).click();
    const categoriesDialog = page.getByRole("dialog", { name: "Manage Categories" });
    await categoriesDialog.getByLabel(/Category Name/i).fill("Cold Chain");
    await categoriesDialog.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("SKU Category saved.")).toBeVisible({ timeout: 10_000 });

    await categoriesDialog.getByRole("button", { name: "Rename" }).first().click();
    const renameInput = categoriesDialog.locator('input[type="text"]').last();
    await renameInput.fill("Cold Storage");
    await categoriesDialog.getByRole("button", { name: "Save" }).last().click();
    await expect(page.getByText("SKU Category saved.")).toBeVisible({ timeout: 10_000 });
    await categoriesDialog.getByRole("button", { name: "Close" }).first().click();

    // 4. Create SKU (SCR-02) with submit-time thumbnail upload + batch/expiry flags.
    await page.getByRole("button", { name: "Create SKU" }).first().click();
    const skuDialog = page.getByRole("dialog", { name: "Create SKU" });
    await skuDialog.getByLabel(/SKU Code/i).fill(`SKU-${suffix.slice(-4)}`);
    await skuDialog.getByLabel(/^Name/i).fill("Frozen Vaccine Vial");
    await skuDialog.getByLabel(/Barcode/i).fill(`482000${suffix.slice(-6)}`);
    await skuDialog.getByLabel(/Track Batches/i).check();
    await skuDialog.getByLabel(/Requires Expiry Date/i).check();

    const fileInput = skuDialog.locator('input[type="file"]');
    await fileInput.setInputFiles({
      name: "vial.png",
      mimeType: "image/png",
      buffer: TINY_PNG_BYTES,
    });

    await skuDialog.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("SKU created.")).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText("Active SKUs: 1 / 500")).toBeVisible();
    await assertLayoutAndTouchTargets();

    // 5. Open SKU Detail (SCR-03) and add a Packaging Tier (SCR-04).
    await page
      .getByRole("link", { name: `SKU-${suffix.slice(-4)}` })
      .first()
      .click();
    await page.waitForURL("**/catalog/*", { timeout: 15_000 });
    await expect(page.locator("h1")).toContainText("Frozen Vaccine Vial");

    await page.getByRole("button", { name: "Add Packaging Tier" }).click();
    const packagingDialog = page.getByRole("dialog", { name: "Add Packaging Tier" });
    await packagingDialog.getByLabel(/Tier Name/i).fill("Case 12");
    await packagingDialog.getByLabel(/Base UoM Multiplier/i).fill("12");
    await packagingDialog.getByLabel(/Barcode/i).fill(`482099${suffix.slice(-6)}`);
    await packagingDialog.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("SKU Packaging tier saved.")).toBeVisible({ timeout: 10_000 });

    // 6. Register Batch (SCR-05).
    await page.getByRole("button", { name: "Register Batch" }).click();
    const batchDialog = page.getByRole("dialog", { name: "Register Batch" });
    await batchDialog.getByLabel(/Batch Number/i).fill("LOT-E2E-001");
    await batchDialog.getByLabel(/Expiry Date/i).fill("2028-12-31");
    await batchDialog.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("Batch saved.")).toBeVisible({ timeout: 10_000 });
    await assertLayoutAndTouchTargets();

    // 7. Switch role to Warehouse Manager / Supervisor and place & lift Batch Hold (SCR-06).
    if (isMobileProject) {
      await page.getByRole("button", { name: "Open menu" }).click();
    }
    const roleSelect = page.locator("#role-switcher-select");
    await roleSelect.selectOption("warehouse_manager");
    await expect(roleSelect).toHaveValue("warehouse_manager");
    if (isMobileProject) {
      await page.getByRole("button", { name: "Close" }).click();
    }

    await page.getByRole("button", { name: "Place Batch Hold" }).first().click();
    const holdDialog = page.getByRole("dialog", { name: "Place Batch Hold" });
    await holdDialog.getByLabel(/Explanation \/ Note/i).fill("Temperature excursion check");
    await holdDialog.getByRole("button", { name: "Place Batch Hold" }).click();
    await expect(page.getByText("Batch Hold placed.")).toBeVisible({ timeout: 10_000 });

    await page.getByRole("button", { name: "Lift Batch Hold" }).first().click();
    const liftDialog = page.getByRole("dialog", { name: "Lift Batch Hold" });
    await liftDialog.getByRole("button", { name: "Lift Batch Hold" }).click();
    await expect(page.getByText("Batch Hold lifted.")).toBeVisible({ timeout: 10_000 });

    // 8. Navigate to Partners Directory (SCR-08) and create + edit a Partner (SCR-09).
    const warehouseBaseEn = page.url().split("/catalog")[0] ?? "";
    await page.goto(`${warehouseBaseEn}/partners`);
    await expect(page.locator("h1")).toContainText("Partners Directory");
    await assertLayoutAndTouchTargets();

    await page.getByRole("button", { name: "Create Partner" }).first().click();
    const partnerDialog = page.getByRole("dialog", { name: "Create Partner" });
    await partnerDialog.getByLabel(/Partner Code/i).fill(`SUP-${suffix.slice(-4)}`);
    await partnerDialog.getByLabel(/Partner Name/i).fill("Acme Cold Logistics");
    await partnerDialog.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("Partner created.")).toBeVisible({ timeout: 10_000 });

    await page.getByRole("button", { name: "Edit Partner" }).first().click();
    const editPartnerDialog = page.getByRole("dialog", { name: "Edit Partner" });
    await editPartnerDialog.getByLabel(/Partner Name/i).fill("Acme Cold Logistics LLC");
    await editPartnerDialog.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("Partner updated.")).toBeVisible({ timeout: 10_000 });

    // 9. Switch role to Picker (read-only) and verify mutation controls are hidden.
    if (isMobileProject) {
      await page.getByRole("button", { name: "Open menu" }).click();
    }
    await roleSelect.selectOption("picker");
    await expect(roleSelect).toHaveValue("picker");
    if (isMobileProject) {
      await page.getByRole("button", { name: "Close" }).click();
    }

    await expect(page.getByRole("button", { name: "Create Partner" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Edit Partner" })).toHaveCount(0);
    await assertLayoutAndTouchTargets();
  });
});
