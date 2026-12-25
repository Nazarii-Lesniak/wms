import { describe, expect, it } from "vitest";
import { resolvePublicLogoHref, resolveSwitchLocalePath } from "./public-header";

describe("PublicHeader routing helpers (AC-01, AC-05)", () => {
  it("routes logo to landing for guests and /features for signed-in users", () => {
    expect(resolvePublicLogoHref({ locale: "uk", hasWorkspace: false })).toBe("/uk");
    expect(resolvePublicLogoHref({ locale: "en", hasWorkspace: false })).toBe("/en");
    expect(resolvePublicLogoHref({ locale: "uk", hasWorkspace: true })).toBe("/uk/features");
    expect(resolvePublicLogoHref({ locale: "en", hasWorkspace: true })).toBe("/en/features");
  });

  it("preserves current public path when switching locale", () => {
    expect(resolveSwitchLocalePath({ locale: "uk", currentPath: "" })).toBe("/en");
    expect(resolveSwitchLocalePath({ locale: "en", currentPath: "/pricing" })).toBe("/uk/pricing");
    expect(resolveSwitchLocalePath({ locale: "uk", currentPath: "/features" })).toBe(
      "/en/features",
    );
  });
});
