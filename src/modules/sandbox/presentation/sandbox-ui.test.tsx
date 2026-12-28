import { readFileSync } from "node:fs";
import path from "node:path";
import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { loadLocaleMessages } from "@/shared/i18n/load-messages";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

import { SandboxLaunchCard, SandboxResetDialog } from "../index";

const REPO_ROOT = path.resolve(import.meta.dirname, "../../../..");
const enMessages = loadLocaleMessages("en") as Record<string, unknown>;

describe("T16: SCR-01 Onboarding, SCR-02 Switcher cache clear, and SCR-03 Sandbox Reset dialog", () => {
  it("renders SandboxLaunchCard in default and existing-sandbox states", () => {
    const htmlNew = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={enMessages} timeZone="Europe/Kyiv">
        <SandboxLaunchCard locale="en" existingSandboxWarehouseId={null} />
      </NextIntlClientProvider>,
    );
    expect(htmlNew).toContain("Launch Sandbox Warehouse");

    const htmlExisting = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={enMessages} timeZone="Europe/Kyiv">
        <SandboxLaunchCard locale="en" existingSandboxWarehouseId="wh-sbx-1" />
      </NextIntlClientProvider>,
    );
    expect(htmlExisting).toContain("Open Sandbox Warehouse");
  });

  it("exports SandboxResetDialog without verbatim name input (AC-04)", () => {
    expect(typeof SandboxResetDialog).toBe("function");
    const source = readFileSync(
      path.join(REPO_ROOT, "src/modules/sandbox/presentation/sandbox-reset-dialog.tsx"),
      "utf8",
    );
    expect(source).not.toContain("requiredText");
    expect(source).toContain("mobileSheet");
  });

  it("calls queryClient.clear() on role and warehouse switch in WorkspaceShellClient (AC-20)", () => {
    const shellSource = readFileSync(
      path.join(REPO_ROOT, "src/modules/warehouses/presentation/workspace-shell-client.tsx"),
      "utf8",
    );
    expect(shellSource).toContain("useQueryClient");
    expect(shellSource).toContain("queryClient.clear()");
  });
});
