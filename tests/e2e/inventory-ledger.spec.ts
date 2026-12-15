import { expect, test } from "@playwright/test";

const hasDatabase = Boolean(process.env.DATABASE_URL);

test.describe("T16: inventory-ledger desktop & mobile (Pixel 7) E2E", () => {
  test("unauthenticated inventory routes redirect cleanly without error", async ({ page }) => {
    const warehouseId = "0194f0b0-0000-7000-8000-000000000001";
    await page.goto(`/en/w/${warehouseId}/inventory`);
    await expect(page).toHaveURL(/\/en\/sign-in/);

    await page.goto(`/uk/w/${warehouseId}/inventory/ledger`);
    await expect(page).toHaveURL(/\/uk\/sign-in/);

    await page.goto(`/en/w/${warehouseId}/inventory/putaway-rules`);
    await expect(page).toHaveURL(/\/en\/sign-in/);
  });

  test("mobile viewport enforces >= 44px interactive touch targets on sign-in redirect", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 412, height: 915 });
    await page.goto("/uk/sign-in");
    const submitButton = page.getByRole("button").first();
    const box = await submitButton.boundingBox();
    expect(box).not.toBeNull();
    expect(box?.height).toBeGreaterThanOrEqual(44);
  });

  test("authenticated SCR-01..SCR-08 lifecycle across desktop & mobile (uk/en, roles, CLS <= 0.1, >=44px targets)", async ({
    page,
  }, testInfo) => {
    test.skip(!hasDatabase, "DATABASE_URL is required to run authenticated inventory E2E flows.");

    const isMobileProject = testInfo.project.name === "mobile-chromium";
    if (isMobileProject) {
      await page.setViewportSize({ width: 412, height: 915 });
    }

    const suffix = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
    const email = `inv_${suffix}@example.test`;
    const username = `iv_${suffix.slice(-10)}`;
    const warehouseName = `Inventory Hub ${suffix.slice(-4)}`;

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

    // 1. Sign up in Ukrainian (default locale) and create workspace.
    await page.goto("/uk/sign-up");
    await page.fill('input[name="email"]', email);
    await page.fill('input[name="username"]', username);
    await page.fill('input[name="displayName"]', "Менеджер Залишків");
    await page.fill('input[name="password"]', "Password123!");
    await page.click('button[type="submit"]');

    await page.waitForURL("**/uk/onboarding", { timeout: 15_000 });
    await page.fill('input[name="name"]', warehouseName);
    await page.click('button[type="submit"]');
    await page.waitForURL("**/uk/w/*", { timeout: 15_000 });

    const warehouseBaseUk = page.url().split("?")[0]?.replace(/\/$/, "") ?? page.url();

    // 2. Open Inventory Stock Balances (SCR-01) in Ukrainian -> switch to English.
    await page.goto(`${warehouseBaseUk}/inventory`);
    await expect(page.locator("h1")).toContainText("Залишки товару");
    await assertLayoutAndTouchTargets();

    await page.click('a[aria-label="Мова"]');
    await page.waitForURL("**/en/w/*/inventory", { timeout: 15_000 });
    await expect(page.locator("h1")).toContainText("Stock Balances & Reconciliation");
    await expect(page.getByText("Zero-Sum Ledger Reconciliation")).toBeVisible();
    await assertLayoutAndTouchTargets();

    const warehouseBaseEn = page.url().split("/inventory")[0] ?? "";

    // 3. Seed storage Zone STG + bulk dynamic Bins + one static Bin via Topology UI.
    await page.goto(`${warehouseBaseEn}/topology`);
    await expect(page.locator("h1")).toContainText("Warehouse Topology");
    await page.getByRole("button", { name: "Create Zone" }).first().click();
    const zoneDialog = page.getByRole("dialog", { name: "Create Zone" });
    await zoneDialog.getByLabel(/Zone code/i).fill("stg");
    await zoneDialog.getByLabel(/Display name/i).fill("Main Storage");
    await zoneDialog.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("Zone created.")).toBeVisible({ timeout: 10_000 });

    await page.getByRole("button", { name: "Bulk Generate" }).click();
    const bulkDialog = page.getByRole("dialog", { name: "Bulk Bin Generator (Snake-Route)" });
    await bulkDialog.getByRole("button", { name: "Bulk Generate" }).click();
    await expect(page.getByText("Generated 8 Bins in snake-route order.")).toBeVisible({
      timeout: 10_000,
    });

    await page.getByRole("button", { name: "Create Bin" }).click();
    const binDialog = page.getByRole("dialog", { name: "Create 5-level Bin" });
    await binDialog.getByLabel(/Aisle/i).fill("02");
    await binDialog.getByLabel(/Rack/i).fill("01");
    await binDialog.getByLabel(/Slot/i).fill("S");
    await binDialog.getByLabel(/Storage mode/i).selectOption("static");
    await binDialog.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("Bin created.")).toBeVisible({ timeout: 10_000 });

    // 4. Seed SKU via Catalog UI.
    await page.goto(`${warehouseBaseEn}/catalog`);
    await expect(page.locator("h1")).toContainText("SKU Catalog");
    await page.getByRole("button", { name: "Create SKU" }).first().click();
    const skuDialog = page.getByRole("dialog", { name: "Create SKU" });
    const skuCode = `SKU-${suffix.slice(-4)}`;
    await skuDialog.getByLabel(/SKU Code/i).fill(skuCode);
    await skuDialog.getByLabel(/^Name/i).fill("Ledger Test Item");
    await skuDialog.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("SKU created.")).toBeVisible({ timeout: 10_000 });

    // 5. Switch to System Administrator -> manage Putaway Rules (SCR-05..SCR-07) incl. AC-02 validation & dynamic delete.
    await page.goto(`${warehouseBaseEn}/inventory/putaway-rules`);
    await switchRole("system_administrator");
    await expect(page.locator("h1")).toContainText("Putaway Rules");
    await assertLayoutAndTouchTargets();

    // AC-02: invalid priorityRank (0) is blocked cleanly on submit.
    await page.getByRole("button", { name: "New Putaway Rule" }).first().click();
    const createRuleDialog = page.getByRole("dialog", { name: "Create Putaway Rule" });
    await createRuleDialog.getByLabel(/Priority Rank/i).fill("0");
    await createRuleDialog.getByRole("button", { name: "Save" }).click();
    await expect(createRuleDialog.locator('[role="alert"]').first()).toBeVisible({
      timeout: 5_000,
    });

    await createRuleDialog.getByLabel(/Priority Rank/i).fill("1");
    await createRuleDialog.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("Putaway rule created.")).toBeVisible({ timeout: 10_000 });

    // Soft-deactivate and reactivate static rule.
    await page.getByRole("button", { name: "Deactivate" }).first().click();
    const deactivateDialog = page.getByRole("dialog", { name: "Deactivate Putaway Rule" });
    await deactivateDialog.getByRole("button", { name: "Deactivate" }).click();
    await expect(page.getByText("Putaway rule softly deactivated.")).toBeVisible({
      timeout: 10_000,
    });

    await page.getByRole("button", { name: "Reactivate" }).first().click();
    const reactivateDialog = page.getByRole("dialog", { name: "Reactivate Putaway Rule" });
    await reactivateDialog.getByRole("button", { name: "Reactivate" }).click();
    await expect(page.getByText("Putaway rule reactivated.")).toBeVisible({ timeout: 10_000 });

    // Create an unreferenced dynamic rule and hard-delete it permanently (AC-01).
    await page.getByRole("button", { name: "New Putaway Rule" }).first().click();
    const dynamicRuleDialog = page.getByRole("dialog", { name: "Create Putaway Rule" });
    await dynamicRuleDialog.getByLabel(/Rule Kind/i).selectOption("dynamic");
    await dynamicRuleDialog.getByLabel(/Target Storage Zone/i).selectOption({ index: 1 });
    await dynamicRuleDialog.getByLabel(/Priority Rank/i).fill("10");
    await dynamicRuleDialog.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("Putaway rule created.")).toBeVisible({ timeout: 10_000 });

    await page.getByRole("button", { name: "Delete Permanently" }).last().click();
    const deleteDialog = page.getByRole("dialog", { name: "Delete Putaway Rule" });
    await deleteDialog.getByRole("button", { name: "Delete Permanently" }).click();
    await expect(page.getByText("Putaway rule permanently deleted.")).toBeVisible({
      timeout: 10_000,
    });

    // 6. Switch to Warehouse Manager -> execute Lost & Found Adjustment (SCR-04).
    await page.goto(`${warehouseBaseEn}/inventory`);
    await switchRole("warehouse_manager");
    await expect(page.locator("h1")).toContainText("Stock Balances & Reconciliation");
    await expect(page.getByRole("button", { name: "Manual Move" })).toHaveCount(0);

    await page.getByRole("button", { name: "Lost & Found Adjustment" }).first().click();
    const adjustmentDialog = page.getByRole("dialog", { name: "Lost & Found Stock Adjustment" });
    await adjustmentDialog.getByLabel(/Quantity Delta/i).fill("15");
    await adjustmentDialog.getByRole("button", { name: "Confirm" }).click();
    await expect(page.getByText("Lost & Found adjustment saved.")).toBeVisible({ timeout: 10_000 });
    await assertLayoutAndTouchTargets();

    // 6b. Switch to Picker -> execute Manual Bin-to-Bin Move (SCR-03).
    await switchRole("picker");
    await expect(page.getByRole("button", { name: "Lost & Found Adjustment" })).toHaveCount(0);
    await page.getByRole("button", { name: "Manual Move" }).first().click();
    const manualMoveDialog = page.getByRole("dialog", { name: "Manual Bin-to-Bin Move" });
    await manualMoveDialog.getByLabel(/Quantity \(Base UoM\)/i).fill("5");
    await manualMoveDialog.getByRole("button", { name: "Confirm" }).click();
    await expect(page.getByText("Manual bin-to-bin move recorded.")).toBeVisible({
      timeout: 10_000,
    });

    // 7. Run FEFO / FIFO Allocation Preview (SCR-08) as WMS Operator.
    await switchRole("wms_operator");
    await expect(page.getByRole("button", { name: "Manual Move" })).toHaveCount(0);
    await page.getByRole("button", { name: "FEFO / FIFO Preview" }).first().click();
    const previewDialog = page.getByRole("dialog", { name: "FEFO / FIFO Allocation Preview" });
    await previewDialog.getByLabel(/Quantity \(Base UoM\)/i).fill("8");
    await previewDialog.getByRole("button", { name: "Simulate Allocation" }).click();
    await expect(previewDialog).toContainText("8");
    await previewDialog.getByRole("button", { name: "Close" }).first().click();

    // 8. Verify Stock Ledger History (SCR-02) entries & zero-sum reconciliation.
    await page.getByRole("link", { name: "Ledger History" }).first().click();
    await page.waitForURL("**/inventory/ledger", { timeout: 15_000 });
    await expect(page.locator("h1")).toContainText("Stock Ledger History");
    const ledgerScope = isMobileProject ? page.locator("div.md\\:hidden") : page.locator("table");
    await expect(ledgerScope.getByText("Manual Move").first()).toBeVisible();
    await expect(ledgerScope.getByText("Adjustment").first()).toBeVisible();
    await assertLayoutAndTouchTargets();

    // 9. Switch to Inventory Auditor (read-only) and verify mutation buttons are hidden (AC-11).
    await page.goto(`${warehouseBaseEn}/inventory`);
    await switchRole("inventory_auditor");
    await expect(page.getByRole("button", { name: "Manual Move" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Lost & Found Adjustment" })).toHaveCount(0);
    await assertLayoutAndTouchTargets();

    // 10. Verify foreign warehouse hides existence via workspace-guard redirect with access_removed notice (AC-11).
    await page.goto("/en/w/0194f0b0-0000-7000-8000-000000000001/inventory");
    await expect(page).toHaveURL(/notice=access_removed/, { timeout: 15_000 });
  });
});
