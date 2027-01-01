import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  ConfirmDialog,
  isConfirmationNameMatched,
  resolveConfirmDialogState,
} from "./confirm-dialog";

const REPO_ROOT = path.resolve(import.meta.dirname, "../../..");

describe("T2: ConfirmDialog permanent-delete autofocus and pre-check blocker support (AC-03)", () => {
  it("exports ConfirmDialog and preserves verbatim confirmation matching", () => {
    expect(ConfirmDialog).toBeDefined();
    expect(isConfirmationNameMatched("WH-01", "WH-01")).toBe(true);
    expect(isConfirmationNameMatched("WH-01", "wh-01")).toBe(false);
  });

  it("defaults initial focus to cancel and shows warning icon for permanent_delete when Cancel is visible", () => {
    const state = resolveConfirmDialogState({
      destructiveKind: "permanent_delete",
      hideCancel: false,
      confirmDisabled: false,
      canConfirm: true,
      blockerMessage: null,
      hasDeactivateInstead: false,
    });
    expect(state.showDangerIcon).toBe(true);
    expect(state.shouldFocusCancel).toBe(true);
    expect(state.isConfirmDisabled).toBe(false);
    expect(state.showDeactivateInstead).toBe(false);
  });

  it("does not focus Cancel when hideCancel is true (Settings Danger Zone) or for deactivate", () => {
    const dangerZone = resolveConfirmDialogState({
      destructiveKind: "permanent_delete",
      hideCancel: true,
      confirmDisabled: false,
      canConfirm: true,
      blockerMessage: null,
      hasDeactivateInstead: false,
    });
    expect(dangerZone.showDangerIcon).toBe(true);
    expect(dangerZone.shouldFocusCancel).toBe(false);

    const deactivate = resolveConfirmDialogState({
      destructiveKind: "deactivate",
      hideCancel: false,
      confirmDisabled: false,
      canConfirm: true,
      blockerMessage: null,
      hasDeactivateInstead: false,
    });
    expect(deactivate.showDangerIcon).toBe(false);
    expect(deactivate.shouldFocusCancel).toBe(false);
  });

  it("blocks destructive confirm and offers Deactivate instead when pre-check blockerMessage is active", () => {
    const blockedWithPivot = resolveConfirmDialogState({
      destructiveKind: "permanent_delete",
      hideCancel: false,
      confirmDisabled: false,
      canConfirm: true,
      blockerMessage: "Bin has remaining stock (12 pcs).",
      hasDeactivateInstead: true,
    });
    expect(blockedWithPivot.isBlocked).toBe(true);
    expect(blockedWithPivot.isConfirmDisabled).toBe(true);
    expect(blockedWithPivot.showDeactivateInstead).toBe(true);

    const blockedWithoutPivot = resolveConfirmDialogState({
      destructiveKind: "permanent_delete",
      hideCancel: false,
      confirmDisabled: false,
      canConfirm: true,
      blockerMessage: "Order has active picking task.",
      hasDeactivateInstead: false,
    });
    expect(blockedWithoutPivot.isBlocked).toBe(true);
    expect(blockedWithoutPivot.isConfirmDisabled).toBe(true);
    expect(blockedWithoutPivot.showDeactivateInstead).toBe(false);
  });

  it("wires onOpenAutoFocus to cancelButtonRef and ErrorAlert for blockerMessage in confirm-dialog.tsx", () => {
    const source = readFileSync(path.join(REPO_ROOT, "src/shared/ui/confirm-dialog.tsx"), "utf8");
    expect(source).toContain("onOpenAutoFocus");
    expect(source).toContain("AlertTriangle");
    expect(source).toContain("ErrorAlert");
    expect(source).toContain("blockerMessage");
    expect(source).toContain("onDeactivateInstead");
  });
});
