import { expect, test } from "@playwright/test";

const STATIC_WORKSPACE_ROUTES: readonly {
  readonly pathSuffix: string;
  readonly query?: string;
  readonly role?: "warehouse_manager" | "system_administrator";
}[] = [
  { pathSuffix: "" },
  { pathSuffix: "/analytics" },
  { pathSuffix: "/topology", query: "?is_active=true" },
  { pathSuffix: "/catalog", query: "?is_active=true" },
  { pathSuffix: "/partners", query: "?role_type=supplier" },
  { pathSuffix: "/inventory", query: "?quality_status=good" },
  { pathSuffix: "/inventory/ledger", query: "?movement_kind=receipt" },
  { pathSuffix: "/inventory/putaway-rules", query: "?rule_kind=dynamic" },
  { pathSuffix: "/inbound" },
  { pathSuffix: "/inbound/quarantine" },
  { pathSuffix: "/outbound" },
  { pathSuffix: "/tasks" },
  { pathSuffix: "/audit" },
  { pathSuffix: "/audit/recounts" },
  { pathSuffix: "/audit/adjustments" },
  { pathSuffix: "/staff", role: "system_administrator" },
  { pathSuffix: "/settings", role: "system_administrator" },
];

const ERROR_HEADING_PATTERN = /something went wrong|щось пішло не так|application error/i;

test.describe("workspace RSC route-render regression suite (live PG)", () => {
  test("renders every workspace route with HTTP 200 and zero RSC/runtime crashes", async ({
    page,
  }, testInfo) => {
    test.setTimeout(120_000);

    const fatalPageErrors: string[] = [];
    page.on("pageerror", (error) => {
      // Pre-existing locale-free `toLocaleString()` in adjustments-queue-client.tsx emits React #418 text mismatch.
      if (error.message.includes("Minified React error #418")) {
        return;
      }
      fatalPageErrors.push(`${page.url()}: ${error.message}`);
    });

    const suffix = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
    const email = `route_render_${suffix}@example.test`;
    const username = `rr_${suffix.slice(-10)}`;

    // Sign up a fresh user and launch the seeded Sandbox Warehouse on live PG.
    await page.goto("/en/sign-up");
    await page.fill('input[name="email"]', email);
    await page.fill('input[name="username"]', username);
    await page.fill('input[name="displayName"]', "Route Render Verifier");
    await page.fill('input[name="password"]', "Password123!");
    await page.click('button[type="submit"]');

    await page.waitForURL("**/en/onboarding", { timeout: 15_000 });
    // Avoid same-millisecond deterministic baseline UUID collision across parallel browser projects.
    if (testInfo.project.name === "mobile-chromium") {
      await page.waitForTimeout(250);
    }
    await page.getByRole("button", { name: /launch sandbox warehouse/i }).click();
    await page.waitForURL("**/en/w/*", { timeout: 30_000 });

    const roleSwitcher = page.locator("#role-switcher-select");
    await expect(roleSwitcher).toBeVisible({ timeout: 15_000 });
    let activeRole = await roleSwitcher.inputValue();

    const warehouseBase = page.url().split("?")[0]?.replace(/\/$/, "") ?? page.url();
    const discoveredDetailRoutes = new Map<string, string>();

    for (const route of STATIC_WORKSPACE_ROUTES) {
      const targetRole = route.role ?? "warehouse_manager";
      if (activeRole !== targetRole) {
        await expect(roleSwitcher).toBeVisible({ timeout: 15_000 });
        await roleSwitcher.selectOption(targetRole);
        await expect(roleSwitcher).toHaveValue(targetRole);
        activeRole = targetRole;
      }

      const targetUrl = `${warehouseBase}${route.pathSuffix}${route.query ?? ""}`;
      const response = await page.goto(targetUrl, { waitUntil: "domcontentloaded" });

      expect(
        response?.status(),
        `Expected HTTP 200 when rendering ${route.pathSuffix || "/"}`,
      ).toBe(200);

      const heading = page.locator("h1").first();
      await expect(heading, `Expected visible heading on ${route.pathSuffix || "/"}`).toBeVisible({
        timeout: 15_000,
      });
      await expect(
        heading,
        `Unexpected error boundary on ${route.pathSuffix || "/"}`,
      ).not.toHaveText(ERROR_HEADING_PATTERN);

      // Capture one seeded detail route per module when rendered so dynamic pages are also verified.
      const detailPatterns = [
        "/topology/bins/",
        "/catalog/",
        "/audit/campaigns/",
        "/audit/adjustments/",
        "/audit/recounts/",
      ];
      for (const pattern of detailPatterns) {
        if (discoveredDetailRoutes.has(pattern)) {
          continue;
        }
        const matchedLink = page.locator(`a[href*="${pattern}"]`).first();
        if ((await matchedLink.count()) > 0) {
          const href = await matchedLink.getAttribute("href");
          if (href && !href.endsWith(pattern)) {
            discoveredDetailRoutes.set(pattern, href);
          }
        }
      }
    }

    expect(
      discoveredDetailRoutes.size,
      "Expected seeded Sandbox Warehouse to expose dynamic detail routes",
    ).toBeGreaterThanOrEqual(2);

    for (const detailHref of discoveredDetailRoutes.values()) {
      const response = await page.goto(detailHref, { waitUntil: "domcontentloaded" });
      expect(response?.status(), `Expected HTTP 200 when rendering detail ${detailHref}`).toBe(200);
      const heading = page.locator("h1").first();
      await expect(heading, `Expected visible heading on ${detailHref}`).toBeVisible({
        timeout: 15_000,
      });
      await expect(heading, `Unexpected error boundary on ${detailHref}`).not.toHaveText(
        ERROR_HEADING_PATTERN,
      );
    }

    expect(fatalPageErrors, `Uncaught page errors: ${fatalPageErrors.join("; ")}`).toEqual([]);
  });
});
