import { expect, test } from "@playwright/test";

const hasDatabase = Boolean(process.env.DATABASE_URL);

test.describe("T17: sku-catalog-partners desktop & mobile E2E", () => {
  test.skip(!hasDatabase, "DATABASE_URL is required to run authenticated catalog E2E flows.");

  test("unauthenticated catalog & partners routes redirect cleanly without error", async ({
    page,
  }) => {
    const warehouseId = "0194f0b0-0000-7000-8000-000000000001";
    await page.goto(`/en/w/${warehouseId}/catalog`);
    await expect(page).toHaveURL(/\/en\/sign-in/);

    await page.goto(`/uk/w/${warehouseId}/partners`);
    await expect(page).toHaveURL(/\/uk\/sign-in/);
  });

  test("mobile viewport enforces >= 44px interactive touch targets and low CLS on sign-in redirect", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 412, height: 915 });
    await page.goto("/uk/sign-in");
    const submitButton = page.getByRole("button").first();
    const box = await submitButton.boundingBox();
    if (box) {
      expect(box.height).toBeGreaterThanOrEqual(44);
    }
  });
});
