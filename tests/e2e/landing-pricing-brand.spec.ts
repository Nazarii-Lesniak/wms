import { expect, test } from "@playwright/test";

test.describe("RackLoop landing, overview, pricing demo, SEO, and recovery", () => {
  test("renders bilingual landing, overview, and 10-row pricing with repeatable simulated upgrade", async ({
    page,
  }) => {
    await page.goto("/uk");
    await expect(page.locator("h1")).toHaveText("RackLoop");
    await expect(page.locator("main")).not.toContainText(
      "9 операційних ролей · Нульова розбіжність журналу",
    );
    await expect(page.locator("footer")).toContainText("© 2026 RackLoop");
    await expect(
      page.locator('footer a[href="https://github.com/Nazarii-Lesniak/wms"]'),
    ).toBeVisible();
    await expect(page.getByRole("link", { name: "Тарифи" }).first()).toBeVisible();

    // AC-01/AC-05: Clicking PublicHeader logo while scrolled down on landing scrolls smoothly to top.
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await page.locator('header a[href="/uk"]').first().click();
    await page.waitForFunction(() => window.scrollY === 0);

    await page.goto("/en/features");
    await expect(page.locator("h1")).toContainText("RackLoop");

    await page.goto("/en/pricing");
    await expect(page.locator("table tbody tr")).toHaveCount(10);
    await expect(page.getByRole("button", { name: "Preview Paid upgrade" })).toBeVisible();

    await page.getByRole("button", { name: "Preview Paid upgrade" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.locator("input")).toHaveCount(0);
    await dialog.getByRole("button", { name: "Confirm demo upgrade" }).click();
    await expect(dialog).toContainText("Demo upgrade preview complete");
    await dialog.getByRole("button", { name: "Close" }).first().click();
    await expect(dialog).toBeHidden();
  });

  test("gates RackLoopLogo animation and reserved square dimensions by viewport and reduced-motion (AC-02)", async ({
    page,
  }, testInfo) => {
    const isMobileProject = testInfo.project.name === "mobile-chromium";
    await page.goto("/en");
    const heroLogo = page.locator('[data-logo-variant="hero"]');
    const headerLogo = page.locator("header [data-logo-variant='static']");

    await expect(heroLogo).toHaveCount(1);
    const heroBox = await heroLogo.boundingBox();
    const headerBox = await headerLogo.boundingBox();
    expect(headerBox?.width).toBe(32);
    expect(headerBox?.height).toBe(32);
    await expect(headerLogo).toHaveAttribute("data-logo-animated", "false");

    if (isMobileProject) {
      await expect(heroLogo).toHaveAttribute("data-logo-animated", "false");
      expect(heroBox?.width).toBe(200);
      expect(heroBox?.height).toBe(200);
    } else {
      await expect(heroLogo).toHaveAttribute("data-logo-animated", "true");
      expect(heroBox?.width).toBe(250);
      expect(heroBox?.height).toBe(250);
    }
  });

  test("respects reduced-motion on desktop landing hero (AC-02)", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/en");
    const heroLogo = page.locator('[data-logo-variant="hero"]');
    await expect(heroLogo).toHaveCount(1);
    await expect(heroLogo).toHaveAttribute("data-logo-animated", "false");
  });

  test("degrades stale or expired session cookie cleanly to guest mode without redirect loops (AC-06)", async ({
    browser,
  }) => {
    const context = await browser.newContext();
    await context.addCookies([
      {
        name: "better-auth.session_token",
        value: "expired-or-invalid-token-value",
        domain: "127.0.0.1",
        path: "/",
      },
    ]);
    const page = await context.newPage();
    try {
      for (const publicPath of ["/en", "/en/features", "/en/pricing"]) {
        const response = await page.goto(publicPath);
        expect(response?.status()).toBe(200);
        await expect(page).toHaveURL(new RegExp(`${publicPath}$`));
        await expect(page.getByRole("link", { name: "Start free" }).first()).toBeVisible();
      }
    } finally {
      await context.close();
    }
  });

  test("serves robots.txt, public-only sitemap.xml, OG PNGs, noindex headers, and direct 404 for invalid locales", async ({
    request,
  }) => {
    const robotsRes = await request.get("/robots.txt");
    expect(robotsRes.status()).toBe(200);
    const robotsText = await robotsRes.text();
    expect(robotsText).toContain("Disallow: /api/");

    const sitemapRes = await request.get("/sitemap.xml");
    expect(sitemapRes.status()).toBe(200);
    const sitemapText = await sitemapRes.text();
    expect(sitemapText).toContain("/uk/pricing");
    expect(sitemapText).toContain("/en/features");
    expect(sitemapText).not.toContain("/invite/");
    expect(sitemapText).not.toContain("/account");

    for (const ogPath of ["/og/rackloop-uk.png", "/og/rackloop-en.png"]) {
      const ogRes = await request.get(ogPath);
      expect(ogRes.status()).toBe(200);
    }

    const privateRes = await request.get("/uk/invite/test-token", { maxRedirects: 0 });
    expect(privateRes.headers()["x-robots-tag"]).toBe("noindex, nofollow");

    const invalidLocaleRes = await request.get("/fr/pricing", { maxRedirects: 0 });
    expect(invalidLocaleRes.status()).toBe(404);
  });

  test("renders localized 404 without horizontal overflow", async ({ page }) => {
    await page.goto("/en/unknown-route-check");
    await expect(page.locator("h1")).toContainText("Page not found");
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(overflow).toBe(false);
  });

  test("authenticated routing, post-upgrade Free quota persistence, and CommandPalette AC-04..AC-11", async ({
    page,
  }, testInfo) => {
    const isMobileProject = testInfo.project.name === "mobile-chromium";
    if (isMobileProject) {
      await page.setViewportSize({ width: 360, height: 800 });
    }

    const suffix = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
    const email = `lpb_${suffix}@example.test`;
    const username = `lpb_${suffix.slice(-9)}`;
    const warehouseName = `RackHub ${suffix.slice(-4)}`;

    await page.goto("/en/sign-up");
    await page.fill('input[name="email"]', email);
    await page.fill('input[name="username"]', username);
    await page.fill('input[name="displayName"]', "Test Evaluator");
    await page.fill('input[name="password"]', "Password123!");
    await page.click('button[type="submit"]');

    await page.waitForURL("**/en/onboarding", { timeout: 15_000 });
    await page.fill('input[name="name"]', warehouseName);
    await page.click('button[type="submit"]');
    await page.waitForURL("**/en/w/*", { timeout: 15_000 });

    const warehouseUrl = page.url().split("?")[0]?.replace(/\/$/, "") ?? page.url();
    const warehousePath = new URL(warehouseUrl).pathname;

    // AC-05: root and auth pages redirect to workspace; /features and /pricing stay open with Return to workspace and logo linking to warehouse overview.
    for (const redirectPath of ["/uk", "/en", "/en/sign-in", "/en/sign-up"]) {
      await page.goto(redirectPath);
      await page.waitForURL("**/w/*", { timeout: 15_000 });
    }

    for (const publicPath of ["/en/features", "/en/pricing"]) {
      await page.goto(publicPath);
      await expect(page).toHaveURL(new RegExp(`${publicPath}$`));
      await expect(page.getByRole("link", { name: "Return to workspace" }).first()).toBeVisible();
      await expect(page.locator(`header a[href="${warehousePath}"]`).first()).toBeVisible();
    }

    // AC-04: Confirming SimulatedUpgradeDialog as signed-in user leaves /account Free plan & quotas unchanged after reload.
    await page.getByRole("button", { name: "Preview Paid upgrade" }).click();
    const upgradeDialog = page.getByRole("dialog");
    await expect(upgradeDialog).toBeVisible();
    await upgradeDialog.getByRole("button", { name: "Confirm demo upgrade" }).click();
    await expect(upgradeDialog).toContainText("Demo upgrade preview complete");
    await upgradeDialog.getByRole("button", { name: "Close" }).first().click();

    await page.goto("/en/account");
    await page.reload();
    await expect(page.locator("main")).toContainText("Free tier");
    await expect(page.locator("main")).toContainText("Owned warehouses: 1 / 1");

    // AC-08..AC-11: CommandPalette in workspace.
    await page.goto(warehouseUrl);
    await expect(page.locator("h1")).toContainText(warehouseName);

    const openPalette = async () => {
      if (isMobileProject) {
        await page.getByRole("button", { name: "Open menu" }).click();
        await page.getByRole("button", { name: "Quick jump" }).click();
      } else {
        await page.keyboard.press("Control+KeyK");
      }
      const palette = page.getByRole("dialog", { name: "Workspace navigation" });
      await expect(palette).toBeVisible();
      return palette;
    };

    // Zero API/entity network requests on palette open + bilingual filter + empty state.
    const paletteRequests: string[] = [];
    const requestListener = (req: { url: () => string }) => {
      if (!req.url().includes("_rsc=")) {
        paletteRequests.push(req.url());
      }
    };
    page.on("request", requestListener);
    const palette = await openPalette();
    const searchInput = palette.getByPlaceholder("Type a page, action, or role...");
    await searchInput.fill("журнал");
    await expect(palette.getByRole("button", { name: "Stock ledger" })).toBeVisible();
    await searchInput.fill("zzz_no_match_zzz");
    await expect(palette).toContainText("No matching commands for this role");
    expect(paletteRequests).toEqual([]);
    page.off("request", requestListener);

    // Path-preserving language switch via CommandPalette.
    await searchInput.fill("Switch language");
    await palette.getByRole("button", { name: /Switch language/i }).click();
    await page.waitForURL("**/uk/w/*", { timeout: 15_000 });
    await page.goto(warehouseUrl);

    // AC-09 & AC-10: Role switch via CommandPalette filters restricted routes & server denies direct /staff URL.
    const rolePalette = await openPalette();
    await rolePalette.getByPlaceholder("Type a page, action, or role...").fill("Picker");
    await rolePalette.getByRole("button", { name: /Switch role to: Picker/i }).click();
    await expect(page.locator("#role-switcher-select")).toHaveValue("picker", { timeout: 10_000 });

    const pickerPalette = await openPalette();
    await expect(pickerPalette.getByRole("button", { name: "Staff & Invitations" })).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(pickerPalette).toBeHidden();

    await page.goto(`${warehouseUrl}/staff`);
    await expect(page.locator("main").getByRole("alert")).toContainText(
      "You do not have permission to perform this action.",
    );
    await expect(page.getByRole("button", { name: "Create invitation link" })).toHaveCount(0);

    // Switch back to System Administrator.
    await page.locator("#role-switcher-select").selectOption("system_administrator");
    await expect(page.locator("#role-switcher-select")).toHaveValue("system_administrator", {
      timeout: 10_000,
    });

    // AC-11: Ctrl+K ignored when focus is inside an input field.
    await page.goto(`${warehouseUrl}/catalog`);
    const catalogSearch = page.locator("input").first();
    await catalogSearch.click();
    await expect(catalogSearch).toBeFocused();
    await page.keyboard.press("Control+KeyK");
    await expect(page.getByRole("dialog", { name: "Workspace navigation" })).toHaveCount(0);

    // AC-05: Clicking WorkspaceShell logo from a sub-page navigates back to warehouse overview.
    const visibleShellLogo = isMobileProject
      ? page.locator(`header a[href="${warehousePath}"]`).first()
      : page.locator(`aside a[href="${warehousePath}"]`).first();
    await visibleShellLogo.click();
    await page.waitForURL(`**${warehousePath}`, { timeout: 15_000 });
  });
});
