import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("SCR-07 WorkspaceShellClient brand, WCAG active-nav, and CommandPalette wiring (AC-07, AC-08, AC-11)", () => {
  it("exports all 5 new UI primitives from src/shared/ui/index.ts", () => {
    const uiIndex = fs.readFileSync(path.resolve(process.cwd(), "src/shared/ui/index.ts"), "utf8");
    for (const symbol of [
      "RackLoopLogo",
      "PublicHeader",
      "PublicFooter",
      "SimulatedUpgradeDialog",
      "CommandPalette",
    ]) {
      expect(uiIndex).toContain(symbol);
    }
  });

  it("uses WCAG active-nav tokens, RackLoopLogo, and CommandPalette in WorkspaceShellClient", () => {
    const shellClient = fs.readFileSync(
      path.resolve(process.cwd(), "src/modules/warehouses/presentation/workspace-shell-client.tsx"),
      "utf8",
    );
    expect(shellClient).toContain("--color-nav-active-surface");
    expect(shellClient).toContain("--color-nav-active-ink");
    expect(shellClient).not.toContain(
      "bg-[var(--color-info-surface)] font-semibold text-[var(--color-accent)]",
    );
    expect(shellClient).not.toContain("font-medium text-[var(--color-accent)]");
    expect(shellClient).not.toContain("font-semibold text-[var(--color-accent)]");
    expect(shellClient).toContain("collapsedSidebarFooter");
    expect(shellClient).toContain("embeddedAccountHref");
    expect(shellClient).not.toContain("settings-access");
    expect(shellClient).toContain("CommandPalette");
    expect(shellClient).toContain("getVisibleCommandPaletteItems");
    expect(shellClient).toContain("RackLoopLogo");
    expect(shellClient).toContain("handleLogoLinkClick");
    expect(shellClient).toContain("collapsedSidebarBrand");
  });
});
