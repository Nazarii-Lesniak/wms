import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  CommandPalette,
  PublicFooter,
  PublicHeader,
  RackLoopLogo,
  SimulatedUpgradeDialog,
  WorkspaceShell,
} from "@/shared/ui";
import { buildInitialExpandedGroups, type ShellNavGroup } from "@/shared/ui/workspace-shell";

const SAMPLE_GROUPS: readonly ShellNavGroup[] = [
  {
    key: "overview",
    label: "Overview",
    items: [{ key: "home", label: "Dashboard", href: "/en/w/w1", active: false }],
  },
  {
    key: "operations",
    label: "Operations",
    items: [
      { key: "inbound", label: "Inbound", href: "/en/w/w1/inbound", active: true },
      { key: "inventory", label: "Inventory", href: "/en/w/w1/inventory", active: false },
    ],
  },
  {
    key: "audit",
    label: "Audit",
    items: [{ key: "recounts", label: "Recount Queue", href: "/en/w/w1/audit/recounts" }],
  },
];

describe("WorkspaceShell & brand primitives (AC-07, AC-08, AC-10, AC-11)", () => {
  it("exports all shared brand, dialog, and shell primitives from src/shared/ui", () => {
    expect(RackLoopLogo).toBeDefined();
    expect(PublicHeader).toBeDefined();
    expect(PublicFooter).toBeDefined();
    expect(SimulatedUpgradeDialog).toBeDefined();
    expect(CommandPalette).toBeDefined();
    expect(WorkspaceShell).toBeDefined();
  });

  it("defaults nav groups to collapsed while auto-expanding only the active route parent group (AC-10)", () => {
    const initial = buildInitialExpandedGroups(SAMPLE_GROUPS);
    expect(initial).toEqual({
      overview: false,
      operations: true,
      audit: false,
    });
  });

  it("renders viewport-locked desktop WorkspaceShell with independent scroll, pinned footer, and expanded active group (AC-10)", () => {
    const html = renderToStaticMarkup(
      <WorkspaceShell
        navGroups={SAMPLE_GROUPS}
        sidebarHeader={<div>RackLoop</div>}
        sidebarFooter={<div data-testid="sidebar-footer">Owner · Admin</div>}
        topBar={<div>Top bar</div>}
        collapseLabel="Collapse sidebar"
        expandLabel="Expand sidebar"
        openMenuLabel="Open menu"
        closeMenuLabel="Close menu"
        renderLink={(item) => (
          <a key={item.key} href={item.href}>
            {item.label}
          </a>
        )}
      >
        <div>Main content</div>
      </WorkspaceShell>,
    );

    expect(html).toContain("lg:h-screen");
    expect(html).toContain("lg:overflow-hidden");
    expect(html).toContain("overflow-y-auto");
    expect(html).toContain("[scrollbar-width:none]");
    expect(html).toContain('data-testid="sidebar-footer"');
    expect(html).toContain("Owner · Admin");
    expect(html).toContain('aria-label="Collapse sidebar"');
    expect(html).toContain('href="/en/w/w1/inbound"');
    expect(html).not.toContain('href="/en/w/w1/audit/recounts"');
  });
});
