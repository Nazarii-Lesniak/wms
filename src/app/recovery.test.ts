import fs from "node:fs";
import path from "node:path";
import { isValidElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next-intl", () => ({
  useTranslations: () => (key: string) => {
    const messages: Record<string, string> = {
      "recovery.errorTitle": "Something went wrong",
      "recovery.errorDescription": "We could not load this page.",
      "recovery.referenceLabel": "Reference",
      "recovery.retry": "Retry",
      "recovery.returnHome": "Return home",
    };
    return messages[key] ?? key;
  },
}));

vi.mock("./globals.css", () => ({}));

import LocaleErrorPage from "./[locale]/error";
import RootGlobalErrorPage from "./global-error";

function findInteractiveButtonWithOnClick(node: ReactNode, targetFn: () => void): boolean {
  if (Array.isArray(node)) {
    return node.some((child) => findInteractiveButtonWithOnClick(child, targetFn));
  }
  if (!isValidElement(node)) {
    return false;
  }
  const props = node.props as { onClick?: unknown; children?: ReactNode };
  if (props.onClick === targetFn) {
    targetFn();
    return true;
  }
  return props.children ? findInteractiveButtonWithOnClick(props.children, targetFn) : false;
}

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

  it("renders LocaleErrorPage redacting error.message/stack, handling optional digest, and wiring Retry reset()", () => {
    const resetWithDigest = vi.fn();
    const errorWithDigest = Object.assign(new Error("SECRET_DB_PASSWORD_LEAK"), {
      digest: "ERR-9042",
    });
    const htmlWithDigest = renderToStaticMarkup(
      LocaleErrorPage({ error: errorWithDigest, reset: resetWithDigest }),
    );
    expect(htmlWithDigest).not.toContain("SECRET_DB_PASSWORD_LEAK");
    expect(htmlWithDigest).not.toContain("recovery.test.ts");
    expect(htmlWithDigest).toContain("ERR-9042");
    expect(htmlWithDigest).toContain("Reference");

    const resetWithoutDigest = vi.fn();
    const treeWithoutDigest = LocaleErrorPage({
      error: new Error("SECRET_DB_PASSWORD_LEAK"),
      reset: resetWithoutDigest,
    });
    const htmlWithoutDigest = renderToStaticMarkup(treeWithoutDigest);
    expect(htmlWithoutDigest).not.toContain("SECRET_DB_PASSWORD_LEAK");
    expect(htmlWithoutDigest).not.toContain("Reference");

    const invoked = findInteractiveButtonWithOnClick(treeWithoutDigest, resetWithoutDigest);
    expect(invoked).toBe(true);
    expect(resetWithoutDigest).toHaveBeenCalledTimes(1);
  });

  it("renders RootGlobalErrorPage redacting error.message/stack, handling optional digest, and wiring Retry reset()", () => {
    const resetWithDigest = vi.fn();
    const errorWithDigest = Object.assign(new Error("SECRET_TOKEN_STACK"), {
      digest: "ROOT-5510",
    });
    const htmlWithDigest = renderToStaticMarkup(
      RootGlobalErrorPage({ error: errorWithDigest, reset: resetWithDigest }),
    );
    expect(htmlWithDigest).not.toContain("SECRET_TOKEN_STACK");
    expect(htmlWithDigest).not.toContain("recovery.test.ts");
    expect(htmlWithDigest).toContain("ROOT-5510");
    expect(htmlWithDigest).toContain("Код звернення");

    const resetWithoutDigest = vi.fn();
    const treeWithoutDigest = RootGlobalErrorPage({
      error: new Error("SECRET_TOKEN_STACK"),
      reset: resetWithoutDigest,
    });
    const htmlWithoutDigest = renderToStaticMarkup(treeWithoutDigest);
    expect(htmlWithoutDigest).not.toContain("SECRET_TOKEN_STACK");
    expect(htmlWithoutDigest).not.toContain("Код звернення");

    const invoked = findInteractiveButtonWithOnClick(treeWithoutDigest, resetWithoutDigest);
    expect(invoked).toBe(true);
    expect(resetWithoutDigest).toHaveBeenCalledTimes(1);
  });
});
