import { readFileSync } from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  ActiveCartBanner,
  AuthCard,
  Button,
  ConfirmDialog,
  DataTable,
  EmptyState,
  ErrorAlert,
  isConfirmationNameMatched,
  PageSkeleton,
  RoleCheckboxGroup,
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
    ];
    for (const name of required) {
      expect(designSystem, `Missing ${name} in docs/design-system.md`).toContain(`\`${name}\``);
    }
  });
});
