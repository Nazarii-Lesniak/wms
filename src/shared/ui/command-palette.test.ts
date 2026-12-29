import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BarcodeScanInput } from "./barcode-scan-input";
import {
  type CommandPaletteEntry,
  filterCommandPaletteEntries,
  orderCommandPaletteEntries,
  shouldIgnorePaletteShortcut,
} from "./command-palette";
import { reduceSimulatedUpgradeStep } from "./simulated-upgrade-dialog";

describe("shouldIgnorePaletteShortcut (AC-11)", () => {
  it("matches physical KeyK with Ctrl or Meta across layouts and toggles when palette open", () => {
    expect(
      shouldIgnorePaletteShortcut({
        code: "KeyK",
        ctrlKey: true,
        metaKey: false,
        altKey: false,
        paletteOpen: false,
        targetTagName: "DIV",
        targetIsContentEditable: false,
        targetRole: null,
        insideBarcodeInput: false,
        otherDialogOpen: false,
      }),
    ).toBe(false);

    expect(
      shouldIgnorePaletteShortcut({
        code: "KeyK",
        ctrlKey: false,
        metaKey: true,
        altKey: false,
        paletteOpen: true,
        targetTagName: "INPUT",
        targetIsContentEditable: false,
        targetRole: null,
        insideBarcodeInput: false,
        otherDialogOpen: false,
      }),
    ).toBe(false);
  });

  it("ignores inputs, barcode scanners, comboboxes, contenteditable, and other open dialogs", () => {
    for (const override of [
      { targetTagName: "INPUT" },
      { targetTagName: "TEXTAREA" },
      { targetTagName: "SELECT" },
      { targetIsContentEditable: true },
      { targetRole: "combobox" },
      { insideBarcodeInput: true },
      { otherDialogOpen: true },
    ]) {
      expect(
        shouldIgnorePaletteShortcut({
          code: "KeyK",
          ctrlKey: true,
          metaKey: false,
          altKey: false,
          paletteOpen: false,
          targetTagName: "DIV",
          targetIsContentEditable: false,
          targetRole: null,
          insideBarcodeInput: false,
          otherDialogOpen: false,
          ...override,
        }),
      ).toBe(true);
    }
  });
});

describe("filterCommandPaletteEntries (AC-08)", () => {
  const entries: readonly CommandPaletteEntry[] = [
    {
      id: "nav:inventoryLedger",
      group: "navigation",
      label: "Stock ledger",
      keywords: "журнал рух залишків транзакції ledger",
      href: "/en/w/wh_1/inventory/ledger",
    },
    {
      id: "action:dark",
      group: "quickActions",
      label: "Switch to Dark theme",
      keywords: "dark theme темна тема",
    },
  ];

  it("matches bilingual aliases in memory in under 50 ms", () => {
    const start = performance.now();
    const matched = filterCommandPaletteEntries(entries, "журнал");
    const elapsedMs = performance.now() - start;

    expect(matched.map((item) => item.id)).toEqual(["nav:inventoryLedger"]);
    expect(elapsedMs).toBeLessThan(50);
  });

  it("orders entries by rendered group order (navigation -> quickActions -> switchRole)", () => {
    const unsorted: readonly CommandPaletteEntry[] = [
      { id: "role:picker", group: "switchRole", label: "Picker" },
      { id: "action:dark", group: "quickActions", label: "Dark" },
      { id: "nav:overview", group: "navigation", label: "Overview", href: "/en/w/wh_1" },
      {
        id: "nav:ledger",
        group: "navigation",
        label: "Ledger",
        href: "/en/w/wh_1/inventory/ledger",
      },
    ];
    expect(orderCommandPaletteEntries(unsorted).map((entry) => entry.id)).toEqual([
      "nav:overview",
      "nav:ledger",
      "action:dark",
      "role:picker",
    ]);
  });
});

describe("BarcodeScanInput scanner guard marker (F1, AC-11)", () => {
  it("renders data-barcode-input on its root container", () => {
    const html = renderToStaticMarkup(
      createElement(BarcodeScanInput, {
        label: "Scan SKU",
        placeholder: "Scan barcode",
        scanLabel: "Scan",
        cameraLabel: "Camera",
        simulateLabel: "Simulate",
        matchedLabel: (address) => `Matched ${address}`,
        notFoundLabel: "Not found",
        options: [],
        value: "",
        onSelectId: () => {},
      }),
    );
    expect(html).toContain("data-barcode-input");
  });
});

describe("reduceSimulatedUpgradeStep (AC-04)", () => {
  it("stays in single-step disclose mode without a second confirmation step", () => {
    expect(reduceSimulatedUpgradeStep("disclose", "confirm")).toBe("disclose");
    expect(reduceSimulatedUpgradeStep("disclose", "reset")).toBe("disclose");
  });
});

describe("CommandPalette viewport centering and keyboard scrollIntoView (AC-11)", () => {
  it("centers CommandPalette on the viewport and scrolls highlighted entries into view", async () => {
    const fs = await import("node:fs");
    const path = await import("node:path");
    const source = fs.readFileSync(
      path.resolve(import.meta.dirname, "./command-palette.tsx"),
      "utf8",
    );
    expect(source).toContain("top-1/2");
    expect(source).toContain("-translate-y-1/2");
    expect(source).toContain("scrollIntoView");
  });
});
