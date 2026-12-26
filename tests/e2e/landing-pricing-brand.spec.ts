import { expect, test } from "@playwright/test";

test.describe("RackLoop landing, overview, pricing demo, SEO, and recovery", () => {
  test("renders bilingual landing, overview, and 10-row pricing with repeatable simulated upgrade", async ({
    page,
  }) => {
    await page.goto("/uk");
    await expect(page.locator("h1")).toHaveText("RackLoop");
    await expect(page.getByRole("link", { name: "Тарифи" }).first()).toBeVisible();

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

  test("respects reduced-motion on desktop landing hero", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/en");
    const animatedBox = page.locator("[data-logo-animated]");
    await expect(animatedBox).toHaveAttribute("data-logo-animated", "false");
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
});
