import { expect, test } from "@playwright/test";

test("health endpoint responds with HTTP 200 and ok payload", async ({ request }) => {
  const response = await request.get("/api/health");
  expect(response.status()).toBe(200);

  const payload = await response.json();
  expect(payload.status).toBe("ok");
  expect(payload.service).toBe("wms");
  expect(typeof payload.timestamp).toBe("string");
});

test("default Ukrainian and English localized routes render RackLoop landing", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("h1")).toContainText("RackLoop");

  await page.goto("/en");
  await expect(page.locator("h1")).toContainText("RackLoop");
});
