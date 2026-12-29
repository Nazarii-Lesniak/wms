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
    await page.fill('input[name="confirmPassword"]', "short");
    await page.click('button[type="submit"]');
    await expect(page.locator('[role="alert"]').first()).toBeVisible();

    await page.fill('input[name="email"]', email);
    await page.fill('input[name="password"]', "Password123!");
    await page.fill('input[name="confirmPassword"]', "Password123!");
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

    const currentUkUrl = page.url();
    const warehouseBaseUk = currentUkUrl.split("?")[0]?.replace(/\/$/, "") ?? currentUkUrl;

    // Switch language to English and verify theme toggle via embedded Account Settings (SCR-08, AC-05).
    await page.goto(`${warehouseBaseUk}/account`);
    await page.getByRole("link", { name: "EN" }).click();
    await page.waitForURL("**/en/w/*/account", { timeout: 15_000 });
    await assertNoOverflow();
    await page
      .getByRole("button", { name: /Dark|Light|Theme/i })
      .first()
      .click();

    const warehouseBase = page.url().replace(/\/account(?:\?.*)?$/, "");
    await page.goto(warehouseBase);

    // Switch active role via Role Switcher to Picker and back to System Administrator (AC-10).
    const roleSelect = page.locator("#role-switcher-select");
    await roleSelect.selectOption("picker");
    await expect(roleSelect).toHaveValue("picker");
    await roleSelect.selectOption("system_administrator");
    await expect(roleSelect).toHaveValue("system_administrator");

    // SCR-01 authenticated redirect away from /en/sign-in (AC-01).
    await page.goto("/en/sign-in");
    await page.waitForURL("**/en/w/*", { timeout: 15_000 });

    // SCR-10 Create Warehouse dialog inside Warehouse Settings displays 1-warehouse Free-tier cap (AC-07, AC-09).
    await page.goto(`${warehouseBase}/settings`);
    await page.locator('button[aria-label="Warehouse switcher"]:visible').click();
    await page.getByRole("menuitem", { name: "Create Custom Warehouse" }).click();
    const createDialog = page.getByRole("dialog", { name: "Create Custom Warehouse" });
    await expect(createDialog).toContainText("1 owned Custom Warehouse");
    await createDialog.getByRole("button", { name: "Close" }).click();

    // SCR-06 Module placeholder + SCR-08 embedded Account Settings (Pricing link, profile edit, password change).
    await page.goto(`${warehouseBase}/inbound`);
    await expect(page.locator("h1")).toContainText("Inbound");
    await page.goto("/en/account");
    await expect(page.locator('a[href="/en/pricing"]')).toBeVisible();
    await page.getByLabel("Display name").fill("Olena Updated");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("Profile updated.")).toBeVisible();
    await page.getByLabel("Current password").fill("Password123!");
    await page.getByLabel("New password").fill("Password123!");
    await page.getByRole("button", { name: "Change password" }).click();
    await expect(page.getByText("Password updated.")).toBeVisible();

    // SCR-07 Staff & Invitations: create Pending Invitation link + revoke an extra invitation.
    await page.goto(`${warehouseBase}/staff`);
    await expect(page.locator("h1")).toContainText("Staff & Invitations");
    await assertNoOverflow();

    await page.getByRole("button", { name: "Create invitation link" }).click();
    const inviteInput = page.locator("input[readonly]");
    await expect(inviteInput).toBeVisible({ timeout: 10_000 });
    const inviteUrl = await inviteInput.inputValue();

    // Create a second invitation and wait for both visible Revoke buttons before revoking the newest (AC-07).
    const visibleRevokeButtons = page.locator('button:visible:has-text("Revoke")');
    await expect(visibleRevokeButtons).toHaveCount(1, { timeout: 10_000 });
    await page.getByRole("button", { name: "Create invitation link" }).click();
    await expect(visibleRevokeButtons).toHaveCount(2, { timeout: 10_000 });
    await visibleRevokeButtons.first().click();
    await expect(visibleRevokeButtons).toHaveCount(1, { timeout: 10_000 });

    // SCR-03 Invite Redemption + Leave Warehouse + Direct-Add + Edit Roles + Remove Member (AC-04, AC-07, AC-09, AC-14).
    const joinerSuffix = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
    const joinerUsername = `jn_${joinerSuffix.slice(-10)}`;
    const joinerContext = await browser.newContext();
    const joinerPage = await joinerContext.newPage();
    try {
      await joinerPage.goto(inviteUrl);
      await expect(joinerPage.locator("h1")).toContainText("Warehouse invitation");
      await expect(joinerPage.locator("main")).toContainText(warehouseName);
      // Unauthenticated GET does not auto-redeem; follow Create account link preserving ?invite= token.
      await joinerPage.locator('a[href*="/sign-up?invite="]').click();
      await joinerPage.waitForURL("**/sign-up?invite=*", { timeout: 15_000 });

      await joinerPage.fill('input[name="email"]', `joiner_${joinerSuffix}@example.test`);
      await joinerPage.fill('input[name="password"]', "Password123!");
      await joinerPage.fill('input[name="confirmPassword"]', "Password123!");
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

      // Owner Direct-Adds the joiner back, verifies modal 0-role error, edits roles, then removes them (AC-07, AC-09).
      await page.reload();
      await page.getByLabel("Email or username").fill(joinerUsername);
      await page.getByRole("button", { name: "Direct add" }).click();
      await expect(page.locator(`p:visible:has-text("@${joinerUsername}")`)).toBeVisible({
        timeout: 10_000,
      });

      await page.locator('button:visible:has-text("Edit roles")').first().click();
      const editDialog = page.locator('[role="dialog"]');
      await editDialog.getByLabel("Picker").uncheck();
      await editDialog.getByRole("button", { name: "Save" }).click();
      await expect(editDialog.locator('[role="alert"]').first()).toBeVisible();
      await editDialog.getByLabel("Packer").check();
      await editDialog.getByRole("button", { name: "Save" }).click();
      await expect(editDialog).toBeHidden({ timeout: 10_000 });

      await page
        .locator(
          'button:visible[aria-label="Remove member"], button:visible:has-text("Remove member")',
        )
        .first()
        .click();
      await page.locator('[role="dialog"]').getByRole("button", { name: "Remove member" }).click();
      await expect(page.getByText(`@${joinerUsername}`)).toHaveCount(0, { timeout: 10_000 });

      // Displaced member visiting removed warehouse route gets redirected with ?notice=access_removed (AC-13, F-08).
      await joinerPage.goto(`${warehouseBase}/settings`);
      await joinerPage.waitForURL("**/en/onboarding?notice=access_removed", { timeout: 15_000 });
      await expect(joinerPage.locator('[role="alert"]')).toContainText(
        "You no longer have access to that warehouse.",
      );
    } finally {
      await joinerContext.close();
    }

    // SCR-08 Warehouse Settings: metadata edit + verbatim Danger Zone confirmation (AC-13).
    const renamedWarehouse = `${warehouseName} Edited`;
    await page.goto(`${warehouseBase}/settings`);
    await expect(page.locator("h1")).toContainText("Warehouse settings");
    await page.getByLabel("Warehouse name").fill(renamedWarehouse);
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("Warehouse settings saved.")).toBeVisible({ timeout: 10_000 });

    await page.getByRole("button", { name: "Delete warehouse permanently" }).click();

    const confirmInput = page.locator(`input[placeholder="${renamedWarehouse}"]`);
    await confirmInput.fill(renamedWarehouse.toLowerCase());
    const dialogConfirmButton = page
      .locator('[role="dialog"]')
      .getByRole("button", { name: "Delete warehouse permanently" });
    await expect(dialogConfirmButton).toBeDisabled();

    await confirmInput.fill(renamedWarehouse);
    await expect(dialogConfirmButton).toBeEnabled();
    await dialogConfirmButton.click();

    await page.waitForURL("**/en/onboarding?notice=warehouse_deleted", { timeout: 15_000 });
    await expect(page.locator('[role="alert"]')).toContainText("permanently deleted");

    // Sign out -> SCR-01 Sign-in wrong password error -> valid sign-in (AC-01, AC-02).
    await page.getByRole("button", { name: "Sign out" }).click();
    await page.waitForURL("**/en/sign-in", { timeout: 15_000 });
    await page.fill('input[name="identifier"]', email);
    await page.fill('input[name="password"]', "WrongPass123!");
    await page.click('button[type="submit"]');
    await expect(page.locator('[role="alert"]').first()).toBeVisible();

    await page.fill('input[name="password"]', "Password123!");
    await page.click('button[type="submit"]');
    await page.waitForURL("**/en/onboarding", { timeout: 15_000 });
  });
});
