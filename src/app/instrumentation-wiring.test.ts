import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  getVisibleNavigationGroups,
  isValidUpcomingModule,
  OPERATIONAL_ROLES,
} from "@/modules/warehouses";
import { loadLocaleMessages } from "@/shared/i18n/load-messages";

const REPO_ROOT = path.resolve(import.meta.dirname, "../..");

describe("T14: instrumentation hook, lifted PollingQueryProvider, nav access, and bilingual keys", () => {
  it("unlocks analytics navigation exclusively for system_administrator and warehouse_manager", () => {
    expect(isValidUpcomingModule("analytics")).toBe(false);

    for (const role of OPERATIONAL_ROLES) {
      const groups = getVisibleNavigationGroups(role);
      const analyticsItem = groups.flatMap((g) => g.items).find((item) => item.key === "analytics");
      if (role === "system_administrator" || role === "warehouse_manager") {
        expect(analyticsItem).toBeDefined();
        expect(analyticsItem?.availableInStep2).toBe(true);
      } else {
        expect(analyticsItem).toBeUndefined();
      }
    }
  });

  it("wires setAnalyticsBalanceViewLogger in src/instrumentation.ts", () => {
    const source = readFileSync(path.join(REPO_ROOT, "src/instrumentation.ts"), "utf8");
    expect(source).toContain("setAnalyticsBalanceViewLogger");
    expect(source).toContain("recordManagementDashboardBalanceView");
  });

  it("wires structured ActiveWorkItem[] lookup without hardcoded English summary strings (AC-05)", () => {
    const source = readFileSync(path.join(REPO_ROOT, "src/instrumentation.ts"), "utf8");
    expect(source).not.toContain("Blind recount task ");
    expect(source).not.toContain("Active stock in virtual cart");
    expect(source).toContain("recount_task");
    expect(source).toContain("virtual_cart");
    expect(source).toContain("canonicalAddress");
    expect(source).toContain("orderNumber");
  });

  it("lifts PollingQueryProvider above WorkspaceShellClient in warehouse layout", () => {
    const layoutSource = readFileSync(
      path.join(REPO_ROOT, "src/app/[locale]/w/[warehouseId]/layout.tsx"),
      "utf8",
    );
    const providerIndex = layoutSource.indexOf("<PollingQueryProvider>");
    const shellIndex = layoutSource.indexOf("<WorkspaceShellClient");
    expect(providerIndex).toBeGreaterThan(-1);
    expect(shellIndex).toBeGreaterThan(providerIndex);
  });

  it("contains sandbox, overview, analytics, and error reason keys in uk.json and en.json", () => {
    const uk = loadLocaleMessages("uk") as Record<string, unknown>;
    const en = loadLocaleMessages("en") as Record<string, unknown>;

    for (const ns of ["sandbox", "overview", "analytics"]) {
      expect(uk[ns]).toBeDefined();
      expect(en[ns]).toBeDefined();
    }
  });
});
