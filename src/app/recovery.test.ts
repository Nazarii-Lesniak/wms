import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("SCR-09 & SCR-10 recovery screens (AC-12)", () => {
  const files = [
    "src/app/not-found.tsx",
    "src/app/global-error.tsx",
    "src/app/[locale]/not-found.tsx",
    "src/app/[locale]/error.tsx",
    "src/app/[locale]/[...rest]/page.tsx",
  ];

  it("provides all 5 recovery boundary files without leaking error.message or stack", () => {
    for (const rel of files) {
      const fullPath = path.resolve(process.cwd(), rel);
      expect(fs.existsSync(fullPath), `Missing ${rel}`).toBe(true);
      const content = fs.readFileSync(fullPath, "utf8");
      expect(content).not.toContain("error.message");
      expect(content).not.toContain("error.stack");
    }
  });

  it("renders standalone Ukrainian HTML shell with ./globals.css at root recovery boundaries", () => {
    for (const rel of ["src/app/not-found.tsx", "src/app/global-error.tsx"]) {
      const content = fs.readFileSync(path.resolve(process.cwd(), rel), "utf8");
      expect(content).toContain('import "./globals.css"');
      expect(content).toContain("<html");
      expect(content).toContain("<body");
      expect(content).toContain("RackLoopLogo");
    }
  });
});
