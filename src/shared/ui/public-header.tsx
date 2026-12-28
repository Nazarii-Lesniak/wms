"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { Menu, Moon, Sun, X } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { useTheme } from "next-themes";
import { useEffect, useState } from "react";
import { handleLogoLinkClick, RackLoopLogo } from "./rackloop-logo";

export interface PublicHeaderProps {
  readonly locale: string;
  readonly currentPath: "" | "/features" | "/pricing";
  readonly workspaceHref?: string | null;
}

export function resolvePublicLogoHref(params: {
  readonly locale: string;
  readonly workspaceHref?: string | null;
}): string {
  if (params.workspaceHref) {
    return params.workspaceHref;
  }
  const safeLocale = params.locale === "en" ? "en" : "uk";
  return `/${safeLocale}`;
}

export function resolveSwitchLocalePath(params: {
  readonly locale: string;
  readonly currentPath: "" | "/features" | "/pricing";
}): string {
  const nextLocale = params.locale === "uk" ? "en" : "uk";
  return `/${nextLocale}${params.currentPath}`;
}

export function PublicHeader({ locale, currentPath, workspaceHref }: PublicHeaderProps) {
  const t = useTranslations();
  const pathname = usePathname();
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const logoHref = resolvePublicLogoHref({ locale, workspaceHref });
  const switchLocaleHref = resolveSwitchLocalePath({ locale, currentPath });
  const nextLocaleLabel = locale === "uk" ? "EN" : "UK";
  const isDark = mounted && resolvedTheme === "dark";

  return (
    <header className="sticky top-0 z-40 border-b border-[var(--color-border)] bg-[var(--color-surface)]/95 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
        <div className="flex items-center gap-6">
          <Link
            href={logoHref as Route}
            onClick={(event) => {
              handleLogoLinkClick({
                event,
                currentPathname: pathname,
                targetHref: logoHref,
              });
            }}
            className="inline-flex min-h-11 items-center rounded-[var(--radius-md)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]"
          >
            <RackLoopLogo variant="static" size="sm" showWordmark />
          </Link>

          <nav className="hidden items-center gap-1 md:flex" aria-label={t("header.menuTitle")}>
            <Link
              href={`/${locale}/features` as Route}
              className={`inline-flex min-h-10 items-center rounded-[var(--radius-md)] px-3 text-sm font-medium transition-colors ${
                currentPath === "/features"
                  ? "bg-[var(--color-nav-active-surface)] text-[var(--color-nav-active-ink)]"
                  : "text-[var(--color-ink-muted)] hover:bg-[var(--color-surface-muted)] hover:text-[var(--color-ink)]"
              }`}
            >
              {t("header.overview")}
            </Link>
            <Link
              href={`/${locale}/pricing` as Route}
              className={`inline-flex min-h-10 items-center rounded-[var(--radius-md)] px-3 text-sm font-medium transition-colors ${
                currentPath === "/pricing"
                  ? "bg-[var(--color-nav-active-surface)] text-[var(--color-nav-active-ink)]"
                  : "text-[var(--color-ink-muted)] hover:bg-[var(--color-surface-muted)] hover:text-[var(--color-ink)]"
              }`}
            >
              {t("header.pricing")}
            </Link>
          </nav>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href={switchLocaleHref as Route}
            aria-label={t("common.language")}
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-[var(--radius-md)] border border-[var(--color-border)] px-3 text-xs font-semibold text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)]"
          >
            {nextLocaleLabel}
          </Link>

          <button
            type="button"
            aria-label={t("common.theme")}
            onClick={() => setTheme(isDark ? "light" : "dark")}
            className="hidden min-h-11 min-w-11 items-center justify-center rounded-[var(--radius-md)] border border-[var(--color-border)] text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)] md:inline-flex"
          >
            {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>

          {workspaceHref ? (
            <Link
              href={workspaceHref as Route}
              className="hidden min-h-11 items-center justify-center rounded-[var(--radius-md)] bg-[var(--color-accent)] px-4 text-sm font-medium text-[var(--color-accent-ink)] hover:bg-[var(--color-accent-hover)] md:inline-flex"
            >
              {t("header.returnToWorkspace")}
            </Link>
          ) : (
            <>
              <Link
                href={`/${locale}/sign-in` as Route}
                className="hidden min-h-11 items-center justify-center rounded-[var(--radius-md)] border border-[var(--color-border)] px-4 text-sm font-medium text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)] md:inline-flex"
              >
                {t("header.signIn")}
              </Link>
              <Link
                href={`/${locale}/sign-up` as Route}
                className="hidden min-h-11 items-center justify-center rounded-[var(--radius-md)] bg-[var(--color-accent)] px-4 text-sm font-medium text-[var(--color-accent-ink)] hover:bg-[var(--color-accent-hover)] md:inline-flex"
              >
                {t("header.startFree")}
              </Link>
            </>
          )}

          <Dialog.Root open={menuOpen} onOpenChange={setMenuOpen}>
            <Dialog.Trigger asChild>
              <button
                type="button"
                aria-label={t("header.openMenu")}
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-[var(--radius-md)] border border-[var(--color-border)] text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)] md:hidden"
              >
                <Menu className="h-5 w-5" />
              </button>
            </Dialog.Trigger>
            <Dialog.Portal>
              <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50 md:hidden" />
              <Dialog.Content className="fixed inset-x-0 top-0 z-50 border-b border-[var(--color-border)] bg-[var(--color-surface)] p-4 shadow-lg md:hidden">
                <div className="mb-4 flex items-center justify-between gap-3">
                  <Dialog.Title className="font-display text-base font-bold text-[var(--color-ink)]">
                    {t("header.menuTitle")}
                  </Dialog.Title>
                  <Dialog.Close asChild>
                    <button
                      type="button"
                      aria-label={t("header.closeMenu")}
                      className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-[var(--radius-md)] border border-[var(--color-border)] text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)]"
                    >
                      <X className="h-5 w-5" />
                    </button>
                  </Dialog.Close>
                </div>

                <div className="flex flex-col gap-2">
                  <Link
                    href={`/${locale}/features` as Route}
                    onClick={() => setMenuOpen(false)}
                    className="inline-flex min-h-11 items-center rounded-[var(--radius-md)] px-3 text-sm font-medium text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)]"
                  >
                    {t("header.overview")}
                  </Link>
                  <Link
                    href={`/${locale}/pricing` as Route}
                    onClick={() => setMenuOpen(false)}
                    className="inline-flex min-h-11 items-center rounded-[var(--radius-md)] px-3 text-sm font-medium text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)]"
                  >
                    {t("header.pricing")}
                  </Link>
                  <button
                    type="button"
                    onClick={() => setTheme(isDark ? "light" : "dark")}
                    className="inline-flex min-h-11 items-center justify-between rounded-[var(--radius-md)] border border-[var(--color-border)] px-3 text-sm font-medium text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)]"
                  >
                    <span>{t("common.theme")}</span>
                    <span className="inline-flex items-center gap-1.5 text-xs text-[var(--color-ink-muted)]">
                      {isDark ? t("common.darkTheme") : t("common.lightTheme")}
                      {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                    </span>
                  </button>

                  {workspaceHref ? (
                    <Link
                      href={workspaceHref as Route}
                      onClick={() => setMenuOpen(false)}
                      className="mt-2 inline-flex min-h-11 items-center justify-center rounded-[var(--radius-md)] bg-[var(--color-accent)] px-4 text-sm font-medium text-[var(--color-accent-ink)]"
                    >
                      {t("header.returnToWorkspace")}
                    </Link>
                  ) : (
                    <div className="mt-2 grid grid-cols-1 gap-2">
                      <Link
                        href={`/${locale}/sign-in` as Route}
                        onClick={() => setMenuOpen(false)}
                        className="inline-flex min-h-11 items-center justify-center rounded-[var(--radius-md)] border border-[var(--color-border)] px-4 text-sm font-medium text-[var(--color-ink)]"
                      >
                        {t("header.signIn")}
                      </Link>
                      <Link
                        href={`/${locale}/sign-up` as Route}
                        onClick={() => setMenuOpen(false)}
                        className="inline-flex min-h-11 items-center justify-center rounded-[var(--radius-md)] bg-[var(--color-accent)] px-4 text-sm font-medium text-[var(--color-accent-ink)]"
                      >
                        {t("header.startFree")}
                      </Link>
                    </div>
                  )}
                </div>
              </Dialog.Content>
            </Dialog.Portal>
          </Dialog.Root>
        </div>
      </div>
    </header>
  );
}
