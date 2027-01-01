"use client";

import { useQueryClient } from "@tanstack/react-query";
import {
  Boxes,
  ClipboardList,
  LogOut,
  Search,
  Settings,
  Shield,
  User,
  Warehouse,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useTheme } from "next-themes";
import {
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react";
import {
  ActiveCartBanner,
  type ActiveCartBannerItem,
  CommandPalette,
  type CommandPaletteEntry,
  ErrorAlert,
  handleLogoLinkClick,
  RackLoopLogo,
  type ShellNavGroup,
  StatusBadge,
  shouldIgnorePaletteShortcut,
  Toast,
  WorkspaceShell,
} from "@/shared/ui";
import {
  type ActiveWorkItem,
  getVisibleCommandPaletteItems,
  getVisibleNavigationGroups,
  type OperationalRole,
} from "../domain";
import { resolveWorkspaceNoticeKey } from "./error-mapping";
import { signOutFromShellAction, switchActiveRoleAction } from "./shell-actions";

export interface ShellWarehouseOption {
  readonly id: string;
  readonly name: string;
  readonly isOwner: boolean;
  readonly isSandbox?: boolean;
}

export interface WorkspaceShellClientProps {
  readonly locale: string;
  readonly userDisplayName: string;
  readonly userUsername: string;
  readonly warehouseId: string;
  readonly warehouseName: string;
  readonly isOwner: boolean;
  readonly activeRole: OperationalRole;
  readonly switchableRoles: readonly OperationalRole[];
  readonly roleClamped: boolean;
  readonly activeWorkBanner: readonly ActiveWorkItem[];
  readonly accessibleWarehouses: readonly ShellWarehouseOption[];
  readonly ownedCustomWarehouseCount: number;
  readonly children: ReactNode;
}

const GROUP_ICONS: Readonly<Record<string, ReactNode>> = {
  workspace: <Warehouse className="h-4 w-4" />,
  operations: <ClipboardList className="h-4 w-4" />,
  inventory: <Boxes className="h-4 w-4" />,
  administration: <Shield className="h-4 w-4" />,
};

export function isNavItemActive(pathname: string, href: string, segment: string): boolean {
  const baseHref = href.split("?")[0] ?? href;
  if (pathname === baseHref) {
    return true;
  }
  return segment !== "" && pathname.startsWith(`${baseHref}/`);
}

export function WorkspaceShellClient({
  locale,
  userDisplayName,
  warehouseId,
  warehouseName,
  isOwner,
  activeRole,
  switchableRoles,
  roleClamped,
  activeWorkBanner,
  children,
}: WorkspaceShellClientProps) {
  const t = useTranslations();
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const { setTheme } = useTheme();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [openedFromDrawer, setOpenedFromDrawer] = useState(false);
  const paletteTriggerRef = useRef<HTMLButtonElement>(null);
  const mobileMenuButtonRef = useRef<HTMLButtonElement>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(
    roleClamped ? t("shell.roleClampedNotice") : null,
  );
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const noticeParam = searchParams.get("notice");
  useEffect(() => {
    if (roleClamped) {
      setToastMessage(t("shell.roleClampedNotice"));
    }
  }, [roleClamped, t]);

  useEffect(() => {
    const noticeKey = resolveWorkspaceNoticeKey(noticeParam);
    if (noticeKey) {
      setToastMessage(t(noticeKey));
    }
  }, [noticeParam, t]);

  const otherLocale = locale === "uk" ? "en" : "uk";
  const querySuffix = searchParams.toString();
  const baseOtherLocalePath = pathname.replace(new RegExp(`^/${locale}(?=/|$)`), `/${otherLocale}`);
  const otherLocalePath = querySuffix
    ? `${baseOtherLocalePath}?${querySuffix}`
    : baseOtherLocalePath;

  const visibleGroups = getVisibleNavigationGroups(activeRole);
  const navGroups: ShellNavGroup[] = visibleGroups.map((group) => ({
    key: group.key,
    label: t(group.messageKey),
    icon: GROUP_ICONS[group.key],
    items: group.items.map((item) => {
      const href = item.segment
        ? `/${locale}/w/${warehouseId}/${item.segment}`
        : `/${locale}/w/${warehouseId}`;
      return {
        key: item.key,
        label: t(item.messageKey),
        href,
        badge: item.availableInStep2 ? undefined : t("common.comingSoon"),
        active: isNavItemActive(pathname, href, item.segment),
      };
    }),
  }));

  useEffect(() => {
    function handleWindowKeyDown(event: KeyboardEvent) {
      const target = event.target instanceof HTMLElement ? event.target : null;
      const insideBarcodeInput = Boolean(target?.closest("[data-barcode-input]"));
      const otherDialogOpen = !paletteOpen && Boolean(document.querySelector('[role="dialog"]'));
      const ignored = shouldIgnorePaletteShortcut({
        code: event.code,
        ctrlKey: event.ctrlKey,
        metaKey: event.metaKey,
        altKey: event.altKey,
        paletteOpen,
        targetTagName: target?.tagName ?? "",
        targetIsContentEditable: target?.isContentEditable ?? false,
        targetRole: target?.getAttribute("role") ?? null,
        insideBarcodeInput,
        otherDialogOpen,
      });
      if (ignored) {
        return;
      }
      event.preventDefault();
      setOpenedFromDrawer(false);
      setPaletteOpen((previous) => !previous);
    }

    window.addEventListener("keydown", handleWindowKeyDown);
    return () => window.removeEventListener("keydown", handleWindowKeyDown);
  }, [paletteOpen]);

  const handleRoleSwitch = useCallback(
    (targetRole: OperationalRole) => {
      setErrorKey(null);
      queryClient.clear();
      startTransition(async () => {
        const result = await switchActiveRoleAction({
          locale,
          warehouseId,
          targetRole,
        });
        if (!result.ok && result.errorKey) {
          setErrorKey(result.errorKey);
          return;
        }
        router.refresh();
      });
    },
    [locale, queryClient, router, warehouseId],
  );

  const paletteEntries: readonly CommandPaletteEntry[] = useMemo(() => {
    const navItems: CommandPaletteEntry[] = getVisibleCommandPaletteItems(activeRole).map(
      (item) => {
        const href = item.segment
          ? `/${locale}/w/${warehouseId}/${item.segment}`
          : `/${locale}/w/${warehouseId}`;
        return {
          id: `nav:${item.key}`,
          group: "navigation",
          label: t(item.messageKey),
          keywords: item.aliasKey ? t(item.aliasKey) : undefined,
          href,
        };
      },
    );

    const quickActions: CommandPaletteEntry[] = [
      {
        id: "action:locale",
        group: "quickActions",
        label: t("commandPalette.actionSwitchLocale"),
        keywords: "language locale мова uk en",
        href: otherLocalePath,
      },
      {
        id: "action:light",
        group: "quickActions",
        label: t("commandPalette.actionLightTheme"),
        keywords: "light theme світла тема",
        onSelect: () => setTheme("light"),
      },
      {
        id: "action:dark",
        group: "quickActions",
        label: t("commandPalette.actionDarkTheme"),
        keywords: "dark theme темна тема",
        onSelect: () => setTheme("dark"),
      },
      {
        id: "action:features",
        group: "quickActions",
        label: t("commandPalette.actionFeatures"),
        keywords: "features overview огляд продукту",
        href: `/${locale}/features`,
      },
      {
        id: "action:pricing",
        group: "quickActions",
        label: t("commandPalette.actionPricing"),
        keywords: "pricing plans тарифи",
        href: `/${locale}/pricing`,
      },
    ];

    const roleSwitches: CommandPaletteEntry[] = switchableRoles
      .filter((role) => role !== activeRole)
      .map((role) => {
        const roleName = t(`roles.${role}`);
        return {
          id: `role:${role}`,
          group: "switchRole",
          label: t("commandPalette.switchToRole", { role: roleName }),
          keywords: `${roleName} ${role}`,
          onSelect: () => handleRoleSwitch(role),
        };
      });

    return [...navItems, ...quickActions, ...roleSwitches];
  }, [
    activeRole,
    handleRoleSwitch,
    locale,
    otherLocalePath,
    setTheme,
    switchableRoles,
    t,
    warehouseId,
  ]);

  function handleResumeActiveWork(banner: ActiveCartBannerItem) {
    setErrorKey(null);
    queryClient.clear();
    startTransition(async () => {
      const result = await switchActiveRoleAction({
        locale,
        warehouseId,
        targetRole: banner.owningRole as OperationalRole,
      });
      if (!result.ok) {
        if (result.errorKey) {
          setErrorKey(result.errorKey);
        }
        return;
      }
      const targetPath = banner.resumePath.startsWith(`/${locale}/`)
        ? banner.resumePath
        : `/${locale}${banner.resumePath}`;
      router.push(targetPath);
      router.refresh();
    });
  }

  const workspaceOverviewHref = `/${locale}/w/${warehouseId}`;
  const embeddedAccountHref = `/${locale}/w/${warehouseId}/account`;
  const footerContextBadge = isOwner ? t("common.ownerBadge") : t(`roles.${activeRole}`);

  const sidebarHeader = (
    <div className="min-w-0">
      <Link
        href={workspaceOverviewHref}
        onClick={(event) => {
          const handled = handleLogoLinkClick({
            event,
            currentPathname: pathname,
            targetHref: workspaceOverviewHref,
            onSamePage: () => setMobileDrawerOpen(false),
          });
          if (!handled) {
            setMobileDrawerOpen(false);
          }
        }}
        className="inline-flex min-h-10 items-center rounded-[var(--radius-md)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]"
      >
        <RackLoopLogo variant="static" size="sm" showWordmark />
      </Link>
    </div>
  );

  const sidebarFooter = (
    <div className="space-y-2">
      <div className="flex items-center gap-2.5 px-1">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--color-surface-muted)] text-xs font-semibold text-[var(--color-ink)]">
          <User className="h-4 w-4" />
        </div>
        <div className="min-w-0 flex-1 space-y-0.5">
          <p className="truncate text-xs font-semibold text-[var(--color-ink)]">
            {userDisplayName}
          </p>
          <div>
            <StatusBadge variant={isOwner ? "info" : "neutral"}>{footerContextBadge}</StatusBadge>
          </div>
        </div>
      </div>
      <div className="flex flex-wrap gap-1.5">
        <Link
          href={embeddedAccountHref}
          onClick={() => setMobileDrawerOpen(false)}
          className="inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--color-border)] px-2.5 text-xs font-medium text-[var(--color-ink)] transition-colors motion-reduce:transition-none hover:bg-[var(--color-surface-muted)]"
        >
          <Settings className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">{t("shell.accountSettings")}</span>
        </Link>
        <button
          type="button"
          onClick={() => {
            startTransition(async () => {
              await signOutFromShellAction(locale);
            });
          }}
          aria-label={t("shell.signOut")}
          title={t("shell.signOut")}
          className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-[var(--radius-md)] border border-[var(--color-border)] px-2.5 text-xs font-medium text-[var(--color-danger)] transition-colors motion-reduce:transition-none hover:bg-[var(--color-danger-surface)]"
        >
          <LogOut className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );

  const collapsedSidebarFooter = (
    <div className="flex flex-col items-center gap-2">
      <Link
        href={embeddedAccountHref}
        aria-label={t("shell.accountSettings")}
        title={t("shell.accountSettings")}
        className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-[var(--radius-md)] border border-[var(--color-border)] text-[var(--color-ink)] transition-colors motion-reduce:transition-none hover:bg-[var(--color-surface-muted)]"
      >
        <Settings className="h-4 w-4" />
      </Link>
      <button
        type="button"
        onClick={() => {
          startTransition(async () => {
            await signOutFromShellAction(locale);
          });
        }}
        aria-label={t("shell.signOut")}
        title={t("shell.signOut")}
        className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-[var(--radius-md)] border border-[var(--color-border)] text-[var(--color-danger)] transition-colors motion-reduce:transition-none hover:bg-[var(--color-danger-surface)]"
      >
        <LogOut className="h-4 w-4" />
      </button>
    </div>
  );

  const topBar = (
    <div className="flex w-full min-w-0 items-center justify-between gap-3">
      <div className="hidden min-w-0 max-w-[220px] items-center gap-1.5 text-sm md:flex lg:max-w-[260px]">
        <span className="shrink-0 text-xs font-medium text-[var(--color-ink-muted)]">
          {t("shell.warehousePrefix")}:
        </span>
        <span className="truncate font-semibold text-[var(--color-ink)]" title={warehouseName}>
          {warehouseName}
        </span>
      </div>

      <div className="flex min-w-0 flex-1 justify-center">
        <button
          ref={paletteTriggerRef}
          type="button"
          onClick={() => {
            setOpenedFromDrawer(false);
            setPaletteOpen(true);
          }}
          aria-label={t("commandPalette.triggerLabel")}
          className="inline-flex min-h-11 w-full max-w-md items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-3 text-xs font-medium text-[var(--color-ink-muted)] transition-colors motion-reduce:transition-none hover:bg-[var(--color-surface-muted)] hover:text-[var(--color-ink)]"
        >
          <span className="flex min-w-0 items-center gap-2">
            <Search className="h-4 w-4 shrink-0 text-[var(--color-ink-muted)]" />
            <span className="truncate">{t("commandPalette.triggerLabel")}</span>
          </span>
          <kbd className="hidden shrink-0 rounded bg-[var(--color-surface-muted)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--color-ink-muted)] sm:inline">
            {t("commandPalette.triggerShortcut")}
          </kbd>
        </button>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <label htmlFor="role-switcher-select" className="sr-only">
          {t("shell.roleSwitcher")}
        </label>
        <select
          id="role-switcher-select"
          aria-label={t("shell.roleSwitcher")}
          value={activeRole}
          disabled={isPending}
          onChange={(event) => handleRoleSwitch(event.target.value as OperationalRole)}
          className="min-h-11 max-w-[190px] truncate rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-2.5 text-xs font-medium text-[var(--color-ink)] transition-colors motion-reduce:transition-none hover:bg-[var(--color-surface-muted)] sm:max-w-[230px] sm:text-sm"
        >
          {switchableRoles.map((role) => (
            <option key={role} value={role}>
              {t(`roles.${role}`)}
            </option>
          ))}
        </select>
      </div>
    </div>
  );

  const localizedBannerItems: readonly ActiveCartBannerItem[] = activeWorkBanner.map((item) => {
    const roleLabel = t(`roles.${item.owningRole}`);
    let summary: string;
    switch (item.kind) {
      case "pick_task":
        summary = t("shell.activeWorkPickOrder", {
          order: item.orderNumber ?? item.shortId,
        });
        break;
      case "putback_task":
        summary = t("shell.activeWorkPutbackBin", {
          bin: item.binAddress ?? item.shortId,
        });
        break;
      case "putaway_task":
        summary = t("shell.activeWorkPutawayBin", {
          bin: item.binAddress ?? item.shortId,
        });
        break;
      case "recount_task":
        summary = t("shell.activeWorkRecountBin", {
          bin: item.binAddress ?? item.shortId,
        });
        break;
      case "virtual_cart":
        summary = t("shell.activeWorkVirtualCart");
        break;
    }

    return {
      kind: item.kind === "virtual_cart" ? "cart" : "task",
      owningRole: item.owningRole,
      roleLabel,
      summary,
      resumeLabel: t("shell.activeWorkSwitchTo", { role: roleLabel }),
      resumePath: item.resumePath,
    };
  });

  const bannerTitle =
    localizedBannerItems.length > 1
      ? t("shell.activeWorkBannerMultiTitle", { count: localizedBannerItems.length })
      : t("shell.activeCartBannerTitle");

  const bannerSlot = (
    <div className="space-y-2">
      {errorKey ? <ErrorAlert variant="error" message={t(errorKey)} /> : null}
      <ActiveCartBanner
        items={localizedBannerItems}
        title={bannerTitle}
        resumeLabel={t("shell.activeCartBannerResume")}
        pending={isPending}
        onResume={handleResumeActiveWork}
      />
    </div>
  );

  return (
    <>
      <WorkspaceShell
        navGroups={navGroups}
        sidebarHeader={sidebarHeader}
        sidebarFooter={sidebarFooter}
        collapsedSidebarFooter={collapsedSidebarFooter}
        topBar={topBar}
        bannerSlot={errorKey || activeWorkBanner.length > 0 ? bannerSlot : undefined}
        collapseLabel={t("shell.collapseSidebar")}
        expandLabel={t("shell.expandSidebar")}
        openMenuLabel={t("shell.openMenu")}
        closeMenuLabel={t("common.close")}
        navAriaLabel={t("shell.navAriaLabel")}
        railAriaLabel={t("shell.railAriaLabel")}
        resizeAriaLabel={t("shell.resizeAriaLabel")}
        collapsedSidebarBrand={<RackLoopLogo variant="static" size="sm" />}
        mobileHeaderBrand={
          <Link
            href={workspaceOverviewHref}
            onClick={(event) => {
              handleLogoLinkClick({
                event,
                currentPathname: pathname,
                targetHref: workspaceOverviewHref,
              });
            }}
            aria-label="RackLoop"
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-[var(--radius-md)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]"
          >
            <RackLoopLogo variant="static" size="sm" />
          </Link>
        }
        mobileOpen={mobileDrawerOpen}
        onMobileOpenChange={setMobileDrawerOpen}
        mobileMenuButtonRef={mobileMenuButtonRef}
        drawerActionSlot={
          <button
            type="button"
            onClick={() => {
              setMobileDrawerOpen(false);
              setOpenedFromDrawer(true);
              setPaletteOpen(true);
            }}
            className="flex min-h-11 w-full items-center gap-2 rounded-[var(--radius-md)] border border-[var(--color-border)] px-3 text-sm font-medium text-[var(--color-ink)] transition-colors motion-reduce:transition-none hover:bg-[var(--color-surface-muted)]"
          >
            <Search className="h-4 w-4 shrink-0 text-[var(--color-ink-muted)]" />
            <span>{t("commandPalette.triggerLabel")}</span>
          </button>
        }
        renderLink={(item, onNavigate) => (
          <Link
            href={item.href}
            onClick={onNavigate}
            className={`flex min-h-10 items-center justify-between gap-2 rounded-[var(--radius-md)] px-2.5 py-2 text-sm transition-colors motion-reduce:transition-none ${
              item.active
                ? "bg-[var(--color-nav-active-surface)] font-semibold text-[var(--color-nav-active-ink)]"
                : "text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)]"
            }`}
          >
            <span className="truncate">{item.label}</span>
            {item.badge ? (
              <span className="shrink-0 rounded-[var(--radius-sm)] bg-[var(--color-surface-muted)] px-1.5 py-0.5 text-[10px] text-[var(--color-ink-muted)]">
                {item.badge}
              </span>
            ) : null}
          </Link>
        )}
      >
        {children}
      </WorkspaceShell>

      <CommandPalette
        open={paletteOpen}
        onOpenChange={setPaletteOpen}
        entries={paletteEntries}
        activeRoleLabel={t(`roles.${activeRole}`)}
        title={t("commandPalette.dialogTitle")}
        searchPlaceholder={t("commandPalette.searchPlaceholder")}
        activeRolePrefix={t("commandPalette.activeRoleLabel")}
        groupLabels={{
          navigation: t("commandPalette.groupNavigation"),
          quickActions: t("commandPalette.groupQuickActions"),
          switchRole: t("commandPalette.groupSwitchRole"),
        }}
        emptyTitle={t("commandPalette.emptyTitle")}
        emptyDescription={t("commandPalette.emptyDescription")}
        footerHint={t("commandPalette.footerHint")}
        closeLabel={t("common.close")}
        returnFocusRef={openedFromDrawer ? mobileMenuButtonRef : paletteTriggerRef}
        onNavigate={(href) => router.push(href)}
      />

      <Toast
        message={toastMessage}
        variant="info"
        onDismiss={() => setToastMessage(null)}
        closeLabel={t("common.close")}
      />
    </>
  );
}
