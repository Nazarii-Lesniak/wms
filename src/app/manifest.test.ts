import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import manifest from "./manifest";

const REPO_ROOT = process.cwd();

describe("portfolio-readme-favicons: app icons and web manifest (AC-03, AC-07)", () => {
  it("exports a valid RackLoop web manifest with existing standard and maskable icons", () => {
    const data = manifest();

    expect(data.name).toBe("RackLoop");
    expect(data.short_name).toBe("RackLoop");
    expect(data.start_url).toBe("/");
    expect(data.display).toBe("standalone");
    expect(data.icons).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ src: "/icons/icon-192.png", sizes: "192x192", purpose: "any" }),
        expect.objectContaining({ src: "/icons/icon-512.png", sizes: "512x512", purpose: "any" }),
        expect.objectContaining({
          src: "/icons/icon-maskable-512.png",
          sizes: "512x512",
          purpose: "maskable",
        }),
      ]),
    );

    for (const icon of data.icons ?? []) {
      const publicPath = join(REPO_ROOT, "public", icon.src.replace(/^\//, ""));
      expect(existsSync(publicPath)).toBe(true);
    }
  });

  it("ships adaptive SVG icon, legacy ICO fallback, and Apple home-screen icon in src/app", () => {
    expect(existsSync(join(REPO_ROOT, "src/app/icon.svg"))).toBe(true);
    expect(existsSync(join(REPO_ROOT, "src/app/favicon.ico"))).toBe(true);
    expect(existsSync(join(REPO_ROOT, "src/app/apple-icon.png"))).toBe(true);
  });
});
