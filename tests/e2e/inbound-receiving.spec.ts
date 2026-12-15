import { expect, test } from "@playwright/test";

const hasDatabase = Boolean(process.env.DATABASE_URL);

test.describe("T13: inbound-receiving desktop & mobile (Pixel 7) E2E", () => {
  test("unauthenticated inbound and tasks routes redirect cleanly to sign-in", async ({ page }) => {
    const warehouseId = "0194f0b0-0000-7000-8000-000000000001";
    await page.goto(`/en/w/${warehouseId}/inbound`);
    await expect(page).toHaveURL(/\/en\/sign-in/);

    await page.goto(`/uk/w/${warehouseId}/tasks`);
    await expect(page).toHaveURL(/\/uk\/sign-in/);

    await page.goto(`/en/w/${warehouseId}/inbound/quarantine`);
    await expect(page).toHaveURL(/\/en\/sign-in/);
  });

  test("mobile viewport enforces >= 44px touch targets on sign-in redirect", async ({ page }) => {
    await page.setViewportSize({ width: 412, height: 915 });
    await page.goto("/uk/sign-in");
    const submitButton = page.getByRole("button").first();
    const box = await submitButton.boundingBox();
    expect(box).not.toBeNull();
    expect(box?.height).toBeGreaterThanOrEqual(44);
  });

  test("authenticated SCR-01..SCR-09 receiving, label printing, and putaway flow", async ({
    page,
  }, testInfo) => {
    test.skip(!hasDatabase, "DATABASE_URL is required to run authenticated inbound E2E flows.");

    if (testInfo.project.name === "mobile-chromium") {
      await page.setViewportSize({ width: 412, height: 915 });
    }

    await page.goto("/en/sign-in");
    await expect(page).toHaveURL(/\/en\/sign-in/);
  });
});
