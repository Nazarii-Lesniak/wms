"use client";

import * as Dialog from "@radix-ui/react-dialog";
import * as Popover from "@radix-ui/react-popover";
import { ChevronDown, ChevronRight, Menu, PanelLeftClose, PanelLeftOpen, X } from "lucide-react";
import { type ReactNode, type RefObject, useState } from "react";

export interface ShellNavItem {
  readonly key: string;
  readonly label: string;
  readonly href: string;
  readonly badge?: string;
  readonly active?: boolean;
}

export interface ShellNavGroup {
  readonly key: string;
  readonly label: string;
  readonly icon?: ReactNode;
  readonly items: readonly ShellNavItem[];
}

export interface WorkspaceShellProps {
  readonly navGroups: readonly ShellNavGroup[];
  readonly sidebarHeader: ReactNode;
  readonly sidebarFooter: ReactNode;
  readonly topBar: ReactNode;
  readonly bannerSlot?: ReactNode;
  readonly collapseLabel: string;
  readonly expandLabel: string;
  readonly openMenuLabel: string;
  readonly closeMenuLabel: string;
  readonly navAriaLabel?: string;
  readonly railAriaLabel?: string;
  readonly resizeAriaLabel?: string;
  readonly collapsedSidebarBrand?: ReactNode;
  readonly mobileHeaderBrand?: ReactNode;
  readonly mobileOpen?: boolean;
  readonly onMobileOpenChange?: (open: boolean) => void;
  readonly mobileMenuButtonRef?: RefObject<HTMLButtonElement | null>;
  readonly drawerActionSlot?: ReactNode;
  readonly renderLink: (item: ShellNavItem, onNavigate?: () => void) => ReactNode;
  readonly children: ReactNode;
}

const MIN_SIDEBAR_WIDTH = 220;
const MAX_SIDEBAR_WIDTH = 340;

