import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

function relativeLuminance(hex: string): number {
  const clean = hex.replace("#", "");
  const r = Number.parseInt(clean.slice(0, 2), 16) / 255;
  const g = Number.parseInt(clean.slice(2, 4), 16) / 255;
  const b = Number.parseInt(clean.slice(4, 6), 16) / 255;
  const toLinear = (channel: number) =>
    channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

function contrastRatio(foregroundHex: string, backgroundHex: string): number {
  const l1 = relativeLuminance(foregroundHex);
  const l2 = relativeLuminance(backgroundHex);
  const brighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (brighter + 0.05) / (darker + 0.05);
}

function extractCssTokens(block: string): Record<string, string> {
  const tokens: Record<string, string> = {};
  for (const match of block.matchAll(/(--[a-z0-9-]+)\s*:\s*(#[0-9a-fA-F]{6})\s*;/g)) {
    const key = match[1];
    const val = match[2];
    if (key && val) {
      tokens[key] = val.toLowerCase();
    }
  }
  return tokens;
}

describe("Industrial Slate + Cobalt WCAG 2.1 AA contrast tokens (AC-07)", () => {
  const css = fs.readFileSync(path.resolve(process.cwd(), "src/app/globals.css"), "utf8");
  const darkIndex = css.indexOf(".dark {");
  const lightBlock = darkIndex >= 0 ? css.slice(0, darkIndex) : css;
  const darkBlock = darkIndex >= 0 ? css.slice(darkIndex) : "";
  const light = extractCssTokens(lightBlock);
  const dark = extractCssTokens(darkBlock);

  it("declares --font-display and dedicated accessible accent/active-nav tokens", () => {
    expect(css).toContain("--font-display:");
    expect(light["--color-accent-text"]).toBeDefined();
    expect(light["--color-nav-active-surface"]).toBeDefined();
    expect(light["--color-nav-active-ink"]).toBeDefined();
    expect(dark["--color-accent-text"]).toBeDefined();
    expect(dark["--color-nav-active-surface"]).toBeDefined();
    expect(dark["--color-nav-active-ink"]).toBeDefined();
  });

  it("passes WCAG 2.1 AA >= 4.5:1 on Light and Dark text, accent, elevated, and active-nav pairs", () => {
    expect(
      contrastRatio(light["--color-ink"] ?? "#000000", light["--color-surface"] ?? "#000000"),
    ).toBeGreaterThanOrEqual(4.5);
    expect(
      contrastRatio(
        light["--color-accent-text"] ?? "#000000",
        light["--color-surface-elevated"] ?? "#000000",
      ),
    ).toBeGreaterThanOrEqual(4.5);
    expect(
      contrastRatio(
        light["--color-nav-active-ink"] ?? "#000000",
        light["--color-nav-active-surface"] ?? "#000000",
      ),
    ).toBeGreaterThanOrEqual(4.5);
    expect(
      contrastRatio(light["--color-accent-ink"] ?? "#000000", light["--color-accent"] ?? "#000000"),
    ).toBeGreaterThanOrEqual(4.5);

    expect(
      contrastRatio(dark["--color-ink"] ?? "#000000", dark["--color-surface"] ?? "#000000"),
    ).toBeGreaterThanOrEqual(4.5);
    expect(
      contrastRatio(
        dark["--color-accent-text"] ?? "#000000",
        dark["--color-surface-elevated"] ?? "#000000",
      ),
    ).toBeGreaterThanOrEqual(4.5);
    expect(
      contrastRatio(
        dark["--color-nav-active-ink"] ?? "#000000",
        dark["--color-nav-active-surface"] ?? "#000000",
      ),
    ).toBeGreaterThanOrEqual(4.5);
    expect(
      contrastRatio(dark["--color-accent-ink"] ?? "#000000", dark["--color-accent"] ?? "#000000"),
    ).toBeGreaterThanOrEqual(4.5);
  });
});
