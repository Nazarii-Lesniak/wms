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
              return rect.width > 0 && rect.height > 0 && rect.height < 44;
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

    const switchRole = async (targetRole: string) => {
      const roleSelect = page.locator("#role-switcher-select");
      await roleSelect.selectOption(targetRole);
      await expect(roleSelect).toHaveValue(targetRole);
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

    // 2. Visit SCR-01 Outbound Directory in Ukrainian (default), then switch to English
    await page.goto(`${warehouseBaseUk}/outbound`);
    await expect(page.locator("h1")).toContainText("Вихідні замовлення");
    await assertLayoutAndTouchTargets();

    await page.click('a[aria-label="Мова"]');
    await page.waitForURL("**/en/w/*/outbound", { timeout: 15_000 });
    await expect(page.locator("h1")).toContainText(/Outbound Orders/i);
    await assertLayoutAndTouchTargets();

    const warehouseBaseEn = `/en/w/${warehouseId}`;

    // 3. Seed topology (storage, packing, expedition, quarantine), customer partner, SKU & stock
    await page.goto(`${warehouseBaseEn}/topology`);
    for (const [code, name, zoneType] of [
      ["STG", "Main Storage", "storage"],
      ["PCK", "Packing Bench", "packing"],
      ["EXP", "Expedition Dock", "expedition"],
      ["QRT", "Quarantine", "quarantine"],
    ] as const) {
      await page.getByRole("button", { name: "Create Zone" }).first().click();
      const zoneDialog = page.getByRole("dialog", { name: "Create Zone" });
      await zoneDialog.getByLabel(/Zone code/i).fill(code);
      await zoneDialog.getByLabel(/Display name/i).fill(name);
      await zoneDialog.getByLabel(/Operational type/i).selectOption(zoneType);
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

    await switchRole("wms_operator");
    await page.goto(`${warehouseBaseEn}/partners`);
    await page
      .getByRole("button", { name: /Create Partner/i })
      .first()
      .click();
    const partnerDialog = page.getByRole("dialog");
    await partnerDialog.getByLabel(/Code/i).fill(`CUST-${suffix.slice(-4)}`);
    await partnerDialog.getByLabel(/Partner Name/i).fill("E2E Customer");
    await partnerDialog.getByLabel(/Role/i).selectOption("customer");
    await partnerDialog.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("Partner created.")).toBeVisible({ timeout: 10_000 });

    const skuCode = `SKU-${suffix.slice(-4)}`;
    await page.goto(`${warehouseBaseEn}/catalog`);
    await page
      .getByRole("button", { name: /Create SKU/i })
      .first()
      .click();
    const skuDialog = page.getByRole("dialog");
    await skuDialog.getByLabel(/SKU code/i).fill(skuCode);
    await skuDialog.getByLabel(/Name/i).fill("Outbound Widget");
    await skuDialog.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("SKU created.")).toBeVisible({ timeout: 10_000 });

    // Seed stock in STG-01-01-1-A via Inventory Lost & Found
    await switchRole("warehouse_manager");
    await page.goto(`${warehouseBaseEn}/inventory`);
    await page
      .getByRole("button", { name: /Lost & Found|Adjustment/i })
      .first()
      .click();
    const adjustDialog = page.getByRole("dialog");
    const stgBinOption = await adjustDialog
      .getByLabel(/Bin/i)
      .locator("option")
      .filter({ hasText: "STG-01-01-1-A" })
      .first()
      .getAttribute("value");
    expect(stgBinOption).toBeTruthy();
    if (stgBinOption) {
      await adjustDialog.getByLabel(/Bin/i).selectOption(stgBinOption);
    }
    await adjustDialog.getByLabel(/Quantity/i).fill("20");
    await adjustDialog.getByRole("button", { name: /^Confirm$/i }).click();
    await expect(page.getByText("Lost & Found adjustment saved.")).toBeVisible({
      timeout: 10_000,
    });

    const getOrderRow = (targetOrderNumber: string) =>
      page
        .locator(isMobileProject ? "div.md\\:hidden > div" : "tbody tr")
        .filter({ hasText: targetOrderNumber });

    // 4. SCR-02 Create Order + Allocate + VIP toggle as Dispatcher (wms_operator)
    await switchRole("wms_operator");
    await page.goto(`${warehouseBaseEn}/outbound`);
    await page.getByTestId("create-outbound-order-button").click();
    const orderDialog = page.getByRole("dialog");
    const orderNumber = `ORD-E2E-${suffix.slice(-4)}`;
    await orderDialog.getByLabel(/Order Number/i).fill(orderNumber);
    await orderDialog.getByLabel(/Quantity/i).fill("4");
    await orderDialog.getByRole("button", { name: /Save|Create/i }).click();
    const primaryOrderRow = getOrderRow(orderNumber);
    await expect(primaryOrderRow).toBeVisible({ timeout: 10_000 });
    await assertLayoutAndTouchTargets();

    await primaryOrderRow.getByRole("button", { name: /Allocate/i }).click();
    await expect(primaryOrderRow.getByText("Allocated", { exact: true })).toBeVisible({
      timeout: 10_000,
    });

    // 5. SCR-03 Unified Task Queue + SCR-04 Picking Terminal as Picker
    await switchRole("picker");
    await page.goto(`${warehouseBaseEn}/tasks`);
    await expect(page.locator("h1")).toContainText(/Warehouse Task Queue/i);
    if (isMobileProject) {
      await page.getByRole("button", { name: /Filters/i }).click();
      await expect(page.getByRole("dialog").getByText("VIP only")).toBeVisible();
      await page
        .getByRole("button", { name: /Close|Done|Apply/i })
        .first()
        .click();
    } else {
      await expect(page.getByText("VIP only")).toBeVisible();
    }
    await assertLayoutAndTouchTargets();

    await page.getByRole("button", { name: /Claim/i }).first().click();
    await page.waitForURL("**/outbound/*/pick", { timeout: 15_000 });
    await assertLayoutAndTouchTargets();

    const pickUrl = page.url();
    const orderId = pickUrl.split("/outbound/")[1]?.split("/pick")[0] ?? "";
    expect(orderId.length).toBeGreaterThan(10);

    await page.getByTestId("confirm-pick-button").click();
    await expect(page.getByText("Units transferred to your virtual cart.")).toBeVisible({
      timeout: 10_000,
    });
    await page.getByRole("button", { name: /Drop Off/i }).click();
    await page.waitForURL("**/tasks", { timeout: 15_000 });

    // 6. SCR-05 Checker Verification Terminal
    await switchRole("checker");
    await page.goto(`${warehouseBaseEn}/outbound/${orderId}/verify`);
    await assertLayoutAndTouchTargets();
    await page
      .getByLabel(/Verified Quantity/i)
      .first()
      .fill("4");
    await page.getByTestId("checker-verify-button").click();
    await page.waitForURL("**/outbound", { timeout: 15_000 });

    // 7. SCR-06 Packer Terminal + SCR-07 LabelPrintDialog (shipping_parcel + QR toggle)
    await switchRole("packer");
    await page.goto(`${warehouseBaseEn}/outbound/${orderId}/pack`);
    await assertLayoutAndTouchTargets();

    // Verify SCR-07 LabelPrintDialog opens and supports Code128 / QR format selector
    await page.getByRole("button", { name: /Print Parcel Labels/i }).click();
    const printDialog = page.getByRole("dialog");
    await expect(printDialog).toBeVisible({ timeout: 10_000 });
    await printDialog.locator("select").nth(1).selectOption("qr");
    await expect(printDialog.getByText("Preview (QR)")).toBeVisible();
    await printDialog
      .getByRole("button", { name: /Close|Cancel/i })
      .first()
      .click();

    await page.getByTestId("pack-and-stage-button").click();
    await page.waitForURL("**/outbound", { timeout: 15_000 });

    // 8. SCR-08 Loader Shipping Terminal
    await switchRole("loader");
    await page.goto(`${warehouseBaseEn}/outbound/${orderId}/ship`);
    await assertLayoutAndTouchTargets();
    await page.getByRole("button", { name: /Simulate Scan/i }).click();
    await page.getByTestId("confirm-shipment-button").click();
    await page.waitForURL("**/outbound", { timeout: 15_000 });
    const shippedOrderRow = getOrderRow(orderNumber);
    await expect(shippedOrderRow.getByText("Shipped", { exact: true })).toBeVisible({
      timeout: 10_000,
    });

    // 9. SCR-09 Supervisor Exception Dialog + SCR-10 Putback Terminal
    await switchRole("wms_operator");
    await page.goto(`${warehouseBaseEn}/outbound`);
    await page.getByTestId("create-outbound-order-button").click();
    const cancelOrderDialog = page.getByRole("dialog");
    const cancelOrderNumber = `ORD-PB-${suffix.slice(-4)}`;
    await cancelOrderDialog.getByLabel(/Order Number/i).fill(cancelOrderNumber);
    await cancelOrderDialog.getByLabel(/Quantity/i).fill("2");
    await cancelOrderDialog.getByRole("button", { name: /Save|Create/i }).click();
    const cancelOrderRow = getOrderRow(cancelOrderNumber);
    await expect(cancelOrderRow).toBeVisible({ timeout: 10_000 });
    await cancelOrderRow.getByRole("button", { name: /Allocate/i }).click();
    await expect(cancelOrderRow.getByText("Allocated", { exact: true })).toBeVisible({
      timeout: 10_000,
    });

    await switchRole("picker");
    await page.goto(`${warehouseBaseEn}/tasks`);
    await page.getByRole("button", { name: /Claim/i }).first().click();
    await page.waitForURL("**/outbound/*/pick", { timeout: 15_000 });
    await page.getByTestId("confirm-pick-button").click();
    await expect(page.getByText("Units transferred to your virtual cart.")).toBeVisible({
      timeout: 10_000,
    });

    await switchRole("warehouse_manager");
    await page.goto(`${warehouseBaseEn}/outbound`);
    await page
      .getByRole("button", { name: /Supervisor|Exception/i })
      .first()
      .click();
    const supDialog = page.getByRole("dialog");
    await expect(supDialog).toBeVisible({ timeout: 10_000 });
    await supDialog.getByRole("button", { name: /Submit|Apply|Confirm/i }).click();
    await expect(supDialog).toBeHidden({ timeout: 10_000 });

    await switchRole("picker");
    await page.goto(`${warehouseBaseEn}/tasks`);
    await page
      .getByRole("link", { name: /Execute|Putback|Open/i })
      .first()
      .click();
    await page.waitForURL("**/tasks/*/putback", { timeout: 15_000 });
    await assertLayoutAndTouchTargets();
    await page.getByTestId("complete-putback-button").click();
    await page.waitForURL("**/tasks", { timeout: 15_000 });
  });
});
