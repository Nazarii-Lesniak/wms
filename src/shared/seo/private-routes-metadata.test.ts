import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { PRIVATE_ROBOTS } from "./metadata";

describe("Private, invite, and auth routes non-indexing & brand rollout (AC-07, AC-13)", () => {
  it("exports PRIVATE_ROBOTS metadata on sign-in, sign-up, account, onboarding, invite, and workspace layout", async () => {
    const files = [
      "src/app/[locale]/(auth)/sign-in/page.tsx",
      "src/app/[locale]/(auth)/sign-up/page.tsx",
      "src/app/[locale]/account/page.tsx",
      "src/app/[locale]/onboarding/page.tsx",
      "src/app/[locale]/invite/[token]/page.tsx",
      "src/app/[locale]/w/[warehouseId]/layout.tsx",
    ];
    for (const rel of files) {
      const content = fs.readFileSync(path.resolve(process.cwd(), rel), "utf8");
      expect(content, `${rel} must import PRIVATE_ROBOTS`).toContain("PRIVATE_ROBOTS");
      expect(content, `${rel} must export metadata`).toContain("export const metadata");
    }
    expect(PRIVATE_ROBOTS).toEqual({ index: false, follow: false });
  });

  it("replaces hardcoded WMS in AuthCard and adds RackLoopLogo to AccountSettingsClient", () => {
    const authCard = fs.readFileSync(
      path.resolve(process.cwd(), "src/shared/ui/auth-card.tsx"),
      "utf8",
    );
    expect(authCard).not.toContain(">WMS<");
    expect(authCard).toContain("RackLoopLogo");

    const accountClient = fs.readFileSync(
      path.resolve(process.cwd(), "src/modules/auth/presentation/account-settings-client.tsx"),
      "utf8",
    );
    expect(accountClient).toContain("RackLoopLogo");
    expect(accountClient).toContain("text-[var(--color-accent-text)]");
  });
});
