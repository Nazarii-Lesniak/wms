import { expect, test } from "@playwright/test";

test.describe("auth-warehouses-shell E2E (desktop + 360px mobile, uk & en)", () => {
  test("sign-up -> onboarding -> create warehouse -> role switch -> staff invite -> Danger Zone delete with 0px overflow at 360px", async ({
    page,
  }) => {
    const suffix = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
    const email = `e2e_${suffix}@example.test`;
    const username = `e2e_${suffix.slice(-10)}`;
    const warehouseName = `Kyiv Hub ${suffix.slice(-4)}`;

    // Start on Ukrainian sign-up screen and verify 0px horizontal overflow at 360px mobile width.
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto("/uk/sign-up");
    const overflowSignUp = await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    );
    expect(overflowSignUp).toBe(true);

    await page.fill('input[name="email"]', email);
    await page.fill('input[name="username"]', username);
    await page.fill('input[name="displayName"]', "Олена Тест");
    await page.fill('input[name="password"]', "Password123!");
    await page.click('button[type="submit"]');

    // Lands on onboarding screen.
    await page.waitForURL("**/uk/onboarding", { timeout: 15_000 });
    const overflowOnboarding = await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    );
    expect(overflowOnboarding).toBe(true);

    // Create first Custom Warehouse.
    await page.fill('input[name="name"]', warehouseName);
    await page.click('button[type="submit"]');

    // Lands in workspace shell (SCR-05).
    await page.waitForURL("**/uk/w/*", { timeout: 15_000 });
    await expect(page.locator("h1")).toContainText(warehouseName);

    const overflowShellUk = await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    );
    expect(overflowShellUk).toBe(true);

    // Switch language to English and verify 0px overflow.
    await page.click('a[aria-label="Мова"]');
    await page.waitForURL("**/en/w/*", { timeout: 15_000 });
    const overflowShellEn = await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    );
    expect(overflowShellEn).toBe(true);

    // Switch active role via Role Switcher to Picker and back to System Administrator.
    const roleSelect = page.locator("#role-switcher-select");
    await roleSelect.selectOption("picker");
    await expect(roleSelect).toHaveValue("picker");
    await roleSelect.selectOption("system_administrator");
    await expect(roleSelect).toHaveValue("system_administrator");

    // Navigate to Staff & Invitations (SCR-07) and create a Pending Invitation link.
    const currentUrl = page.url();
    const warehouseBase = currentUrl.replace(/\/$/, "");
    await page.goto(`${warehouseBase}/staff`);
    await expect(page.locator("h1")).toContainText("Staff & Invitations");
    const overflowStaff = await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    );
    expect(overflowStaff).toBe(true);

    await page.getByRole("button", { name: "Create invitation link" }).click();
    await expect(page.locator("input[readonly]")).toBeVisible({ timeout: 10_000 });

    // Navigate to Warehouse Settings (SCR-08) and delete via verbatim Danger Zone confirmation.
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

    // Routed back to empty onboarding after atomic deletion.
    await page.waitForURL("**/en/onboarding", { timeout: 15_000 });
  });
});
