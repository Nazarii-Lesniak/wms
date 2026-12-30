import { expect, test } from "@playwright/test";

const hasDatabase = Boolean(process.env.DATABASE_URL);

test.describe("Production Turbopack cross-module flow: Receive -> Putaway -> Allocate -> Claim Pick -> Pick", () => {
  test("verifies live instrumentation providers across SSR and Server Actions in pnpm build + pnpm start", async ({
    page,
  }, testInfo) => {
    test.skip(!hasDatabase, "DATABASE_URL is required to run the full production flow E2E test.");
    test.skip(
      testInfo.project.name === "mobile-chromium",
      "Desktop run verifies the full server-side Turbopack provider chain.",
    );

    const suffix = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
    const email = `prod_flow_${suffix}@example.test`;
    const warehouseName = `Prod Flow ${suffix.slice(-4)}`;

    const switchRole = async (targetRole: string) => {
      const roleSelect = page.locator("#role-switcher-select");
      await roleSelect.selectOption(targetRole);
      await expect(roleSelect).toHaveValue(targetRole);
    };

    // 1. Sign up and onboard warehouse
    await page.goto("/en/sign-up");
    await page.fill('input[name="email"]', email);
    await page.fill('input[name="password"]', "Password123!");
    await page.fill('input[name="confirmPassword"]', "Password123!");
    await page.click('button[type="submit"]');

    await page.waitForURL("**/en/onboarding", { timeout: 15_000 });
    await page.fill('input[name="name"]', warehouseName);
    await page.click('button[type="submit"]');
    await page.waitForURL("**/en/w/*", { timeout: 15_000 });

    const warehouseBaseEn = page.url().split("?")[0]?.replace(/\/$/, "") ?? page.url();

    // 2. Seed receiving, storage, packing, and expedition zones + bins
    await page.goto(`${warehouseBaseEn}/topology`);
    for (const [code, name, zoneType] of [
      ["RCV", "Dock Receiving", "receiving"],
      ["STG", "Main Storage", "storage"],
      ["PCK", "Packing Zone", "packing"],
      ["EXP", "Expedition Zone", "expedition"],
    ] as const) {
      await page.getByRole("button", { name: "Create Zone" }).first().click();
      const zoneDialog = page.getByRole("dialog", { name: "Create Zone" });
      await zoneDialog.getByLabel(/Zone code/i).fill(code);
      await zoneDialog.getByLabel(/Display name/i).fill(name);
      await zoneDialog.getByLabel(/Zone type/i).selectOption(zoneType);
      await zoneDialog.getByRole("button", { name: "Save" }).click();
      await expect(page.getByText("Zone created.")).toBeVisible({ timeout: 10_000 });

      await page.getByRole("button", { name: "Create Bin" }).first().click();
      const binDialog = page.getByRole("dialog", { name: /Create.*Bin/i });
      await binDialog.getByLabel(/Zone/i).selectOption({ label: `${code} — ${name}` });
      await binDialog.getByLabel(/Aisle/i).fill("01");
      await binDialog.getByLabel(/Rack/i).fill("01");
      await binDialog.getByLabel(/Slot/i).fill("A");
      await binDialog.getByRole("button", { name: "Save" }).click();
      await expect(page.getByText("Bin created.")).toBeVisible({ timeout: 10_000 });
    }

    // 3. Create partner (supplier + customer) and SKU
    await page.goto(`${warehouseBaseEn}/partners`);
    await page
      .getByRole("button", { name: /Create Partner/i })
      .first()
      .click();
    const partnerDialog = page.getByRole("dialog");
    await partnerDialog.getByLabel(/Code/i).fill(`PRT-${suffix.slice(-4)}`);
    await partnerDialog.getByLabel(/Name/i).fill("Prod Flow Partner");
    await partnerDialog.getByLabel(/Role/i).selectOption("both");
    await partnerDialog.getByRole("button", { name: "Save" }).click();

    const skuCode = `SKU-${suffix.slice(-4)}`;
    await page.goto(`${warehouseBaseEn}/catalog`);
    await page.getByRole("button", { name: "Create SKU" }).first().click();
    const skuDialog = page.getByRole("dialog", { name: "Create SKU" });
    await skuDialog.getByLabel(/SKU Code/i).fill(skuCode);
    await skuDialog.getByLabel(/^Name/i).fill("Prod Flow SKU");
    await skuDialog.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("SKU created.")).toBeVisible({ timeout: 10_000 });

    // 4. Operator creates and releases ASN
    const asnNumber = `ASN-${suffix.slice(-5)}`;
    await page.goto(`${warehouseBaseEn}/inbound`);
    await switchRole("wms_operator");
    await page.getByRole("button", { name: "Create ASN" }).first().click();
    const asnDialog = page.getByRole("dialog");
    await asnDialog.getByLabel(/ASN Number/i).fill(asnNumber);
    await asnDialog.getByLabel(/Expected Quantity/i).fill("5");
    await asnDialog.getByRole("button", { name: /Save/i }).click();
    await expect(page.getByText(asnNumber)).toBeVisible({ timeout: 10_000 });

    await page.getByRole("button", { name: "Release" }).first().click();
    await expect(page.getByText("Expected")).toBeVisible({ timeout: 10_000 });

    // 5. Receiver confirms good receipt -> must auto-spawn putaway task
    await switchRole("receiver");
    await page
      .getByRole("button", { name: /Start Receiving/i })
      .first()
      .click();
    await page.waitForURL("**/inbound/*/receive", { timeout: 15_000 });

    await page.getByLabel(/Quantity/i).fill("5");
    await page.getByRole("button", { name: /Confirm Receipt Batch/i }).click();
    await expect(page.getByTestId("spawned-putaway-task-banner")).toBeVisible({ timeout: 10_000 });

    // 6. Picker claims and completes the auto-spawned putaway task
    await page.goto(`${warehouseBaseEn}/tasks`);
    await switchRole("picker");
    await expect(page.getByText(skuCode)).toBeVisible({ timeout: 10_000 });
    await page.getByRole("button", { name: /Claim/i }).first().click();
    await page.waitForURL("**/tasks/*", { timeout: 15_000 });

    await page
      .getByRole("button", { name: /Simulate Scan/i })
      .first()
      .click();
    await page.getByRole("button", { name: /Confirm Pickup/i }).click();
    await expect(page.getByRole("button", { name: /Confirm Placement/i })).toBeVisible({
      timeout: 10_000,
    });
    await page
      .getByRole("button", { name: /Simulate Scan/i })
      .first()
      .click();
    await page.getByRole("button", { name: /Confirm Placement/i }).click();
    await page.waitForURL("**/tasks", { timeout: 15_000 });

    // 7. Operator creates and allocates Outbound Order
    const orderNumber = `ORD-${suffix.slice(-5)}`;
    await page.goto(`${warehouseBaseEn}/outbound`);
    await switchRole("wms_operator");
    await page
      .getByRole("button", { name: /Create Order/i })
      .first()
      .click();
    const orderDialog = page.getByRole("dialog");
    await orderDialog.getByLabel(/Order Number/i).fill(orderNumber);
    await orderDialog.getByLabel(/Quantity/i).fill("3");
    await orderDialog.getByRole("button", { name: /Save/i }).click();
    await expect(page.getByText(orderNumber)).toBeVisible({ timeout: 10_000 });

    await page
      .getByRole("button", { name: /Allocate/i })
      .first()
      .click();
    await expect(page.getByText("Allocated")).toBeVisible({ timeout: 10_000 });

    // 8. Picker claims pick task -> order must transition to In Picking and allow pick confirmation
    await page.goto(`${warehouseBaseEn}/tasks`);
    await switchRole("picker");
    await page.getByRole("button", { name: /Claim/i }).first().click();
    await page.waitForURL("**/outbound/*/pick", { timeout: 15_000 });

    await expect(page.getByText("In Picking")).toBeVisible({ timeout: 10_000 });
    await page.getByTestId("confirm-pick-button").click();
    await expect(page.getByText(/Units transferred to your cart/i)).toBeVisible({
      timeout: 10_000,
    });
  });
});
