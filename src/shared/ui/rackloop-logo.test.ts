import fs from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { getLogoBoxClassName, RackLoopLogo, shouldAnimateRackLoopLogo } from "./rackloop-logo";

function readPngDimensions(filePath: string): { width: number; height: number } {
  const buffer = fs.readFileSync(filePath);
  const pngMagic = buffer.subarray(0, 8);
  expect(pngMagic.equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))).toBe(true);
  const width = buffer.readUInt32BE(16);
  const height = buffer.readUInt32BE(20);
  return { width, height };
}

describe("RackLoopLogo layout reservation & motion gating (AC-02, AC-07)", () => {
  it("reserves fixed 32x32 compact and 160x160 / 200x200 hero squares", () => {
    expect(getLogoBoxClassName("sm")).toContain("h-8 w-8");
    expect(getLogoBoxClassName("hero")).toContain("h-[160px] w-[160px]");
    expect(getLogoBoxClassName("hero")).toContain("md:h-[200px] md:w-[200px]");
  });

  it("animates solely on desktop hero when reduced motion is disabled", () => {
    expect(
      shouldAnimateRackLoopLogo({
        variant: "hero",
        isDesktop: true,
        prefersReducedMotion: false,
      }),
    ).toBe(true);
    expect(
      shouldAnimateRackLoopLogo({
        variant: "hero",
        isDesktop: false,
        prefersReducedMotion: false,
      }),
    ).toBe(false);
    expect(
      shouldAnimateRackLoopLogo({
        variant: "hero",
        isDesktop: true,
        prefersReducedMotion: true,
      }),
    ).toBe(false);
    expect(
      shouldAnimateRackLoopLogo({
        variant: "static",
        isDesktop: true,
        prefersReducedMotion: false,
      }),
    ).toBe(false);
  });

  it("emits data-logo-variant for both hero and static instances", () => {
    const heroHtml = renderToStaticMarkup(
      createElement(RackLoopLogo, { variant: "hero", size: "hero" }),
    );
    const staticHtml = renderToStaticMarkup(
      createElement(RackLoopLogo, { variant: "static", size: "sm" }),
    );
    expect(heroHtml).toContain('data-logo-variant="hero"');
    expect(staticHtml).toContain('data-logo-variant="static"');
  });
});

describe("Static bilingual OpenGraph PNG assets (AC-13, ADR-0005)", () => {
  it("provides valid 1200x630 PNG cards for both uk and en", () => {
    for (const locale of ["uk", "en"] as const) {
      const filePath = path.resolve(process.cwd(), `public/og/rackloop-${locale}.png`);
      expect(fs.existsSync(filePath)).toBe(true);
      expect(readPngDimensions(filePath)).toEqual({ width: 1200, height: 630 });
    }
  });
});
