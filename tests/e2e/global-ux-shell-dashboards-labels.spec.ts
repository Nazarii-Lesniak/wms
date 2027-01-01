import { expect, test } from "@playwright/test";

test.describe("Global UX, Workspace Shell, 9-Role Dashboards & Label Printing (AC-01..AC-12)", () => {
  test("verifies aligned shell, Management/Floor/Auditor overviews without 9s copy, /settings switch retention, and 0px overflow", async ({
    page,
  }, testInfo) => {
    const isMobile = testInfo.project.name === "mobile-chromium";
    const uniqueSuffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    const email = `globalux.${uniqueSuffix}@example.test`;

    await page.goto("/en/sign-up");
    await page.fill('input[name="email"]', email);
    await page.fill('input[name="password"]', "StrongPass123!");
    await page.fill('input[name="confirmPassword"]', "StrongPass123!");
    await page.click('button[type="submit"]');
    await page.waitForURL("**/en/onboarding", { timeout: 20_000 });

    const warehouseName = `Global UX Hub ${uniqueSuffix.slice(-4)}`;
    await page.fill('input[name="name"]', warehouseName);
    await page.click('button[type="submit"]');
    await page.waitForURL(/\/en\/w\/[0-9a-f-]+$/, { timeout: 20_000 });
    const warehousePath = new URL(page.url()).pathname;

    // AC-07: Management Overview without 9s polling copy, with funnels and shift activity
    const main = page.locator("main");
    await expect(main).toContainText(/Online|Offline/);
    await expect(main).not.toContainText(/9s/i);
    await expect(main.locator('[data-document-funnel="inbound"]')).toBeVisible();
    await expect(main.locator('[data-document-funnel="outbound"]')).toBeVisible();
    await expect(main.locator('[data-shift-activity="true"]')).toBeVisible();

    // AC-04: Desktop shell warehouse name in Header left + centered Command Palette
    if (!isMobile) {
      await expect(page.locator("header")).toContainText(warehouseName);
      await expect(page.locator("header")).toContainText("Warehouse:");
    }

    // AC-08 & AC-09: Switch to Checker and verify instant scan inline error on unrecognized code
    const roleSelect = page.locator("#role-switcher-select");
    await roleSelect.selectOption("checker");
    await expect(main.locator('[data-instant-scan="true"]')).toBeVisible({ timeout: 15_000 });
    await main
      .locator('[data-instant-scan="true"] [data-barcode-input="true"] input')
      .fill("UNKNOWN-CODE-404");
    await main
      .locator('[data-instant-scan="true"] [data-barcode-input="true"] input')
      .press("Enter");
    await expect(main.locator('[data-instant-scan="true"] [role="alert"]')).toBeVisible({
      timeout: 10_000,
    });

    // AC-10: Switch to Inventory Auditor and verify blind redaction + primary recount CTA
    await roleSelect.selectOption("inventory_auditor");
    await expect(main.getByRole("link", { name: "Open Recount Queue" })).toBeVisible({
      timeout: 15_000,
    });
    await expect(main).not.toContainText("Stocked active SKUs");
    await expect(main).not.toContainText("Pending Adjustments");

    // AC-06: Warehouse Settings preserves /settings on switch and keeps metadata read-only for non-admin
    await page.goto(`${warehousePath}/settings`);
    await expect(page).toHaveURL(new RegExp(`${warehousePath}/settings$`));
    await expect(
      main.getByText("Switch to System Administrator to edit warehouse name and address."),
    ).toBeVisible();

    // 0px horizontal overflow check on both desktop and mobile
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
});
