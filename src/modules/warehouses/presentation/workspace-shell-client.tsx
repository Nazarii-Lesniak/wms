"use client";

import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { useQueryClient } from "@tanstack/react-query";
import {
  Boxes,
  Building2,
  ChevronDown,
  ClipboardList,
  LogOut,
  Moon,
  Plus,
  Search,
  Settings,
  Shield,
  Sun,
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
  FREE_TIER_QUOTAS,
  getVisibleCommandPaletteItems,
  getVisibleNavigationGroups,
  type OperationalRole,
} from "../domain";
import { CreateWarehouseDialog } from "./create-warehouse-dialog";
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
  readonly activeWorkBanner: ActiveCartBannerItem | null;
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

export function WorkspaceShellClient({
  locale,
  userDisplayName,
  userUsername,
  warehouseId,
  warehouseName,
  isOwner,
  activeRole,
  switchableRoles,
  roleClamped,
  activeWorkBanner,
  accessibleWarehouses,
  ownedCustomWarehouseCount,
  children,
}: WorkspaceShellClientProps) {
  const t = useTranslations();
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const { resolvedTheme, setTheme } = useTheme();
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [sandboxLaunchPending, setSandboxLaunchPending] = useState(false);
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

  const existingSandbox = accessibleWarehouses.find((item) => item.isSandbox) ?? null;

  async function handleLaunchSandboxFromSwitcher() {
    if (sandboxLaunchPending) {
      return;
    }
    setErrorKey(null);
    setSandboxLaunchPending(true);
    try {
      const response = await fetch("/api/sandbox", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ locale }),
      });
      if (response.status === 200 || response.status === 201) {
        const data = (await response.json()) as { readonly redirectPath?: string };
        queryClient.clear();
        router.push(data.redirectPath ?? `/${locale}`);
        router.refresh();
        return;
      }
      if (response.status === 401) {
        router.push(`/${locale}/sign-in`);
        return;
      }
      setErrorKey("errors.reasons.sandbox_provision_failed");
    } catch {
      setErrorKey("errors.INTERNAL_ERROR");
    } finally {
      setSandboxLaunchPending(false);
    }
  }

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
        active: pathname === href,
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

  const sidebarHeader = (
    <div className="space-y-2">
      <div className="px-0.5">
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
          className="inline-flex min-h-11 items-center rounded-[var(--radius-md)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]"
        >
          <RackLoopLogo variant="static" size="sm" showWordmark />
        </Link>
      </div>
      <DropdownMenu.Root>
        <DropdownMenu.Trigger asChild>
          <button
            type="button"
            aria-label={t("shell.warehouseSwitcher")}
            className="flex min-h-11 w-full items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-2.5 py-2 text-left text-sm font-semibold text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)]"
          >
            <span className="flex min-w-0 items-center gap-2">
              <Building2 className="h-4 w-4 shrink-0 text-[var(--color-accent)]" />
              <span className="truncate">{warehouseName}</span>
            </span>
            <ChevronDown className="h-4 w-4 shrink-0 text-[var(--color-ink-muted)]" />
          </button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content
            align="start"
            sideOffset={6}
            className="z-50 w-64 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-1.5 shadow-lg"
          >
            {accessibleWarehouses.map((item) => (
              <DropdownMenu.Item key={item.id} asChild>
                <Link
                  href={`/${locale}/w/${item.id}`}
                  onClick={() => queryClient.clear()}
                  className={`flex min-h-10 items-center justify-between gap-2 rounded-[var(--radius-sm)] px-2.5 py-1.5 text-sm outline-none hover:bg-[var(--color-surface-muted)] ${
                    item.id === warehouseId
                      ? "bg-[var(--color-surface-muted)] font-semibold text-[var(--color-accent-text)]"
                      : "text-[var(--color-ink)]"
                  }`}
                >
                  <span className="truncate">{item.name}</span>
                  <span className="flex shrink-0 items-center gap-1 text-[10px] text-[var(--color-ink-muted)]">
                    {item.isSandbox ? t("sandbox.soloBadge") : null}
                    {item.isOwner ? t("common.ownerBadge") : null}
                  </span>
                </Link>
              </DropdownMenu.Item>
            ))}
            <DropdownMenu.Separator className="my-1 h-px bg-[var(--color-border)]" />
            {existingSandbox ? (
              <DropdownMenu.Item asChild>
                <Link
                  href={`/${locale}/w/${existingSandbox.id}`}
                  onClick={() => queryClient.clear()}
                  className="flex min-h-10 items-center gap-2 rounded-[var(--radius-sm)] px-2.5 py-1.5 text-sm font-medium text-[var(--color-ink)] outline-none hover:bg-[var(--color-surface-muted)]"
                >
                  <Building2 className="h-4 w-4 shrink-0 text-[var(--color-accent)]" />
                  <span>{t("sandbox.openExisting")}</span>
                </Link>
              </DropdownMenu.Item>
            ) : (
              <DropdownMenu.Item
                disabled={sandboxLaunchPending}
                onSelect={() => {
                  void handleLaunchSandboxFromSwitcher();
                }}
                className="flex min-h-10 cursor-pointer items-center gap-2 rounded-[var(--radius-sm)] px-2.5 py-1.5 text-sm font-medium text-[var(--color-accent-text)] outline-none hover:bg-[var(--color-surface-muted)] disabled:opacity-50"
              >
                <Plus className="h-4 w-4 shrink-0" />
                <span>
                  {sandboxLaunchPending ? t("sandbox.launching") : t("sandbox.launchCta")}
                </span>
              </DropdownMenu.Item>
            )}
            <DropdownMenu.Item
              onSelect={() => setCreateDialogOpen(true)}
              className="flex min-h-10 cursor-pointer items-center gap-2 rounded-[var(--radius-sm)] px-2.5 py-1.5 text-sm font-medium text-[var(--color-accent-text)] outline-none hover:bg-[var(--color-surface-muted)]"
            >
              <Plus className="h-4 w-4 shrink-0" />
              <span>{t("shell.createWarehouseAction")}</span>
            </DropdownMenu.Item>
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
    </div>
  );

  const sidebarFooter = (
    <div className="space-y-2">
      <div className="flex items-center gap-2 px-1">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--color-surface-muted)] text-xs font-semibold text-[var(--color-ink)]">
          <User className="h-4 w-4" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs font-semibold text-[var(--color-ink)]">
            {userDisplayName}
          </p>
          <p className="truncate text-[11px] text-[var(--color-ink-muted)]">@{userUsername}</p>
        </div>
      </div>
      <div className="flex flex-wrap gap-1.5">
        <Link
          href={`/${locale}/account`}
          className="inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--color-border)] px-2.5 text-xs font-medium text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)]"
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
          className="inline-flex min-h-10 items-center justify-center rounded-[var(--radius-md)] border border-[var(--color-border)] px-2.5 text-xs font-medium text-[var(--color-danger)] hover:bg-[var(--color-danger-surface)]"
        >
          <LogOut className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );

  const topBar = (
    <>
      <div className="flex items-center gap-2">
        <label htmlFor="role-switcher-select" className="sr-only">
          {t("shell.roleSwitcher")}
        </label>
        <select
          id="role-switcher-select"
          aria-label={t("shell.roleSwitcher")}
          value={activeRole}
          disabled={isPending}
          onChange={(event) => handleRoleSwitch(event.target.value as OperationalRole)}
          className="min-h-11 max-w-[190px] rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-2.5 text-xs font-medium text-[var(--color-ink)] sm:max-w-xs sm:text-sm"
        >
          {switchableRoles.map((role) => (
            <option key={role} value={role}>
              {t(`roles.${role}`)}
            </option>
          ))}
        </select>
        {isOwner ? (
          <span className="hidden sm:inline-flex">
            <StatusBadge variant="info">{t("common.ownerBadge")}</StatusBadge>
          </span>
        ) : null}
      </div>

      <div className="flex items-center gap-1.5">
        <button
          ref={paletteTriggerRef}
          type="button"
          onClick={() => {
            setOpenedFromDrawer(false);
            setPaletteOpen(true);
          }}
          aria-label={t("commandPalette.triggerLabel")}
          className="inline-flex min-h-11 items-center gap-2 rounded-[var(--radius-md)] border border-[var(--color-border)] px-3 text-xs font-medium text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)]"
        >
          <Search className="h-4 w-4 shrink-0 text-[var(--color-ink-muted)]" />
          <span className="hidden md:inline">{t("commandPalette.triggerLabel")}</span>
          <kbd className="hidden rounded bg-[var(--color-surface-muted)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--color-ink-muted)] lg:inline">
            {t("commandPalette.triggerShortcut")}
          </kbd>
        </button>
        <button
          type="button"
          aria-label={t("common.theme")}
          onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
          className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-[var(--radius-md)] border border-[var(--color-border)] text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)]"
        >
          {resolvedTheme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </button>
        <Link
          href={otherLocalePath}
          aria-label={t("common.language")}
          className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-[var(--radius-md)] border border-[var(--color-border)] px-2.5 text-xs font-semibold text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)]"
        >
          {otherLocale.toUpperCase()}
        </Link>
      </div>
    </>
  );

  const bannerSlot = (
    <div className="space-y-2">
      {errorKey ? <ErrorAlert variant="error" message={t(errorKey)} /> : null}
      <ActiveCartBanner
        banner={activeWorkBanner}
        title={t("shell.activeCartBannerTitle")}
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
        topBar={topBar}
        bannerSlot={errorKey || activeWorkBanner ? bannerSlot : undefined}
        collapseLabel={t("shell.collapseSidebar")}
        expandLabel={t("shell.expandSidebar")}
        openMenuLabel={t("shell.openMenu")}
        closeMenuLabel={t("common.close")}
        navAriaLabel={t("shell.navAriaLabel")}
        railAriaLabel={t("shell.railAriaLabel")}
        resizeAriaLabel={t("shell.resizeAriaLabel")}
        collapsedSidebarBrand={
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
            className="flex min-h-11 w-full items-center gap-2 rounded-[var(--radius-md)] border border-[var(--color-border)] px-3 text-sm font-medium text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)]"
          >
            <Search className="h-4 w-4 shrink-0 text-[var(--color-ink-muted)]" />
            <span>{t("commandPalette.triggerLabel")}</span>
          </button>
        }
        renderLink={(item, onNavigate) => (
          <Link
            href={item.href}
            onClick={onNavigate}
            className={`flex min-h-10 items-center justify-between gap-2 rounded-[var(--radius-md)] px-2.5 py-2 text-sm transition-colors ${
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

      <CreateWarehouseDialog
        open={createDialogOpen}
        onOpenChange={setCreateDialogOpen}
        locale={locale}
        capReached={ownedCustomWarehouseCount >= FREE_TIER_QUOTAS.maxOwnedCustomWarehouses}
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
