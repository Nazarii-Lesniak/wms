import { expect, test } from "@playwright/test";

const hasDatabase = Boolean(process.env.DATABASE_URL);

test.describe("T20 / R4: cycle-counts-audit desktop & mobile E2E", () => {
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

  test("authenticated SCR-01..SCR-07 flows, uk/en parity, auditor secrecy, CLS <= 0.1, >= 44px touch targets, and hidden-tab polling pause", async ({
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

    // 1. Sign up in Ukrainian (default) and create a workspace
    const suffix = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
    const email = `audit_e2e_${suffix}@example.test`;
    const username = `ae2e_${suffix.slice(-10)}`;
    const warehouseName = `Audit Hub ${suffix.slice(-4)}`;

    await page.goto("/uk/sign-up");
    await page.fill('input[name="email"]', email);
    await page.fill('input[name="username"]', username);
    await page.fill('input[name="displayName"]', `Audit E2E ${suffix.slice(-4)}`);
    await page.fill('input[name="password"]', "AuditPass123!");
    await page.click('button[type="submit"]');
    await page.waitForURL("**/uk/onboarding", { timeout: 15_000 });

    await page.fill('input[name="name"]', warehouseName);
    await page.click('button[type="submit"]');
    await page.waitForURL("**/uk/w/*", { timeout: 15_000 });

    const warehouseBaseUk = page.url().split("?")[0]?.replace(/\/$/, "") ?? page.url();
    const warehouseId = warehouseBaseUk.split("/").pop() ?? "";
    expect(warehouseId.length).toBeGreaterThan(10);

    // 2. Verify SCR-01 in Ukrainian (default) and switch to English
    await page.goto(`${warehouseBaseUk}/audit`);
    await expect(page.locator("h1")).toContainText("Кампанії циклічного переобліку");
    await assertLayoutAndTouchTargets();

    await page.click('a[aria-label="Мова"]');
    await page.waitForURL("**/en/w/*/audit", { timeout: 15_000 });
    await expect(page.locator("h1")).toContainText(/Cycle Count Campaigns/i);
    await assertLayoutAndTouchTargets();

    const warehouseBaseEn = `/en/w/${warehouseId}`;

    // 3. Seed an active Storage Zone & Bin via topology UI if needed, then launch a campaign (SCR-02)
    await page.goto(`${warehouseBaseEn}/topology`);
    const createZoneBtn = page.getByRole("button", { name: "Create Zone" }).first();
    if (await createZoneBtn.isVisible()) {
      await createZoneBtn.click();
      const zoneDialog = page.getByRole("dialog");
      await zoneDialog.getByLabel(/Zone code/i).fill("STG");
      await zoneDialog.getByLabel(/Display name/i).fill("Main Storage");
      await zoneDialog.getByRole("button", { name: "Save" }).click();
      await expect(page.getByText("Zone created.")).toBeVisible({ timeout: 10_000 });
    }

    const createBinBtn = page.getByRole("button", { name: "Create Bin" }).first();
    if (await createBinBtn.isVisible()) {
      await createBinBtn.click();
      const binDialog = page.getByRole("dialog");
      await binDialog.getByLabel(/Aisle/i).fill("01");
      await binDialog.getByLabel(/Rack/i).fill("01");
      await binDialog.getByLabel(/Slot/i).fill("A");
      await binDialog.getByRole("button", { name: "Save" }).click();
      await expect(page.getByText("Bin created.")).toBeVisible({ timeout: 10_000 });
    }

    // Launch a Cycle Count Campaign (SCR-01 -> SCR-02)
    await page.goto(`${warehouseBaseEn}/audit`);
    await page.getByRole("button", { name: "Launch Campaign" }).click();
    const launchDialog = page.getByRole("dialog", { name: "Launch Campaign" });
    await launchDialog.getByLabel("Campaign Title").fill("E2E Full-Bin Sweep");
    await launchDialog.getByRole("checkbox").first().check();
    await launchDialog.getByRole("button", { name: "Launch Campaign" }).click();
    await expect(page.getByText(/Campaign launched/i)).toBeVisible({ timeout: 10_000 });

    // Open campaign detail and verify SCR-07 FreezeHoldDialog trigger
    await page.getByRole("link", { name: "E2E Full-Bin Sweep" }).first().click();
    await page.waitForURL("**/en/w/*/audit/campaigns/*", { timeout: 15_000 });
    await page.getByRole("button", { name: "Manage Freeze Holds" }).first().click();
    const holdDialog = page.getByRole("dialog", { name: /Bin Freeze Holds/i });
    await expect(holdDialog.getByText("Cycle Count Hold")).toBeVisible();
    await holdDialog.getByRole("button", { name: "Layer Manual Hold" }).click();
    await expect(holdDialog).toBeHidden({ timeout: 10_000 });

    // 4. Switch to Inventory Auditor: verify SCR-03 queue secrecy + SCR-04 blind count submit with unmatched finding
    await switchRole("inventory_auditor");
    const auditorApiResponses: string[] = [];
    for (const endpoint of [
      `/api/w/${warehouseId}/audit/campaigns`,
      `/api/w/${warehouseId}/audit/recounts`,
      `/api/w/${warehouseId}/audit/adjustments`,
    ]) {
      const apiRes = await page.request.get(endpoint);
      expect(apiRes.status()).toBe(200);
      auditorApiResponses.push(await apiRes.text());
    }
    expect(auditorApiResponses.length).toBe(3);

    await page.goto(`${warehouseBaseEn}/audit`);
    await expect(page.getByRole("button", { name: "Launch Campaign" })).toHaveCount(0);
    expect(await page.content()).not.toContain("expectedQuantity");

    await page.goto(`${warehouseBaseEn}/audit/recounts`);
    await expect(page.locator("h1")).toContainText(/Blind Recount Queue/i);
    await assertLayoutAndTouchTargets();

    const claimBtn = page.getByRole("button", { name: "Claim Task" }).first();
    await expect(claimBtn).toBeVisible({ timeout: 10_000 });
    await claimBtn.click();
    await page.waitForURL("**/en/w/*/audit/recounts/*", { timeout: 15_000 });

    // Verify SCR-04 assigned-Bin prompt, log an Unmatched Finding so a Pending Review adjustment is created, and submit
    await expect(page.getByText(/Confirm Bin Address/i)).toBeVisible();
    await page.getByLabel(/Scanned SKU Code/i).fill("UNLISTED-E2E-01");
    await page.getByRole("button", { name: "Log Unmatched Finding" }).click();
    await expect(page.getByText("UNLISTED-E2E-01")).toBeVisible();
    await page.getByRole("button", { name: "Submit Blind Count" }).click();
    await page.waitForURL("**/en/w/*/audit/recounts", { timeout: 15_000 });

    for (const payload of auditorApiResponses) {
      expect(payload).not.toContain("expectedQuantity");
      expect(payload).not.toContain("varianceQuantity");
    }

    // 5. Verify SCR-05 Adjustments Queue & SCR-06 AdjustmentReviewClient as Warehouse Manager, plus hidden-tab polling pause
    await switchRole("warehouse_manager");
    await page.goto(`${warehouseBaseEn}/audit/adjustments`);
    await expect(page.locator("h1")).toContainText(/Discrepancy Adjustments/i);
    await assertLayoutAndTouchTargets();

    // Open the Pending Review adjustment (SCR-06) and exercise supervisor Reject & Recount flow
    const adjustmentLink = page.locator(`a[href*="/audit/adjustments/"]`).first();
    await expect(adjustmentLink).toBeVisible({ timeout: 10_000 });
    await adjustmentLink.click();
    await page.waitForURL("**/en/w/*/audit/adjustments/*", { timeout: 15_000 });
    await assertLayoutAndTouchTargets();
    await expect(page.getByText(/UNLISTED-E2E-01/)).toBeVisible();

    await page.getByRole("button", { name: "Reject & Recount" }).click();
    const rejectDialog = page.getByRole("dialog", { name: /Reject & Recount/i });
    await rejectDialog.getByRole("button", { name: "Reject & Recount" }).click();
    await expect(page.getByText(/Adjustment rejected/i)).toBeVisible({ timeout: 10_000 });

    // Simulate hidden tab and verify 0 audit polling requests fire while hidden
    await page.goto(`${warehouseBaseEn}/audit/adjustments`);
    let hiddenPollCount = 0;
    page.on("request", (req) => {
      if (req.url().includes(`/w/${warehouseId}/audit`)) {
        hiddenPollCount += 1;
      }
    });
    await page.evaluate(() => {
      Object.defineProperty(document, "visibilityState", {
        configurable: true,
        get: () => "hidden",
      });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await page.waitForTimeout(10_500);
    expect(hiddenPollCount).toBe(0);
  });
});
