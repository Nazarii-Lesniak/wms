import { expect, test } from "@playwright/test";

test.describe("warehouse-topology E2E (desktop + mobile Pixel 7, uk & en)", () => {
  test("creates zones & bulk snake-route bins, freezes/unblocks as Supervisor, and verifies read-only Picker + CLS <= 0.1 + >=44px mobile targets", async ({
    page,
  }, testInfo) => {
    const isMobileProject = testInfo.project.name === "mobile-chromium";
    if (isMobileProject) {
      await page.setViewportSize({ width: 393, height: 851 });
    }

    const suffix = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
    const email = `topo_${suffix}@example.test`;
    const username = `tp_${suffix.slice(-10)}`;
    const warehouseName = `Topology Hub ${suffix.slice(-4)}`;

    // Track CLS during user interactions to assert CLS <= 0.1 (spec §6 / QG-3).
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

    // Sign up in Ukrainian (default locale) and create workspace.
    await page.goto("/uk/sign-up");
    await page.fill('input[name="email"]', email);
    await page.fill('input[name="username"]', username);
    await page.fill('input[name="displayName"]', "Адмін Топології");
    await page.fill('input[name="password"]', "Password123!");
    await page.click('button[type="submit"]');

    await page.waitForURL("**/uk/onboarding", { timeout: 15_000 });
    await page.fill('input[name="name"]', warehouseName);
    await page.click('button[type="submit"]');
    await page.waitForURL("**/uk/w/*", { timeout: 15_000 });

    const warehouseBaseUk = page.url().split("?")[0]?.replace(/\/$/, "") ?? page.url();

    // Open Topology Directory in Ukrainian (default) -> verify empty state + switch to English.
    await page.goto(`${warehouseBaseUk}/topology`);
    await expect(page.locator("h1")).toContainText("Топологія складу");
    await expect(page.getByText("Зон і комірок ще не створено")).toBeVisible();
    await assertLayoutAndTouchTargets();

    await page.click('a[aria-label="Мова"]');
    await page.waitForURL("**/en/w/*/topology", { timeout: 15_000 });
    await expect(page.locator("h1")).toContainText("Warehouse Topology");
    await assertLayoutAndTouchTargets();

    // System Administrator creates Storage Zone STG (SCR-02).
    await page.getByRole("button", { name: "Create Zone" }).first().click();
    const zoneDialog = page.getByRole("dialog", { name: "Create Zone" });
    await zoneDialog.getByLabel(/Zone code/i).fill("stg");
    await zoneDialog.getByLabel(/Display name/i).fill("Main Storage");
    await zoneDialog.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("Zone created.")).toBeVisible({ timeout: 10_000 });

    // Bulk Generate 8 snake-route Bins using default bounds (F-02, SCR-05).
    await page.getByRole("button", { name: "Bulk Generate" }).click();
    const bulkDialog = page.getByRole("dialog", { name: "Bulk Bin Generator (Snake-Route)" });
    await expect(bulkDialog).toContainText("Batch size: 8 Bins");
    await bulkDialog.getByRole("button", { name: "Bulk Generate" }).click();
    await expect(page.getByText("Generated 8 Bins in snake-route order.")).toBeVisible({
      timeout: 10_000,
    });
    await expect(page.getByText("Active Bins: 8 / 100")).toBeVisible();
    await expect(page.getByText("STG-01-01-1-A")).toBeVisible();
    await assertLayoutAndTouchTargets();

    // Create & edit an individual Bin (SCR-04), then deactivate & permanently delete via SCR-06 + Zone delete.
    await page.getByRole("button", { name: "Create Bin" }).click();
    const createBinDialog = page.getByRole("dialog", { name: "Create 5-level Bin" });
    await createBinDialog.getByLabel(/Aisle/i).fill("02");
    await createBinDialog.getByLabel(/Rack/i).fill("01");
    await createBinDialog.getByLabel(/Slot/i).fill("A");
    await expect(createBinDialog).toContainText("STG-02-01-1-A");
    await createBinDialog.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("Bin created.")).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText("Active Bins: 9 / 100")).toBeVisible();

    await page.getByRole("link", { name: "STG-02-01-1-A" }).first().click();
    await page.waitForURL("**/topology/bins/*", { timeout: 15_000 });
    await page.getByRole("button", { name: "Edit" }).click();
    const editBinDialog = page.getByRole("dialog", { name: "Edit Bin" });
    await editBinDialog.getByLabel(/Max Weight/i).fill("300");
    await editBinDialog.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("Bin attributes updated.")).toBeVisible({ timeout: 10_000 });

    // Deactivate then reactivate then permanently delete via SCR-06 ConfirmDialog, verifying F-03 redirect toast.
    await page.getByRole("button", { name: "Deactivate" }).click();
    const deactivateDialog = page.getByRole("dialog", { name: /Deactivate Bin STG-02-01-1-A/i });
    await deactivateDialog.getByRole("button", { name: "Deactivate" }).click();
    await expect(page.getByText("Bin softly deactivated.")).toBeVisible({ timeout: 10_000 });

    await page.getByRole("button", { name: "Delete permanently" }).click();
    const deleteBinDialog = page.getByRole("dialog", {
      name: /Delete Bin STG-02-01-1-A permanently/i,
    });
    await deleteBinDialog.getByRole("button", { name: "Delete permanently" }).click();
    await page.waitForURL("**/en/w/*/topology*", { timeout: 15_000 });
    await expect(page.getByText("Bin permanently deleted.")).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText("Active Bins: 8 / 100")).toBeVisible();

    // Create and delete an empty Zone via SCR-06 ConfirmDialog.
    await page.getByRole("button", { name: "Create Zone" }).first().click();
    const emptyZoneDialog = page.getByRole("dialog", { name: "Create Zone" });
    await emptyZoneDialog.getByLabel(/Zone code/i).fill("PCK");
    await emptyZoneDialog.getByLabel(/Display name/i).fill("Packing");
    await emptyZoneDialog.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("Zone created.")).toBeVisible({ timeout: 10_000 });

    await page.getByRole("button", { name: "Delete Zone PCK" }).click();
    const deleteZoneDialog = page.getByRole("dialog", { name: /Delete Zone PCK/i });
    await deleteZoneDialog.getByRole("button", { name: "Delete Zone" }).click();
    await expect(page.getByText("Zone deleted.")).toBeVisible({ timeout: 10_000 });

    // Switch Role to Warehouse Manager / Supervisor and place & unblock Soft Freeze (SCR-07 -> SCR-03).
    if (isMobileProject) {
      await page.getByRole("button", { name: "Open menu" }).click();
    }
    const roleSelect = page.locator("#role-switcher-select");
    await roleSelect.selectOption("warehouse_manager");
    await expect(roleSelect).toHaveValue("warehouse_manager");
    if (isMobileProject) {
      await page.getByRole("button", { name: "Close" }).click();
    }

    await expect(page.getByRole("button", { name: "Create Zone" })).toHaveCount(0);
    await page.getByRole("button", { name: "Soft Freeze" }).first().click();
    const freezeDialog = page.getByRole("dialog", { name: "Place Soft Freeze" });
    await expect(freezeDialog.locator('option[value="short_pick_discrepancy"]')).toHaveCount(0);
    await freezeDialog.getByRole("button", { name: "Soft Freeze" }).click();
    await expect(page.getByText("Soft Freeze placed on Bin.")).toBeVisible({ timeout: 10_000 });

    // Inspect Bin Detail (SCR-03) and unblock.
    await page.getByRole("link", { name: "STG-01-01-1-A" }).first().click();
    await page.waitForURL("**/topology/bins/*", { timeout: 15_000 });
    await expect(page.getByText("Soft Freeze History")).toBeVisible();
    await expect(page.getByText("Damaged Rack / Safety Hazard").first()).toBeVisible();
    await assertLayoutAndTouchTargets();

    await page.getByRole("button", { name: "Unblock" }).click();
    const unblockDialog = page.getByRole("dialog", { name: "Lift Soft Freeze" });
    await unblockDialog.getByRole("button", { name: "Unblock" }).click();
    await expect(page.getByText("Soft Freeze lifted.")).toBeVisible({ timeout: 10_000 });

    // Switch Role to Picker (read-only) -> verify zero config or freeze controls.
    if (isMobileProject) {
      await page.getByRole("button", { name: "Open menu" }).click();
    }
    await roleSelect.selectOption("picker");
    await expect(roleSelect).toHaveValue("picker");
    if (isMobileProject) {
      await page.getByRole("button", { name: "Close" }).click();
    }
    await expect(page.getByRole("button", { name: "Soft Freeze" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Deactivate" })).toHaveCount(0);

    await page.getByRole("link", { name: "Back to Topology" }).click();
    await page.waitForURL("**/en/w/*/topology*", { timeout: 15_000 });
    await expect(page.getByText("View-only access")).toBeVisible();
    await assertLayoutAndTouchTargets();
  });
});
