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

      await page.getByRole("button", { name: "Create Bin" }).first().click();
      const binDialog = page.getByRole("dialog", { name: /Create.*Bin/i });
      await binDialog.getByLabel(/Zone/i).selectOption({ label: `${code} — ${name}` });
      await binDialog.getByLabel(/Aisle/i).fill("01");
      await binDialog.getByLabel(/Rack/i).fill("01");
      await binDialog.getByLabel(/Slot/i).fill("A");
      await binDialog.getByRole("button", { name: "Save" }).click();
      await expect(page.getByText("Bin created.")).toBeVisible({ timeout: 10_000 });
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

    const skuCode = `SKU-${suffix.slice(-4)}`;
    await page.goto(`${warehouseBaseEn}/catalog`);
    await page.getByRole("button", { name: "Create SKU" }).first().click();
    const skuDialog = page.getByRole("dialog", { name: "Create SKU" });
    await skuDialog.getByLabel(/SKU Code/i).fill(skuCode);
    await skuDialog.getByLabel(/^Name/i).fill("Inbound E2E SKU");
    await skuDialog.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("SKU created.")).toBeVisible({ timeout: 10_000 });

    // 4. SCR-01, SCR-02 & SCR-04: Operator creates Draft ASN, edits it, tests LabelPrintDialog validation, and releases ASN
    const asnNumber = `ASN-${suffix.slice(-5)}`;
    await page.goto(`${warehouseBaseEn}/inbound`);
    await switchRole("wms_operator");
    await assertLayoutAndTouchTargets();

    await page.getByRole("button", { name: "Create ASN" }).first().click();
    const asnDialog = page.getByRole("dialog");
    await asnDialog.getByLabel(/ASN Number/i).fill(asnNumber);
    await asnDialog.getByLabel(/Expected Quantity/i).fill("10");
    await asnDialog.getByRole("button", { name: /Save/i }).click();
    await expect(page.getByText(asnNumber)).toBeVisible({ timeout: 10_000 });

    // Edit Draft ASN
    await page.getByRole("button", { name: "Edit ASN" }).first().click();
    const editDialog = page.getByRole("dialog");
    await editDialog.getByLabel(/Notes/i).fill("Updated draft notes");
    await editDialog.getByRole("button", { name: /Save/i }).click();
    await expect(page.getByText(asnNumber)).toBeVisible({ timeout: 10_000 });

    // Open LabelPrintDialog (SCR-04) and verify custom dimension & >50 A4 validation (AC-07)
    await page.getByRole("button", { name: "Print Labels" }).click();
    const labelDialog = page.getByRole("dialog");
    await labelDialog.getByLabel(/Printer Layout/i).selectOption("custom");
    await labelDialog.getByLabel(/Width/i).fill("999");
    await labelDialog.getByRole("button", { name: /Download PDF/i }).click();
    await expect(
      labelDialog
        .getByRole("alert")
        .filter({ hasText: /Width must be/i })
        .first(),
    ).toBeVisible({ timeout: 5_000 });

    await labelDialog.getByLabel(/Printer Layout/i).selectOption("a4_sheet");
    await labelDialog.getByLabel(/Copies per item/i).fill("51");
    await labelDialog.getByRole("button", { name: /Download PDF/i }).click();
    await expect(
      labelDialog
        .getByRole("alert")
        .filter({ hasText: /Copies per item|cannot exceed 50/i })
        .first(),
    ).toBeVisible({ timeout: 5_000 });
    await labelDialog.getByRole("button", { name: "Close", exact: true }).last().click();

    // Release ASN to Expected
    await page.getByRole("button", { name: "Release" }).first().click();
    await expect(page.getByText("Expected")).toBeVisible({ timeout: 10_000 });

    // 5. SCR-03: Receiver starts receiving, receives good + quarantine units, and finishes into Discrepancy
    await switchRole("receiver");
    await page
      .getByRole("button", { name: /Start Receiving/i })
      .first()
      .click();
    await page.waitForURL("**/inbound/*/receive", { timeout: 15_000 });
    await assertLayoutAndTouchTargets();

    // Receive 6 good units into RCV bin
    await page.getByLabel(/Quantity/i).fill("6");
    await page.getByRole("button", { name: /Confirm Receipt Batch/i }).click();
    await expect(page.getByText(/Receipt batch confirmed/i)).toBeVisible({ timeout: 10_000 });

    // Receive 2 quarantine units into QRT bin
    await page.getByLabel(/Quality Status/i).selectOption("quarantine");
    await page.getByLabel(/Quantity/i).fill("2");
    await page
      .getByLabel(/Reason Code/i)
      .first()
      .selectOption("quality_defect");
    await page.getByRole("button", { name: /Confirm Receipt Batch/i }).click();
    await expect(page.getByText(/Receipt batch confirmed/i)).toBeVisible({ timeout: 10_000 });

    // Finish Receiving with shortage (8 received vs 10 expected) -> Discrepancy
    await page.getByLabel(/Discrepancy Reason/i).selectOption("supplier_shortage");
    await page.getByRole("button", { name: /Finish Receiving/i }).click();
    await page.waitForURL("**/inbound", { timeout: 15_000 });

    // 6. SCR-05: Manager reviews Discrepancy and closes ASN
    await switchRole("warehouse_manager");
    await page
      .getByRole("link", { name: /Review Discrepancy/i })
      .first()
      .click();
    await page.waitForURL("**/inbound/*/discrepancy", { timeout: 15_000 });
    await assertLayoutAndTouchTargets();
    await page.getByLabel(/Manager Closure Reason/i).selectOption("approved_shortage");
    await page.getByRole("button", { name: /Close Discrepancy/i }).click();
    await page.waitForURL("**/inbound", { timeout: 15_000 });

    // 7. SCR-06: Manager runs Quarantine Disposition (release_to_good)
    await page.goto(`${warehouseBaseEn}/inbound/quarantine`);
    await assertLayoutAndTouchTargets();
    await page.getByLabel(/Disposition Action/i).selectOption("release_to_good");
    await page.getByLabel(/Quantity/i).fill("2");
    await page.getByLabel(/Disposition Reason Code/i).selectOption("qa_passed");
    await page.getByRole("button", { name: /Execute Disposition/i }).click();
    await expect(page.getByText(/Quarantine disposition recorded/i)).toBeVisible({
      timeout: 10_000,
    });

    // 8. SCR-07, SCR-08, SCR-09, ActiveCartBanner (AC-14f), and polling pause (AC-12)
    await switchRole("picker");
    await page.goto(`${warehouseBaseEn}/tasks`);
    await assertLayoutAndTouchTargets();

    // Verify visibilitychange pauses polling and renders polling-paused banner (AC-12)
    let hiddenTaskRequests = 0;
    page.on("request", (req) => {
      if (req.url().includes("/tasks") && req.method() === "GET") {
        hiddenTaskRequests += 1;
      }
    });
    await page.evaluate(() => {
      Object.defineProperty(document, "visibilityState", {
        configurable: true,
        get: () => "hidden",
      });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await expect(page.getByText(/Auto-refresh paused/i)).toBeVisible({ timeout: 5_000 });
    const countWhenHidden = hiddenTaskRequests;
    await page.waitForTimeout(1_000);
    expect(hiddenTaskRequests).toBe(countWhenHidden);
    await page.evaluate(() => {
      Object.defineProperty(document, "visibilityState", {
        configurable: true,
        get: () => "visible",
      });
      document.dispatchEvent(new Event("visibilitychange"));
    });

    await page
      .getByRole("button", { name: /Claim Task/i })
      .first()
      .click();
    await page.waitForURL("**/tasks/*", { timeout: 15_000 });
    await assertLayoutAndTouchTargets();

    await expect(page.getByRole("button", { name: /Abort/i })).toBeVisible();
    await page
      .getByRole("button", { name: /Simulate/i })
      .first()
      .click();
    await expect(page.getByRole("button", { name: /Confirm Storage Placement/i })).toBeVisible({
      timeout: 10_000,
    });

    // Switch role while holding picked-up cart stock -> ActiveCartBanner visible (AC-14f) & supervisor SCR-09 Reclaim (AC-11)
    await switchRole("warehouse_manager");
    await page.goto(`${warehouseBaseEn}/tasks`);
    await expect(page.getByText(/Active cart|Resume/i).first()).toBeVisible({ timeout: 10_000 });
    await page.getByRole("button", { name: "Reclaim" }).first().click();
    const reclaimDialog = page.getByRole("dialog");
    await reclaimDialog.getByLabel(/Reclaim Reason Code/i).selectOption("worker_off_shift");
    await reclaimDialog.getByRole("button", { name: /Confirm Reclaim/i }).click();
    await expect(reclaimDialog).toBeHidden({ timeout: 10_000 });

    // Re-claim as picker and complete full pickup -> placement cycle
    await switchRole("picker");
    await page.goto(`${warehouseBaseEn}/tasks`);
    await page
      .getByRole("button", { name: /Claim Task/i })
      .first()
      .click();
    await page.waitForURL("**/tasks/*", { timeout: 15_000 });
    await page
      .getByRole("button", { name: /Simulate/i })
      .first()
      .click();
    await expect(page.getByRole("button", { name: /Confirm Storage Placement/i })).toBeVisible({
      timeout: 10_000,
    });
    await page
      .getByRole("button", { name: /Simulate/i })
      .first()
      .click();
    await page.waitForURL("**/tasks", { timeout: 15_000 });
  });
});
