import { expect, type Page, test } from "@playwright/test";

type OperationalRole =
  | "warehouse_manager"
  | "system_administrator"
  | "inventory_auditor"
  | "receiver"
  | "picker"
  | "packer"
  | "loader";

interface StaticWorkspaceRouteCheck {
  readonly pathSuffix: string;
  readonly query?: string;
  readonly role?: OperationalRole;
  readonly expectedSelectValue?: string;
  readonly expectedButtonName?: RegExp;
  readonly assertNoRawInventoryI18n?: boolean;
  readonly discoverPatterns?: readonly string[];
}

const STATIC_WORKSPACE_ROUTES: readonly StaticWorkspaceRouteCheck[] = [
  { pathSuffix: "" },
  { pathSuffix: "/analytics" },
  {
    pathSuffix: "/topology",
    query: "?zone_type=storage&is_active=true",
    expectedSelectValue: "storage",
    discoverPatterns: ["/topology/bins/"],
  },
  {
    pathSuffix: "/catalog",
    query: "?is_active=true",
    expectedSelectValue: "true",
    discoverPatterns: ["/catalog/"],
  },
  {
    pathSuffix: "/partners",
    query: "?role_type=supplier",
    expectedSelectValue: "supplier",
  },
  {
    pathSuffix: "/inventory",
    query: "?quality_status=good",
    expectedSelectValue: "good",
  },
  {
    pathSuffix: "/inventory/ledger",
    query: "?movement_kind=receipt",
    expectedSelectValue: "receipt",
    assertNoRawInventoryI18n: true,
  },
  {
    pathSuffix: "/inventory/putaway-rules",
    query: "?rule_kind=dynamic",
    role: "system_administrator",
    expectedSelectValue: "dynamic",
    expectedButtonName: /new putaway rule/i,
  },
  {
    pathSuffix: "/inbound",
    discoverPatterns: ["/discrepancy"],
  },
  {
    pathSuffix: "/inbound",
    role: "receiver",
    discoverPatterns: ["/receive"],
  },
  { pathSuffix: "/inbound/quarantine" },
  {
    pathSuffix: "/outbound",
    role: "picker",
    discoverPatterns: ["/pick"],
  },
  {
    pathSuffix: "/outbound",
    role: "packer",
    discoverPatterns: ["/pack"],
  },
  {
    pathSuffix: "/outbound",
    role: "loader",
    discoverPatterns: ["/ship"],
  },
  { pathSuffix: "/tasks" },
  {
    pathSuffix: "/audit",
    discoverPatterns: ["/audit/campaigns/"],
  },
  {
    pathSuffix: "/audit/recounts",
    role: "inventory_auditor",
    discoverPatterns: ["/audit/recounts/"],
  },
  {
    pathSuffix: "/audit/adjustments",
    discoverPatterns: ["/audit/adjustments/"],
  },
  { pathSuffix: "/staff", role: "system_administrator" },
  { pathSuffix: "/settings", role: "system_administrator" },
];

const EXPECTED_DYNAMIC_PATTERNS: readonly string[] = [
  "/topology/bins/",
  "/catalog/",
  "/discrepancy",
  "/receive",
  "/pick",
  "/pack",
  "/ship",
  "/audit/campaigns/",
  "/audit/recounts/",
  "/audit/adjustments/",
];

const ERROR_HEADING_PATTERN = /something went wrong|щось пішло не так|application error/i;

async function switchWorkspaceRole(
  page: Page,
  currentRole: string,
  targetRole: OperationalRole,
): Promise<string> {
  if (currentRole === targetRole) {
    return currentRole;
  }
  const roleSwitcher = page.locator("#role-switcher-select");
  await expect(roleSwitcher).toBeVisible({ timeout: 15_000 });
  await roleSwitcher.selectOption(targetRole);
  await expect(roleSwitcher).toHaveValue(targetRole, { timeout: 15_000 });
  // Wait for the role-switch refresh to settle before navigating to role-gated routes.
  await page.waitForLoadState("networkidle").catch(() => undefined);
  return targetRole;
}

async function assertZeroHorizontalOverflow(page: Page, routeLabel: string): Promise<void> {
  const overflowPixels = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(
    overflowPixels,
    `Expected <= 1px horizontal overflow on mobile for ${routeLabel}, got ${overflowPixels}px`,
  ).toBeLessThanOrEqual(1);
}