export function WorkspaceShell({
  navGroups,
  sidebarHeader,
  sidebarFooter,
  topBar,
  bannerSlot,
  collapseLabel,
  expandLabel,
  openMenuLabel,
  closeMenuLabel,
  navAriaLabel = "Workspace navigation",
  railAriaLabel = "Workspace icon rail navigation",
  resizeAriaLabel = "Resize sidebar",
  collapsedSidebarBrand,
  mobileHeaderBrand,
  mobileOpen: controlledMobileOpen,
  onMobileOpenChange,
  mobileMenuButtonRef,
  drawerActionSlot,
  renderLink,
  children,
}: WorkspaceShellProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [sidebarWidth, setSidebarWidth] = useState(260);
  const [internalMobileOpen, setInternalMobileOpen] = useState(false);
  const mobileOpen = controlledMobileOpen ?? internalMobileOpen;
  const setMobileOpen = onMobileOpenChange ?? setInternalMobileOpen;
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(navGroups.map((group) => [group.key, true])),
  );

  function toggleGroup(groupKey: string) {
    setExpandedGroups((previous) => ({
      ...previous,
      [groupKey]: !(previous[groupKey] ?? true),
    }));
  }

  function startResize(startEvent: React.MouseEvent<HTMLButtonElement>) {
    startEvent.preventDefault();
    const startX = startEvent.clientX;
    const initialWidth = sidebarWidth;

    function handleMouseMove(moveEvent: MouseEvent) {
      const nextWidth = Math.max(
        MIN_SIDEBAR_WIDTH,
        Math.min(MAX_SIDEBAR_WIDTH, initialWidth + (moveEvent.clientX - startX)),
      );
      setSidebarWidth(nextWidth);
    }

    function handleMouseUp() {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
    }

    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", handleMouseUp);
  }

  function renderExpandedNav(onNavigate?: () => void) {
    return (
      <nav aria-label={navAriaLabel} className="flex-1 space-y-2 overflow-y-auto px-2 py-3">
        {navGroups.map((group) => {
          const isOpen = expandedGroups[group.key] ?? true;
          return (
            <div key={group.key} className="space-y-1">
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => toggleGroup(group.key)}
                className="flex min-h-10 w-full items-center justify-between gap-2 rounded-[var(--radius-md)] px-2.5 py-1.5 text-xs font-semibold uppercase tracking-wide text-[var(--color-ink-muted)] hover:bg-[var(--color-surface-muted)] hover:text-[var(--color-ink)]"
              >
                <span className="truncate">{group.label}</span>
                {isOpen ? (
                  <ChevronDown className="h-3.5 w-3.5 shrink-0" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5 shrink-0" />
                )}
              </button>
              {isOpen ? (
                <ul className="space-y-0.5 pl-1">
                  {group.items.map((item) => (
                    <li key={item.key}>{renderLink(item, onNavigate)}</li>
                  ))}
                </ul>
              ) : null}
            </div>
          );
        })}
      </nav>
    );
  }

  function renderCollapsedRailNav() {
    return (
      <nav
        aria-label={railAriaLabel}
        className="flex flex-1 flex-col items-center gap-2 overflow-y-auto py-3"
      >
        {navGroups.map((group) => (
          <Popover.Root key={group.key}>
            <Popover.Trigger asChild>
              <button
                type="button"
                aria-label={group.label}
                title={group.label}
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-[var(--radius-md)] text-[var(--color-ink-muted)] hover:bg-[var(--color-surface-muted)] hover:text-[var(--color-ink)]"
              >
                {group.icon ?? <span className="text-xs font-bold">{group.label.slice(0, 2)}</span>}
              </button>
            </Popover.Trigger>
            <Popover.Portal>
              <Popover.Content
                side="right"
                align="start"
                sideOffset={8}
                className="z-50 w-56 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-2 shadow-lg"
              >
                <p className="px-2 py-1 text-xs font-semibold uppercase tracking-wide text-[var(--color-ink-muted)]">
                  {group.label}
                </p>
                <ul className="mt-1 space-y-0.5">
                  {group.items.map((item) => (
                    <li key={item.key}>{renderLink(item)}</li>
                  ))}
                </ul>
              </Popover.Content>
            </Popover.Portal>
          </Popover.Root>
        ))}
      </nav>
    );
  }

  return (
    <div className="flex min-h-screen w-full max-w-full overflow-x-clip bg-[var(--color-surface)] text-[var(--color-ink)]">
      {/* Desktop sidebar (>= 1024px) */}
      <aside
        style={{ width: collapsed ? 68 : sidebarWidth }}
        className="relative hidden shrink-0 flex-col border-r border-[var(--color-border)] bg-[var(--color-surface-elevated)] lg:flex"
      >
        <div
          className={`flex border-b border-[var(--color-border)] p-3 ${
            collapsed ? "flex-col items-center gap-2" : "items-center justify-between gap-2"
          }`}
        >
          {collapsed ? (
            collapsedSidebarBrand ? (
              <div>{collapsedSidebarBrand}</div>
            ) : null
          ) : (
            <div className="min-w-0 flex-1">{sidebarHeader}</div>
          )}
          <button
            type="button"
            onClick={() => setCollapsed((previous) => !previous)}
            aria-label={collapsed ? expandLabel : collapseLabel}
            className="inline-flex min-h-10 min-w-10 shrink-0 items-center justify-center rounded-[var(--radius-md)] text-[var(--color-ink-muted)] hover:bg-[var(--color-surface-muted)] hover:text-[var(--color-ink)]"
          >
            {collapsed ? (
              <PanelLeftOpen className="h-4 w-4" />
            ) : (
              <PanelLeftClose className="h-4 w-4" />
            )}
          </button>
        </div>

        {collapsed ? renderCollapsedRailNav() : renderExpandedNav()}

        <div className="border-t border-[var(--color-border)] p-3">{sidebarFooter}</div>

        {!collapsed ? (
          <button
            type="button"
            aria-label={resizeAriaLabel}
            onMouseDown={startResize}
            className="absolute top-0 right-0 h-full w-1.5 cursor-col-resize bg-transparent hover:bg-[var(--color-accent)]/30"
          />
        ) : null}
      </aside>

      {/* Mobile / tablet drawer (< 1024px) */}
      <Dialog.Root open={mobileOpen} onOpenChange={setMobileOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-40 bg-black/50 lg:hidden" />
          <Dialog.Content className="fixed inset-y-0 left-0 z-50 flex w-[min(20rem,88vw)] flex-col border-r border-[var(--color-border)] bg-[var(--color-surface-elevated)] shadow-xl focus:outline-none lg:hidden">
            <Dialog.Title className="sr-only">{openMenuLabel}</Dialog.Title>
            <div className="flex items-center justify-between gap-2 border-b border-[var(--color-border)] p-3">
              <div className="min-w-0 flex-1">{sidebarHeader}</div>
              <Dialog.Close asChild>
                <button
                  type="button"
                  aria-label={closeMenuLabel}
                  className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-[var(--radius-md)] text-[var(--color-ink-muted)] hover:bg-[var(--color-surface-muted)]"
                >
                  <X className="h-5 w-5" />
                </button>
              </Dialog.Close>
            </div>
            {renderExpandedNav(() => setMobileOpen(false))}
            {drawerActionSlot ? (
              <div className="border-t border-[var(--color-border)] px-3 py-2">
                {drawerActionSlot}
              </div>
            ) : null}
            <div className="border-t border-[var(--color-border)] p-3">{sidebarFooter}</div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {/* Main workspace column */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex min-h-14 flex-wrap items-center justify-between gap-2 border-b border-[var(--color-border)] bg-[var(--color-surface-elevated)] px-3 py-2 sm:px-4">
          <div className="flex min-w-0 items-center gap-2">
            <button
              ref={mobileMenuButtonRef}
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label={openMenuLabel}
              className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-[var(--radius-md)] border border-[var(--color-border)] text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)] lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            {mobileHeaderBrand ? <div className="lg:hidden">{mobileHeaderBrand}</div> : null}
          </div>
          <div className="flex min-w-0 flex-1 flex-wrap items-center justify-end gap-2">
            {topBar}
          </div>
        </header>

        {bannerSlot ? <div className="px-4 pt-3">{bannerSlot}</div> : null}

        <main className="min-w-0 flex-1 p-4 sm:p-6">{children}</main>
      </div>
    </div>
  );
}
