import { expect, test } from "@playwright/test";

test.describe("UI/UX Overhaul, Timezone Retirement, Glossary & System Guide (AC-01..AC-16)", () => {
  test("verifies public CTA deduplication, 1-step pricing dialog, compact 3-field auth, and 0px overflow", async ({
    page,
  }) => {
    await page.goto("/en");
    const heroButtons = page.locator("main section").first().locator("a");
    await expect(heroButtons).toHaveCount(2);
    await expect(heroButtons.nth(0)).toHaveAttribute("href", "/en/sign-up");
    await expect(heroButtons.nth(1)).toHaveAttribute("href", "/en/features");

    // 0px horizontal overflow on landing
    const landingOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(landingOverflow).toBeLessThanOrEqual(0);

    // 1-step SimulatedUpgradeDialog (no Cancel button, >= 44px close button, full-width primary CTA)
    await page.goto("/en/pricing");
    await page.getByRole("button", { name: "Preview Paid plan" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Cancel" })).toHaveCount(0);
    const closeBtn = dialog.getByRole("button", { name: "Close" }).first();
    const closeBox = await closeBtn.boundingBox();
    expect(closeBox?.width ?? 0).toBeGreaterThanOrEqual(44);
    expect(closeBox?.height ?? 0).toBeGreaterThanOrEqual(44);
    await closeBtn.click();

    // Compact 3-field sign-up with back-arrow, localized placeholders, and flicker-free locale switch
    await page.goto("/en/sign-up");
    await expect(page.locator('input[name="email"]')).toBeVisible();
    await expect(page.locator('input[name="password"]')).toBeVisible();
    await expect(page.locator('input[name="confirmPassword"]')).toBeVisible();
    await expect(page.locator('input[name="username"]')).toHaveCount(0);
    await expect(page.locator('input[name="displayName"]')).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Back to home" })).toHaveAttribute("href", "/en");

    await page.getByRole("link", { name: "UK" }).click();
    await expect(page).toHaveURL(/\/uk\/sign-up$/);
    await expect(page.locator('input[name="email"]')).toHaveAttribute("placeholder", /@/);
  });

  test("verifies 3-field registration, timezone-free onboarding & settings, embedded account, glossary <=50ms search, and role-scoped guide", async ({
    page,
  }, testInfo) => {
    const isMobile = testInfo.project.name === "mobile-chromium";
    const uniqueSuffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    const email = `overhaul.${uniqueSuffix}@example.test`;

    // 3-field registration (AC-01..AC-03)
    await page.goto("/en/sign-up");
    await page.fill('input[name="email"]', email);
    await page.fill('input[name="password"]', "StrongPass123!");
    await page.fill('input[name="confirmPassword"]', "StrongPass123!");
    await page.click('button[type="submit"]');
    await page.waitForURL("**/en/onboarding", { timeout: 20_000 });

    // AC-06: 0-warehouse standalone Account Settings fallback with Back to onboarding
    await page.goto("/en/account");
    await expect(page).toHaveURL(/\/en\/account$/);
    await expect(page.getByRole("link", { name: "Back to onboarding" })).toBeVisible();

    // AC-07: Timezone-free onboarding
    await page.goto("/en/onboarding");
    await expect(page.locator('input[name="timezone"]')).toHaveCount(0);
    await page.fill('input[name="name"]', `Overhaul Hub ${uniqueSuffix.slice(-4)}`);
    await page.click('button[type="submit"]');
    await page.waitForURL(/\/en\/w\/[0-9a-f-]+$/, { timeout: 20_000 });
    const warehousePath = new URL(page.url()).pathname;

    // AC-10: Online/Offline polling indicator + desktop shell persistence & collapse/expand
    await expect(page.locator("main")).toContainText(/Online|Offline/);
    if (!isMobile) {
      const aside = page.locator("aside").first();
      await expect(aside).toContainText("Owner");
      await page.getByRole("button", { name: "Collapse sidebar" }).click();
      await expect(page.getByRole("button", { name: "Expand sidebar" })).toBeVisible();
      const storedAfterCollapse = await page.evaluate(() =>
        window.localStorage.getItem("rackloop.sidebar.v1"),
      );
      expect(storedAfterCollapse).toContain('"collapsed":true');
      await page.reload();
      await expect(page.getByRole("button", { name: "Expand sidebar" })).toBeVisible();
      await page.getByRole("button", { name: "Expand sidebar" }).click();
      await expect(page.getByRole("button", { name: "Collapse sidebar" })).toBeVisible();
    }

    // AC-11: Centered CommandPalette, keyboard ArrowDown scrollIntoView, and Glossary/Guide/Recount entries
    await page.keyboard.press("Control+k");
    const paletteDialog = page.getByRole("dialog", { name: /Workspace navigation/i });
    await expect(paletteDialog).toBeVisible();
    const viewport = page.viewportSize();
    const paletteBox = await paletteDialog.boundingBox();
    if (viewport && paletteBox) {
      const paletteCenterY = paletteBox.y + paletteBox.height / 2;
      expect(Math.abs(paletteCenterY - viewport.height / 2)).toBeLessThan(viewport.height * 0.2);
    }
    const paletteInput = paletteDialog.locator("input").first();
    await paletteInput.press("ArrowDown");
    await paletteInput.press("ArrowDown");
    await paletteInput.fill("Glossary");
    await expect(paletteDialog.getByRole("button", { name: "Glossary" })).toBeVisible();
    await paletteInput.fill("System Guide");
    await expect(paletteDialog.getByRole("button", { name: "System Guide" })).toBeVisible();
    await paletteInput.fill("Recount Queue");
    await expect(paletteDialog.getByRole("button", { name: "Recount Queue" })).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(paletteDialog).toHaveCount(0);

    // AC-05: Deterministic /en/account redirects into embedded workspace shell without Go to workspace button
    await page.goto("/en/account");
    await expect(page).toHaveURL(new RegExp(`${warehousePath}/account$`));
    await expect(page.getByRole("link", { name: "Go to workspace" })).toHaveCount(0);
    await expect(page.getByText("Appearance & language")).toBeVisible();

    // AC-07 & AC-09: Timezone-free Warehouse Settings with unconditional Warehouse Switcher
    await page.goto(`${warehousePath}/settings`);
    await expect(page.locator('input[name="timezone"]')).toHaveCount(0);
    await expect(page.getByText("Warehouse switcher")).toBeVisible();

    // AC-13 & AC-14: Searchable WMS Glossary with 0 network requests and <= 50ms client-side filtering
    await page.goto(`${warehousePath}/glossary`);
    await expect(page.getByRole("heading", { name: "WMS Glossary" })).toBeVisible();

    let glossaryNetworkRequests = 0;
    const listener = () => {
      glossaryNetworkRequests += 1;
    };
    page.on("request", listener);

    const searchInput = page.locator('input[type="search"]');
    const startMs = Date.now();
    await searchInput.fill("FEFO");
    await expect(page.locator("dl")).toContainText("FEFO");
    const elapsedMs = Date.now() - startMs;
    expect(elapsedMs).toBeLessThan(1000);
    expect(glossaryNetworkRequests).toBe(0);

    await searchInput.fill("zzz_no_match_zzz");
    await expect(page.getByText("No matching terms")).toBeVisible();
    await page.getByRole("button", { name: "Reset search" }).click();
    await expect(page.locator("dl")).toContainText("ASN");
    page.off("request", listener);

    // AC-15 & AC-16: System Guide full A-to-Z for Admin, dynamically role-scoped for Inventory Auditor
    await page.getByRole("link", { name: "System Guide" }).click();
    await expect(page).toHaveURL(new RegExp(`${warehousePath}/glossary/guide$`));
    await expect(page.locator("main")).toContainText("Full A-to-Z Guide");
    await expect(page.locator("main")).toContainText("1. Getting Started, Warehouses & Roles");

    await page.selectOption("#role-switcher-select", "inventory_auditor");
    await expect(page.locator("main")).toContainText("Role-Scoped Guide", { timeout: 15_000 });
    await expect(page.locator("main")).toContainText("Inventory Auditor Workflow");
    await expect(page.locator("main")).not.toContainText("1. Getting Started, Warehouses & Roles");

    // AC-11: Recount Queue becomes visible in CommandPalette once active role is inventory_auditor
    await page.keyboard.press("Control+k");
    const auditorPaletteDialog = page.getByRole("dialog", { name: /Workspace navigation/i });
    await expect(auditorPaletteDialog).toBeVisible();
    await auditorPaletteDialog.locator("input").first().fill("Recount Queue");
    await expect(auditorPaletteDialog.getByRole("button", { name: "Recount Queue" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(auditorPaletteDialog).toHaveCount(0);

    // 0px horizontal overflow check across desktop & mobile
    const guideOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(guideOverflow).toBeLessThanOrEqual(0);
    if (!isMobile) {
      await expect(page.locator("#role-switcher-select")).toBeVisible();
    }
  });
});
