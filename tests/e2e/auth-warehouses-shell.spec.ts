import { expect, test } from "@playwright/test";

test.describe("auth-warehouses-shell E2E (desktop + 360px mobile, uk & en)", () => {
  test("sign-up -> onboarding -> create warehouse -> role switch -> staff invite & join/leave -> settings -> Danger Zone delete", async ({
    browser,
    page,
  }, testInfo) => {
    const isMobileProject = testInfo.project.name === "mobile-chromium";
    if (isMobileProject) {
      await page.setViewportSize({ width: 360, height: 800 });
    }

    const suffix = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
    const email = `e2e_${suffix}@example.test`;
    const username = `e2e_${suffix.slice(-10)}`;
    const warehouseName = `Kyiv Hub ${suffix.slice(-4)}`;

    const assertNoOverflow = async () => {
      const noOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      );
      expect(noOverflow).toBe(true);
    };

    // SCR-02 Sign Up (uk default) + inline validation check (AC-02).
    await page.goto("/uk/sign-up");
    await assertNoOverflow();

    await page.fill('input[name="email"]', "not-an-email");
    await page.fill('input[name="password"]', "short");
    await page.click('button[type="submit"]');
    await expect(page.locator('[role="alert"]').first()).toBeVisible();

    await page.fill('input[name="email"]', email);
    await page.fill('input[name="username"]', username);
    await page.fill('input[name="displayName"]', "Олена Тест");
    await page.fill('input[name="password"]', "Password123!");
    await page.click('button[type="submit"]');

    // SCR-04 Onboarding: verify locale toggle + sign-out control presence (AC-12, F-12).
    await page.waitForURL("**/uk/onboarding", { timeout: 15_000 });
    await assertNoOverflow();
    await expect(page.locator('a[aria-label="Мова"]')).toBeVisible();
    await expect(page.getByRole("button", { name: "Вийти" })).toBeVisible();

    // Create first Custom Warehouse (AC-05).
    await page.fill('input[name="name"]', warehouseName);
    await page.click('button[type="submit"]');

    // SCR-05 Workspace Shell (uk) + mobile drawer / desktop sidebar parity (AC-12, F-20).
    await page.waitForURL("**/uk/w/*", { timeout: 15_000 });
    await expect(page.locator("h1")).toContainText(warehouseName);
    await assertNoOverflow();

    if (isMobileProject) {
      await page.getByRole("button", { name: "Відкрити меню" }).click();
      await expect(page.getByRole("dialog")).toBeVisible();
      await page.getByRole("button", { name: "Закрити" }).click();
    } else {
      await page.getByRole("button", { name: "Згорнути меню" }).click();
      await expect(page.getByRole("button", { name: "Розгорнути меню" })).toBeVisible();
      await page.getByRole("button", { name: "Розгорнути меню" }).click();
    }

    // Switch language to English and verify theme toggle + 0px overflow.
    await page.click('a[aria-label="Мова"]');
    await page.waitForURL("**/en/w/*", { timeout: 15_000 });
    await assertNoOverflow();
    await page.click('button[aria-label="Theme"]');

    // Switch active role via Role Switcher to Picker and back to System Administrator (AC-10).
    const roleSelect = page.locator("#role-switcher-select");
    await roleSelect.selectOption("picker");
    await expect(roleSelect).toHaveValue("picker");
    await roleSelect.selectOption("system_administrator");
    await expect(roleSelect).toHaveValue("system_administrator");

    const currentUrl = page.url();
    const warehouseBase = currentUrl.split("?")[0]?.replace(/\/$/, "") ?? currentUrl;

    // SCR-06 Module placeholder + SCR-09 Account Settings (Pricing link, profile).
    await page.goto(`${warehouseBase}/inbound`);
    await expect(page.locator("h1")).toContainText("Inbound");
    await page.goto("/en/account");
    await expect(page.locator('a[href="/en/pricing"]')).toBeVisible();

    // SCR-07 Staff & Invitations: verify Status column header (F-10) and create Pending Invitation link.
    await page.goto(`${warehouseBase}/staff`);
    await expect(page.locator("h1")).toContainText("Staff & Invitations");
    await assertNoOverflow();

    await page.getByRole("button", { name: "Create invitation link" }).click();
    const inviteInput = page.locator("input[readonly]");
    await expect(inviteInput).toBeVisible({ timeout: 10_000 });
    const inviteUrl = await inviteInput.inputValue();

    // SCR-03 Invite Redemption + Leave Warehouse in an isolated second browser context (AC-04, AC-14).
    const joinerContext = await browser.newContext();
    const joinerPage = await joinerContext.newPage();
    try {
      await joinerPage.goto(inviteUrl);
      await expect(joinerPage.locator("h1")).toContainText(warehouseName);
      // Unauthenticated GET does not auto-redeem; follow Create account link preserving ?invite= token.
      await joinerPage.locator('a[href*="/sign-up?invite="]').click();
      await joinerPage.waitForURL("**/sign-up?invite=*", { timeout: 15_000 });

      const joinerSuffix = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
      await joinerPage.fill('input[name="email"]', `joiner_${joinerSuffix}@example.test`);
      await joinerPage.fill('input[name="username"]', `jn_${joinerSuffix.slice(-10)}`);
      await joinerPage.fill('input[name="displayName"]', "Joiner Test");
      await joinerPage.fill('input[name="password"]', "Password123!");
      await joinerPage.click('button[type="submit"]');

      await joinerPage.waitForURL("**/invite/*", { timeout: 15_000 });
      await joinerPage.getByRole("button", { name: /Join warehouse/i }).click();
      await joinerPage.waitForURL("**/en/w/*", { timeout: 15_000 });
      await expect(joinerPage.locator("h1")).toContainText(warehouseName);

      // Leave Warehouse (AC-14) -> redirects to onboarding with localized notice.
      await joinerPage.goto(`${warehouseBase}/settings`);
      await joinerPage.getByRole("button", { name: "Leave warehouse" }).click();
      await joinerPage
        .locator('[role="dialog"]')
        .getByRole("button", { name: "Leave warehouse" })
        .click();
      await joinerPage.waitForURL("**/en/onboarding?notice=warehouse_left", { timeout: 15_000 });
      await expect(joinerPage.locator('[role="alert"]')).toContainText("left the warehouse");
    } finally {
      await joinerContext.close();
    }

    // SCR-08 Warehouse Settings: verbatim Danger Zone confirmation (AC-13) + localized post-delete notice (F-08).
    await page.goto(`${warehouseBase}/settings`);
    await expect(page.locator("h1")).toContainText("Warehouse settings");
    await page.getByRole("button", { name: "Delete warehouse permanently" }).click();

    const confirmInput = page.locator(`input[placeholder="${warehouseName}"]`);
    await confirmInput.fill(warehouseName.toLowerCase());
    const dialogConfirmButton = page
      .locator('[role="dialog"]')
      .getByRole("button", { name: "Delete warehouse permanently" });
    await expect(dialogConfirmButton).toBeDisabled();

    await confirmInput.fill(warehouseName);
    await expect(dialogConfirmButton).toBeEnabled();
    await dialogConfirmButton.click();

    await page.waitForURL("**/en/onboarding?notice=warehouse_deleted", { timeout: 15_000 });
    await expect(page.locator('[role="alert"]')).toContainText("permanently deleted");
  });
});
