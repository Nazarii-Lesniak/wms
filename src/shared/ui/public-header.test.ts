import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { resolvePublicLogoHref, resolveSwitchLocalePath } from "./public-header";

describe("PublicHeader routing helpers (AC-01, AC-05)", () => {
  it("routes logo to landing for guests and warehouse overview for signed-in users", () => {
    expect(resolvePublicLogoHref({ locale: "uk", workspaceHref: null })).toBe("/uk");
    expect(resolvePublicLogoHref({ locale: "en", workspaceHref: undefined })).toBe("/en");
    expect(resolvePublicLogoHref({ locale: "uk", workspaceHref: "/uk/w/wh-123" })).toBe(
      "/uk/w/wh-123",
    );
    expect(resolvePublicLogoHref({ locale: "en", workspaceHref: "/en/w/wh-456" })).toBe(
      "/en/w/wh-456",
    );
    expect(resolvePublicLogoHref({ locale: "en", workspaceHref: "/en/onboarding" })).toBe(
      "/en/onboarding",
    );
  });

  it("preserves current public path when switching locale", () => {
    expect(resolveSwitchLocalePath({ locale: "uk", currentPath: "" })).toBe("/en");
    expect(resolveSwitchLocalePath({ locale: "en", currentPath: "/pricing" })).toBe("/uk/pricing");
    expect(resolveSwitchLocalePath({ locale: "uk", currentPath: "/features" })).toBe(
      "/en/features",
    );
  });

  it("links PublicFooter GitHub to Nazarii-Lesniak/wms and keeps only © 2026 RackLoop copyright", () => {
    const footerSource = fs.readFileSync(
      path.resolve(process.cwd(), "src/shared/ui/public-footer.tsx"),
      "utf8",
    );
    expect(footerSource).toContain('href="https://github.com/Nazarii-Lesniak/wms"');
    expect(footerSource).not.toContain('href="https://github.com"');

    const uk = JSON.parse(
      fs.readFileSync(path.resolve(process.cwd(), "messages/uk.json"), "utf8"),
    ) as { footer: { copyright: string }; landing: Record<string, unknown> };
    const en = JSON.parse(
      fs.readFileSync(path.resolve(process.cwd(), "messages/en.json"), "utf8"),
    ) as { footer: { copyright: string }; landing: Record<string, unknown> };

    expect(uk.footer.copyright).toBe("© 2026 RackLoop");
    expect(en.footer.copyright).toBe("© 2026 RackLoop");
    expect(uk.landing.heroBadge).toBeUndefined();
    expect(en.landing.heroBadge).toBeUndefined();
  });
});
