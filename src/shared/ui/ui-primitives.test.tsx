import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { guardDialogOpenChange } from "./form-dialog";
import {
  ActiveCartBanner,
  AuthCard,
  BarcodeScanInput,
  Button,
  ConfirmDialog,
  DataTable,
  EmptyState,
  ErrorAlert,
  FormDialog,
  isConfirmationNameMatched,
  matchBarcodeScanOption,
  PageSkeleton,
  pickSimulateScanCandidate,
  RoleCheckboxGroup,
  SelectField,
  SettingsSectionCard,
  StatusBadge,
  TextField,
  Toast,
  WorkspaceShell,
} from "./index";

const REPO_ROOT = path.resolve(import.meta.dirname, "../../..");

describe("T11: 13 shared UI primitives and design-system registration", () => {
  it("exports all 13 shared UI primitives from src/shared/ui/index.ts", () => {
    expect(AuthCard).toBeDefined();
    expect(Button).toBeDefined();
    expect(TextField).toBeDefined();
    expect(ErrorAlert).toBeDefined();
    expect(StatusBadge).toBeDefined();
    expect(PageSkeleton).toBeDefined();
    expect(EmptyState).toBeDefined();
    expect(WorkspaceShell).toBeDefined();
    expect(ActiveCartBanner).toBeDefined();
    expect(DataTable).toBeDefined();
    expect(RoleCheckboxGroup).toBeDefined();
    expect(ConfirmDialog).toBeDefined();
    expect(Toast).toBeDefined();
  });

  it("renders touch-safe Button disabled when pending, and ErrorAlert with role=alert", () => {
    const buttonHtml = renderToStaticMarkup(
      <Button pending={true} pendingLabel="Saving...">
        Save
      </Button>,
    );
    expect(buttonHtml).toContain("disabled");
    expect(buttonHtml).toContain("min-h-11");
    expect(buttonHtml).toContain("Saving...");

    const alertHtml = renderToStaticMarkup(
      <ErrorAlert variant="error" message="Invalid credentials" />,
    );
    expect(alertHtml).toContain('role="alert"');
    expect(alertHtml).toContain("Invalid credentials");
    expect(alertHtml).toContain("items-center");
    expect(alertHtml).not.toContain("mt-0.5 h-4 w-4");
  });

  it("enforces case-sensitive verbatim confirmation matching for ConfirmDialog", () => {
    expect(isConfirmationNameMatched("Kyiv Hub", "Kyiv Hub")).toBe(true);
    expect(isConfirmationNameMatched("Kyiv Hub", "kyiv hub")).toBe(false);
    expect(isConfirmationNameMatched("Kyiv Hub", "Kyiv Hub ")).toBe(false);
  });

  it("renders ActiveCartBanner only when active work exists and renders RoleCheckboxGroup options", () => {
    const emptyBanner = renderToStaticMarkup(
      <ActiveCartBanner
        banner={null}
        title="Active work"
        resumeLabel="Resume"
        onResume={() => undefined}
      />,
    );
    expect(emptyBanner).toBe("");

    const activeBanner = renderToStaticMarkup(
      <ActiveCartBanner
        banner={{
          kind: "cart",
          owningRole: "picker",
          summary: "3 items in cart",
          resumePath: "/uk/w/w1/outbound",
        }}
        title="Active work"
        resumeLabel="Switch back & resume"
        onResume={() => undefined}
      />,
    );
    expect(activeBanner).toContain("3 items in cart");
    expect(activeBanner).toContain("Switch back &amp; resume");

    const dualRolesHtml = renderToStaticMarkup(
      <div>
        <RoleCheckboxGroup
          label="Invite roles"
          options={[{ value: "picker", label: "Picker" }]}
          selected={["picker"]}
          onChange={() => undefined}
        />
        <RoleCheckboxGroup
          label="Direct-add roles"
          options={[{ value: "picker", label: "Picker" }]}
          selected={[]}
          onChange={() => undefined}
        />
      </div>,
    );
    const idMatches = [...dualRolesHtml.matchAll(/for="([^"]+)"/g)].map((match) => match[1]);
    expect(idMatches).toHaveLength(2);
    expect(idMatches[0]).not.toBe(idMatches[1]);

    const skeletonHtml = renderToStaticMarkup(
      <PageSkeleton variant="shell" loadingLabel="Завантаження..." />,
    );
    expect(skeletonHtml).toContain('aria-label="Завантаження..."');
  });

  it("registers all 13 new shared UI primitives in docs/design-system.md", () => {
    const designSystem = readFileSync(path.join(REPO_ROOT, "docs/design-system.md"), "utf8");
    const required = [
      "AuthCard",
      "Button",
      "TextField",
      "ErrorAlert",
      "StatusBadge",
      "PageSkeleton",
      "EmptyState",
      "WorkspaceShell",
      "ActiveCartBanner",
      "DataTable",
      "RoleCheckboxGroup",
      "ConfirmDialog",
      "Toast",
      "SettingsSectionCard",
    ];
    for (const name of required) {
      expect(designSystem, `Missing ${name} in docs/design-system.md`).toContain(`\`${name}\``);
    }
  });

  it("renders BarcodeScanInput controls and resolves keyboard-wedge, simulate, and not-found scans", () => {
    expect(FormDialog).toBeDefined();
    const scanHtml = renderToStaticMarkup(
      <BarcodeScanInput
        label="Source Bin"
        placeholder="Scan bin..."
        scanLabel="Scan"
        cameraLabel="Camera Scan"
        simulateLabel="Simulate Scan"
        matchedLabel={(address) => `Matched bin: ${address}`}
        notFoundLabel="No active bin matches scanned code."
        options={[
          { id: "bin-1", label: "STOR-01-01-1-A" },
          { id: "bin-2", label: "STOR-01-01-1-B" },
        ]}
        value="bin-1"
        onSelectId={() => undefined}
      />,
    );
    expect(scanHtml).toContain("Scan");
    expect(scanHtml).toContain("Camera Scan");
    expect(scanHtml).toContain("Simulate Scan");

    const options = [
      { id: "bin-1", label: "STOR-01-01-1-A" },
      { id: "bin-2", label: "STOR-01-01-1-B" },
    ];
    expect(matchBarcodeScanOption(options, "STOR-01-01-1-B")?.id).toBe("bin-2");
    expect(matchBarcodeScanOption(options, "bin-1")?.id).toBe("bin-1");
    expect(matchBarcodeScanOption(options, "01-1-b")?.id).toBe("bin-2");
    expect(matchBarcodeScanOption(options, "UNKNOWN-BIN")).toBeNull();
    expect(pickSimulateScanCandidate(options, "bin-1")?.id).toBe("bin-2");
  });

  it("renders SettingsSectionCard with footer guidance/action and SelectField with mobile overflow protection", () => {
    const cardHtml = renderToStaticMarkup(
      <SettingsSectionCard
        title="Warehouse Profile"
        description="Update warehouse name and address."
        footerGuidance="Visible to all warehouse members."
        footerAction={<Button>Save</Button>}
      >
        <SelectField
          label="Zone"
          options={[{ value: "z1", label: "Very Long Ukrainian Zone Name — Storage A" }]}
        />
      </SettingsSectionCard>,
    );
    expect(cardHtml).toContain("Warehouse Profile");
    expect(cardHtml).toContain("Visible to all warehouse members.");
    expect(cardHtml).toContain("max-w-full");

    const dangerCardHtml = renderToStaticMarkup(
      <SettingsSectionCard title="Danger Zone" variant="danger">
        <p>Irreversible action</p>
      </SettingsSectionCard>,
    );
    expect(dangerCardHtml).toContain("text-[var(--color-danger)]");
  });

  it("renders compact AuthCard with optional back-to-landing arrow and removes (auth) loading skeletons (AC-01)", () => {
    const html = renderToStaticMarkup(
      <AuthCard title="Sign in" backHref="/uk" backLabel="Back to home">
        <p>Form</p>
      </AuthCard>,
    );
    expect(html).toContain('href="/uk"');
    expect(html).toContain('aria-label="Back to home"');
    expect(html).toContain("max-w-sm");
    expect(existsSync(path.join(REPO_ROOT, "src/app/[locale]/(auth)/sign-in/loading.tsx"))).toBe(
      false,
    );
    expect(existsSync(path.join(REPO_ROOT, "src/app/[locale]/(auth)/sign-up/loading.tsx"))).toBe(
      false,
    );
    expect(
      readFileSync(path.join(REPO_ROOT, "src/shared/ui/simulated-upgrade-dialog.tsx"), "utf8"),
    ).not.toContain('step === "confirmed"');
  });

  it("blocks FormDialog Escape/overlay close while pending (F6)", () => {
    const onOpenChange = vi.fn();
    guardDialogOpenChange(true, false, onOpenChange);
    expect(onOpenChange).not.toHaveBeenCalled();

    guardDialogOpenChange(false, false, onOpenChange);
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});
