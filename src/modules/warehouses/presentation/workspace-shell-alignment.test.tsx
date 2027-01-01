import { readFileSync } from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ActiveCartBanner } from "@/shared/ui";
import { isNavItemActive } from "./workspace-shell-client";

const REPO_ROOT = path.resolve(import.meta.dirname, "../../../..");

describe("T5: Workspace Shell alignment and multi-role ActiveCartBanner (AC-04, AC-05)", () => {
  it("renders ActiveCartBanner for 0, 1, and 2+ unfinished roles with per-role switch-and-resume buttons", () => {
    const emptyHtml = renderToStaticMarkup(
      <ActiveCartBanner
        items={[]}
        title="Active work in another role"
        resumeLabel="Switch back & resume"
        onResume={() => undefined}
      />,
    );
    expect(emptyHtml).toBe("");

    const singleHtml = renderToStaticMarkup(
      <ActiveCartBanner
        items={[
          {
            kind: "task",
            owningRole: "inventory_auditor",
            roleLabel: "Inventory Auditor",
            summary: "Blind recount of bin STG-01-01-1-A",
            resumeLabel: "Switch to: Inventory Auditor",
            resumePath: "/w/wh-1/audit/recounts/t1",
          },
        ]}
        title="Active work in another role"
        resumeLabel="Switch back & resume"
        onResume={() => undefined}
      />,
    );
    expect(singleHtml).toContain("STG-01-01-1-A");
    expect(singleHtml).toContain("Switch to: Inventory Auditor");

    const multiHtml = renderToStaticMarkup(
      <ActiveCartBanner
        items={[
          {
            kind: "task",
            owningRole: "inventory_auditor",
            roleLabel: "Inventory Auditor",
            summary: "Blind recount of bin STG-01-01-1-A",
            resumeLabel: "Switch to: Inventory Auditor",
            resumePath: "/w/wh-1/audit/recounts/t1",
          },
          {
            kind: "cart",
            owningRole: "picker",
            roleLabel: "Picker / Storekeeper",
            summary: "Stock in virtual cart",
            resumeLabel: "Switch to: Picker / Storekeeper",
            resumePath: "/w/wh-1/tasks",
          },
        ]}
        title="Active work in 2 other roles"
        resumeLabel="Switch back & resume"
        onResume={() => undefined}
      />,
    );
    expect(multiHtml).toContain("Switch to: Inventory Auditor");
    expect(multiHtml).toContain("Switch to: Picker / Storekeeper");
    expect(multiHtml).toContain('data-multi-role-banner="true"');
  });

  it("matches nested routes including query-stripped hrefs for active sidebar highlight (AC-04)", () => {
    expect(isNavItemActive("/uk/w/wh-1/audit/recounts/task-1", "/uk/w/wh-1/audit", "audit")).toBe(
      true,
    );
    expect(
      isNavItemActive("/uk/w/wh-1/audit/recounts/task-1", "/uk/w/wh-1/audit?tab=recounts", "audit"),
    ).toBe(true);
    expect(isNavItemActive("/uk/w/wh-1", "/uk/w/wh-1", "")).toBe(true);
    expect(isNavItemActive("/uk/w/wh-1/audit", "/uk/w/wh-1", "")).toBe(false);
  });

  it("aligns desktop sidebar header height and top header height in WorkspaceShell (AC-04)", () => {
    const shellSource = readFileSync(
      path.join(REPO_ROOT, "src/shared/ui/workspace-shell.tsx"),
      "utf8",
    );
    expect(shellSource.match(/lg:h-16/g)?.length ?? 0).toBeGreaterThanOrEqual(2);
  });
});
