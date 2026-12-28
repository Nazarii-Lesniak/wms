import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

function readCiWorkflow(): string {
  const workflowPath = path.resolve(import.meta.dirname, "../.github/workflows/ci.yml");
  return readFileSync(workflowPath, "utf8");
}

function extractJobSection(workflowSource: string, jobName: string): string {
  const marker = `  ${jobName}:\n`;
  const startIndex = workflowSource.indexOf(marker);
  if (startIndex === -1) {
    return "";
  }
  const rest = workflowSource.slice(startIndex + marker.length);
  const nextJobMatch = rest.match(/\n {2}[a-zA-Z0-9_-]+:\n/);
  const endIndex = nextJobMatch?.index ?? rest.length;
  return rest.slice(0, endIndex);
}

describe("GitHub Actions CI workflow", () => {
  it("defines a Playwright E2E smoke job against postgres:18-alpine with BETTER_AUTH_SECRET, build, and route-render checks", () => {
    const workflowSource = readCiWorkflow();
    const e2eSmokeJob = extractJobSection(workflowSource, "e2e-smoke");

    expect(e2eSmokeJob).not.toBe("");
    expect(e2eSmokeJob).toContain("image: postgres:18-alpine");
    expect(e2eSmokeJob).toContain("DATABASE_DRIVER: pg");
    expect(e2eSmokeJob).toContain("DATABASE_URL:");
    expect(e2eSmokeJob).toContain("NEXT_PUBLIC_APP_URL:");

    const secretMatch = e2eSmokeJob.match(/BETTER_AUTH_SECRET:\s*["']?([^"'\r\n]+)["']?/);
    expect(secretMatch?.[1]?.trim().length ?? 0).toBeGreaterThanOrEqual(32);

    expect(e2eSmokeJob).toContain("pnpm db:migrate");
    expect(e2eSmokeJob).toContain("pnpm build");
    expect(e2eSmokeJob).toContain("playwright install --with-deps chromium");
    expect(e2eSmokeJob).toContain("tests/e2e/smoke.spec.ts");
    expect(e2eSmokeJob).toContain("tests/e2e/workspace-route-render.spec.ts");
  });
});