test.describe("workspace RSC route-render regression suite (live PG)", () => {
  test("renders every workspace route with HTTP 200, bound filters, and zero runtime crashes", async ({
    page,
  }, testInfo) => {
    test.setTimeout(180_000);

    const fatalPageErrors: string[] = [];
    page.on("pageerror", (error) => {
      fatalPageErrors.push(`${page.url()}: ${error.message}`);
    });

    const suffix = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
    const email = `route_render_${suffix}@example.test`;
    const username = `rr_${suffix.slice(-10)}`;

    await page.goto("/en/sign-up", { waitUntil: "load" });
    await page.fill('input[name="email"]', email);
    await page.fill('input[name="username"]', username);
    await page.fill('input[name="displayName"]', "Route Render Verifier");
    await page.fill('input[name="password"]', "Password123!");
    await page.click('button[type="submit"]');

    await page.waitForURL("**/en/onboarding", { timeout: 15_000 });
    await page.getByRole("button", { name: /launch sandbox warehouse/i }).click();
    await page.waitForURL("**/en/w/*", { timeout: 30_000 });
    await page.waitForLoadState("load");

    const roleSwitcher = page.locator("#role-switcher-select");
    await expect(roleSwitcher).toBeVisible({ timeout: 15_000 });
    let activeRole = await roleSwitcher.inputValue();

    const warehouseBase = page.url().split("?")[0]?.replace(/\/$/, "") ?? page.url();
    const isMobileProject = testInfo.project.name === "mobile-chromium";
    const discoveredDetailRoutes = new Map<
      string,
      { readonly href: string; readonly role: OperationalRole }
    >();

    for (const route of STATIC_WORKSPACE_ROUTES) {
      const targetRole: OperationalRole = route.role ?? "warehouse_manager";
      activeRole = await switchWorkspaceRole(page, activeRole, targetRole);

      const targetUrl = `${warehouseBase}${route.pathSuffix}${route.query ?? ""}`;
      const response = await page.goto(targetUrl, { waitUntil: "load" });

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

      if (route.expectedSelectValue) {
        const filterSelect = page
          .locator("select")
          .filter({ has: page.locator(`option[value="${route.expectedSelectValue}"]`) })
          .first();
        await expect(
          filterSelect,
          `Expected parsed URL filter "${route.expectedSelectValue}" on ${route.pathSuffix}`,
        ).toHaveValue(route.expectedSelectValue);
      }

      if (route.expectedButtonName) {
        await expect(
          page.getByRole("button", { name: route.expectedButtonName }),
          `Expected role-gated management control on ${route.pathSuffix}`,
        ).toBeVisible({ timeout: 15_000 });
      }

      if (route.assertNoRawInventoryI18n) {
        const bodyText = (await page.locator("body").textContent()) ?? "";
        expect(bodyText).not.toContain("inventory.movementKinds.");
        expect(bodyText).not.toContain("inventory.reasonCodes.");
      }

      if (isMobileProject) {
        await assertZeroHorizontalOverflow(page, route.pathSuffix || "/");
      }

      for (const pattern of route.discoverPatterns ?? []) {
        if (discoveredDetailRoutes.has(pattern)) {
          continue;
        }
        const matchedLink = page.locator(`a[href*="${pattern}"]`).first();
        if ((await matchedLink.count()) > 0) {
          const href = await matchedLink.getAttribute("href");
          const isValidDetailHref =
            href !== null &&
            (pattern.endsWith("/") ? !href.endsWith(pattern) : href.endsWith(pattern));
          if (isValidDetailHref) {
            discoveredDetailRoutes.set(pattern, { href, role: targetRole });
          }
        }
      }
    }

    for (const pattern of EXPECTED_DYNAMIC_PATTERNS) {
      expect(
        discoveredDetailRoutes.has(pattern),
        `Expected seeded Sandbox Warehouse to expose dynamic route matching "${pattern}"`,
      ).toBe(true);
    }

    for (const { href, role } of discoveredDetailRoutes.values()) {
      activeRole = await switchWorkspaceRole(page, activeRole, role);
      const response = await page.goto(href, { waitUntil: "load" });
      expect(response?.status(), `Expected HTTP 200 when rendering detail ${href}`).toBe(200);
      const heading = page.locator("h1").first();
      await expect(heading, `Expected visible heading on ${href}`).toBeVisible({
        timeout: 15_000,
      });
      await expect(heading, `Unexpected error boundary on ${href}`).not.toHaveText(
        ERROR_HEADING_PATTERN,
      );
      if (isMobileProject) {
        await assertZeroHorizontalOverflow(page, href);
      }
    }

    // Verify default Ukrainian (uk) locale renders localized ledger labels and parsed filters cleanly.
    const ukLedgerUrl = `${warehouseBase.replace("/en/w/", "/uk/w/")}/inventory/ledger?movement_kind=receipt`;
    const ukResponse = await page.goto(ukLedgerUrl, { waitUntil: "load" });
    expect(ukResponse?.status(), "Expected HTTP 200 on default uk locale ledger route").toBe(200);
    const ukHeading = page.locator("h1").first();
    await expect(ukHeading).toBeVisible({ timeout: 15_000 });
    await expect(ukHeading).not.toHaveText(ERROR_HEADING_PATTERN);
    const ukFilterSelect = page
      .locator("select")
      .filter({ has: page.locator('option[value="receipt"]') })
      .first();
    await expect(ukFilterSelect).toHaveValue("receipt");
    const ukBodyText = (await page.locator("body").textContent()) ?? "";
    expect(ukBodyText).not.toContain("inventory.movementKinds.");
    expect(ukBodyText).not.toContain("inventory.reasonCodes.");

    expect(fatalPageErrors, `Uncaught page errors: ${fatalPageErrors.join("; ")}`).toEqual([]);
  });
});
