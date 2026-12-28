import fs from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import {
  getLogoBoxClassName,
  handleLogoLinkClick,
  isSameLogoTargetPath,
  RackLoopLogo,
  shouldAnimateRackLoopLogo,
} from "./rackloop-logo";

function readPngDimensions(filePath: string): { width: number; height: number } {
  const buffer = fs.readFileSync(filePath);
  const pngMagic = buffer.subarray(0, 8);
  expect(pngMagic.equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))).toBe(true);
  const width = buffer.readUInt32BE(16);
  const height = buffer.readUInt32BE(20);
  return { width, height };
}

describe("RackLoopLogo layout reservation & motion gating (AC-02, AC-07)", () => {
  it("reserves fixed 32x32 compact and 200x200 / 250x250 hero squares", () => {
    expect(getLogoBoxClassName("sm")).toContain("h-8 w-8");
    expect(getLogoBoxClassName("hero")).toContain("h-[200px] w-[200px]");
    expect(getLogoBoxClassName("hero")).toContain("md:h-[250px] md:w-[250px]");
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

  it("matches same-target logo paths and smoothly scrolls to top when scrolled down", () => {
    expect(isSameLogoTargetPath("/en", "/en")).toBe(true);
    expect(isSameLogoTargetPath("/en/", "/en")).toBe(true);
    expect(isSameLogoTargetPath("/", "/uk")).toBe(true);
    expect(isSameLogoTargetPath("/en/w/wh-1", "/en/w/wh-1")).toBe(true);
    expect(isSameLogoTargetPath("/en/w/wh-1/catalog", "/en/w/wh-1")).toBe(false);

    const scrollTo = vi.fn();
    const originalWindow = globalThis.window;
    Object.defineProperty(globalThis, "window", {
      value: {
        scrollY: 320,
        scrollTo,
        matchMedia: () => ({ matches: false }),
      },
      configurable: true,
    });

    try {
      const preventDefault = vi.fn();
      const onSamePage = vi.fn();
      const handled = handleLogoLinkClick({
        event: { preventDefault, button: 0 },
        currentPathname: "/en/w/wh-1",
        targetHref: "/en/w/wh-1",
        onSamePage,
      });

      expect(handled).toBe(true);
      expect(preventDefault).toHaveBeenCalledTimes(1);
      expect(onSamePage).toHaveBeenCalledTimes(1);
      expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: "smooth" });

      scrollTo.mockClear();
      Object.defineProperty(globalThis, "window", {
        value: {
          scrollY: 240,
          scrollTo,
          matchMedia: () => ({ matches: true }),
        },
        configurable: true,
      });
      const reducedPreventDefault = vi.fn();
      expect(
        handleLogoLinkClick({
          event: { preventDefault: reducedPreventDefault, button: 0 },
          currentPathname: "/en/w/wh-1",
          targetHref: "/en/w/wh-1",
        }),
      ).toBe(true);
      expect(reducedPreventDefault).toHaveBeenCalledTimes(1);
      expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: "auto" });

      scrollTo.mockClear();
      Object.defineProperty(globalThis, "window", {
        value: {
          scrollY: 0,
          scrollTo,
          matchMedia: () => ({ matches: false }),
        },
        configurable: true,
      });
      const zeroScrollPreventDefault = vi.fn();
      expect(
        handleLogoLinkClick({
          event: { preventDefault: zeroScrollPreventDefault, button: 0 },
          currentPathname: "/en/w/wh-1",
          targetHref: "/en/w/wh-1",
        }),
      ).toBe(true);
      expect(zeroScrollPreventDefault).toHaveBeenCalledTimes(1);
      expect(scrollTo).not.toHaveBeenCalled();

      const modifierPreventDefault = vi.fn();
      expect(
        handleLogoLinkClick({
          event: { preventDefault: modifierPreventDefault, ctrlKey: true, button: 0 },
          currentPathname: "/en/w/wh-1",
          targetHref: "/en/w/wh-1",
        }),
      ).toBe(false);
      expect(modifierPreventDefault).not.toHaveBeenCalled();

      const otherPathPreventDefault = vi.fn();
      expect(
        handleLogoLinkClick({
          event: { preventDefault: otherPathPreventDefault, button: 0 },
          currentPathname: "/en/pricing",
          targetHref: "/en/w/wh-1",
        }),
      ).toBe(false);
      expect(otherPathPreventDefault).not.toHaveBeenCalled();
    } finally {
      Object.defineProperty(globalThis, "window", {
        value: originalWindow,
        configurable: true,
      });
    }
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
