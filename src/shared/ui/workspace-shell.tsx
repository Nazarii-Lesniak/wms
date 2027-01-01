"use client";

import * as Dialog from "@radix-ui/react-dialog";
import * as Popover from "@radix-ui/react-popover";
import { ChevronDown, ChevronRight, Menu, PanelLeftClose, PanelLeftOpen, X } from "lucide-react";
import { type ReactNode, type RefObject, useCallback, useEffect, useRef, useState } from "react";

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
  readonly collapsedSidebarFooter?: ReactNode;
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
const DEFAULT_SIDEBAR_WIDTH = 260;
const SIDEBAR_STORAGE_KEY = "rackloop.sidebar.v1";

interface PersistedSidebarState {
  readonly collapsed?: boolean;
  readonly width?: number;
  readonly expandedGroups?: Record<string, boolean>;
}

function findActiveGroupKeys(navGroups: readonly ShellNavGroup[]): readonly string[] {
  return navGroups
    .filter((group) => group.items.some((item) => item.active))
    .map((group) => group.key);
}

export function buildInitialExpandedGroups(
  navGroups: readonly ShellNavGroup[],
): Record<string, boolean> {
  const activeKeys = new Set(findActiveGroupKeys(navGroups));
  return Object.fromEntries(navGroups.map((group) => [group.key, activeKeys.has(group.key)]));
}

export function WorkspaceShell({
  navGroups,
  sidebarHeader,
  sidebarFooter,
  collapsedSidebarFooter,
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
  const [sidebarWidth, setSidebarWidth] = useState(DEFAULT_SIDEBAR_WIDTH);
  const [hydrated, setHydrated] = useState(false);
  const [openPopoverKey, setOpenPopoverKey] = useState<string | null>(null);
  const [internalMobileOpen, setInternalMobileOpen] = useState(false);
  const mobileOpen = controlledMobileOpen ?? internalMobileOpen;
  const setMobileOpen = onMobileOpenChange ?? setInternalMobileOpen;
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>(() =>
    buildInitialExpandedGroups(navGroups),
  );

  const navScrollRef = useRef<HTMLElement | null>(null);
  const [scrollFades, setScrollFades] = useState({ top: false, bottom: false });

  const updateScrollFades = useCallback(() => {
    const el = navScrollRef.current;
    if (!el) {
      setScrollFades({ top: false, bottom: false });
      return;
    }
    const top = el.scrollTop > 2;
    const bottom = el.scrollTop + el.clientHeight < el.scrollHeight - 2;
    setScrollFades((prev) => (prev.top === top && prev.bottom === bottom ? prev : { top, bottom }));
  }, []);

  const initialNavGroupsRef = useRef(navGroups);

  // SSR-safe hydration from localStorage while keeping the active route's parent group expanded.
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(SIDEBAR_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as PersistedSidebarState;
        if (typeof parsed.collapsed === "boolean") {
          setCollapsed(parsed.collapsed);
        }
        if (
          typeof parsed.width === "number" &&
          parsed.width >= MIN_SIDEBAR_WIDTH &&
          parsed.width <= MAX_SIDEBAR_WIDTH
        ) {
          setSidebarWidth(parsed.width);
        }
        if (parsed.expandedGroups && typeof parsed.expandedGroups === "object") {
          const activeKeys = findActiveGroupKeys(initialNavGroupsRef.current);
          const merged: Record<string, boolean> = { ...parsed.expandedGroups };
          for (const key of activeKeys) {
            merged[key] = true;
          }
          setExpandedGroups(merged);
        }
      }
    } catch {
      // Ignore storage errors (e.g. private browsing restrictions).
    }
    setHydrated(true);
  }, []);

  // Ensure direct navigation into a route always expands its parent group without clobbering others.
  useEffect(() => {
    const activeKeys = findActiveGroupKeys(navGroups);
    if (activeKeys.length === 0) {
      return;
    }
    setExpandedGroups((previous) => {
      let changed = false;
      const next = { ...previous };
      for (const key of activeKeys) {
        if (!next[key]) {
          next[key] = true;
          changed = true;
        }
      }
      return changed ? next : previous;
    });
  }, [navGroups]);

  useEffect(() => {
    if (!hydrated) {
      return;
    }
    try {
      const payload: PersistedSidebarState = {
        collapsed,
        width: sidebarWidth,
        expandedGroups,
      };
      window.localStorage.setItem(SIDEBAR_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota errors.
    }
  }, [collapsed, sidebarWidth, expandedGroups, hydrated]);

  useEffect(() => {
    updateScrollFades();
    const el = navScrollRef.current;
    if (!el || typeof ResizeObserver === "undefined") {
      return;
    }
    const observer = new ResizeObserver(() => updateScrollFades());
    observer.observe(el);
    return () => observer.disconnect();
  }, [updateScrollFades]);

  function toggleGroup(groupKey: string) {
    setExpandedGroups((previous) => ({
      ...previous,
      [groupKey]: !(previous[groupKey] ?? false),
    }));
    requestAnimationFrame(() => updateScrollFades());
  }

  function startResize(startEvent: React.MouseEvent<HTMLButtonElement>) {
    startEvent.preventDefault();
    const startX = startEvent.clientX;
    const initialWidth = sidebarWidth;
    let didDrag = false;

    function handleMouseMove(moveEvent: MouseEvent) {
      const delta = moveEvent.clientX - startX;
      if (Math.abs(delta) > 4) {
        didDrag = true;
      }
      if (!didDrag) {
        return;
      }
      const nextWidth = Math.max(
        MIN_SIDEBAR_WIDTH,
        Math.min(MAX_SIDEBAR_WIDTH, initialWidth + delta),
      );
      setSidebarWidth(nextWidth);
    }

    function handleMouseUp() {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
      if (!didDrag) {
        setCollapsed(true);
      }
    }

    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", handleMouseUp);
  }

  function renderExpandedNav(onNavigate?: () => void, attachDesktopRef = false) {
    return (
      <div className="relative min-h-0 flex-1 overflow-hidden">
        {attachDesktopRef && scrollFades.top ? (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 z-10 h-5 bg-gradient-to-b from-[var(--color-surface-elevated)] to-transparent"
          />
        ) : null}
        <nav
          ref={attachDesktopRef ? navScrollRef : undefined}
          onScroll={attachDesktopRef ? updateScrollFades : undefined}
          aria-label={navAriaLabel}
          className="h-full space-y-2 overflow-y-auto px-2 py-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {navGroups.map((group) => {
            const isOpen = expandedGroups[group.key] ?? false;
            return (
              <div key={group.key} className="space-y-1">
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => toggleGroup(group.key)}
                  className="flex min-h-10 w-full items-center justify-between gap-2 rounded-[var(--radius-md)] px-2.5 py-1.5 text-xs font-semibold uppercase tracking-wide text-[var(--color-ink-muted)] transition-colors motion-reduce:transition-none hover:bg-[var(--color-surface-muted)] hover:text-[var(--color-ink)]"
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
        {attachDesktopRef && scrollFades.bottom ? (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-5 bg-gradient-to-t from-[var(--color-surface-elevated)] to-transparent"
          />
        ) : null}
      </div>
    );
  }

  function renderCollapsedRailNav() {
    return (
      <div className="relative min-h-0 flex-1 overflow-hidden">
        <nav
          ref={navScrollRef}
          onScroll={updateScrollFades}
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setCollapsed(false);
            }
          }}
          aria-label={railAriaLabel}
          className="flex h-full cursor-pointer flex-col items-center gap-2 overflow-y-auto py-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {navGroups.map((group) => (
            <Popover.Root
              key={group.key}
              open={openPopoverKey === group.key}
              onOpenChange={(nextOpen) => setOpenPopoverKey(nextOpen ? group.key : null)}
            >
              <Popover.Trigger asChild>
                <button
                  type="button"
                  aria-label={group.label}
                  title={group.label}
                  className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-[var(--radius-md)] text-[var(--color-ink-muted)] transition-colors motion-reduce:transition-none hover:bg-[var(--color-surface-muted)] hover:text-[var(--color-ink)]"
                >
                  {group.icon ?? (
                    <span className="text-xs font-bold">{group.label.slice(0, 2)}</span>
                  )}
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
                      <li key={item.key}>{renderLink(item, () => setOpenPopoverKey(null))}</li>
                    ))}
                  </ul>
                </Popover.Content>
              </Popover.Portal>
            </Popover.Root>
          ))}
          <button
            type="button"
            aria-label={expandLabel}
            onClick={() => setCollapsed(false)}
            className="w-full min-h-8 flex-1 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--color-accent)]"
          />
        </nav>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen w-full max-w-full overflow-x-clip bg-[var(--color-surface)] text-[var(--color-ink)] lg:h-screen lg:overflow-hidden">
      {/* Desktop sidebar (>= 1024px) */}
      <aside
        style={{ width: collapsed ? 68 : sidebarWidth }}
        className="relative hidden shrink-0 flex-col border-r border-[var(--color-border)] bg-[var(--color-surface-elevated)] lg:flex lg:h-full lg:overflow-hidden"
      >
        <div
          className={`flex shrink-0 border-b border-[var(--color-border)] px-3 py-2 lg:h-16 ${
            collapsed ? "items-center justify-center" : "items-center justify-between gap-2"
          }`}
        >
          {collapsed ? (
            <button
              type="button"
              onClick={() => setCollapsed(false)}
              aria-label={expandLabel}
              title={expandLabel}
              className="group relative inline-flex min-h-11 min-w-11 items-center justify-center rounded-[var(--radius-md)] transition-colors motion-reduce:transition-none hover:bg-[var(--color-surface-muted)]"
            >
              <span className="transition-opacity motion-reduce:transition-none group-hover:opacity-0 group-focus-visible:opacity-0">
                {collapsedSidebarBrand ?? <PanelLeftOpen className="h-4 w-4" />}
              </span>
              <span className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-0 transition-opacity motion-reduce:transition-none group-hover:opacity-100 group-focus-visible:opacity-100">
                <PanelLeftOpen className="h-4 w-4 text-[var(--color-ink)]" />
              </span>
            </button>
          ) : (
            <>
              <div className="min-w-0 flex-1">{sidebarHeader}</div>
              <button
                type="button"
                onClick={() => setCollapsed(true)}
                aria-label={collapseLabel}
                title={collapseLabel}
                className="inline-flex min-h-10 min-w-10 shrink-0 items-center justify-center rounded-[var(--radius-md)] text-[var(--color-ink-muted)] transition-colors motion-reduce:transition-none hover:bg-[var(--color-surface-muted)] hover:text-[var(--color-ink)]"
              >
                <PanelLeftClose className="h-4 w-4" />
              </button>
            </>
          )}
        </div>

        {collapsed ? renderCollapsedRailNav() : renderExpandedNav(undefined, true)}

        <div className="shrink-0 border-t border-[var(--color-border)] p-3">
          {collapsed && collapsedSidebarFooter ? collapsedSidebarFooter : sidebarFooter}
        </div>

        {!collapsed ? (
          <button
            type="button"
            aria-label={resizeAriaLabel}
            onMouseDown={startResize}
            className="absolute top-0 right-0 h-full w-1.5 cursor-col-resize bg-transparent transition-colors motion-reduce:transition-none hover:bg-[var(--color-accent)]/30"
          />
        ) : null}
      </aside>

      {/* Mobile / tablet drawer (< 1024px) */}
      <Dialog.Root open={mobileOpen} onOpenChange={setMobileOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-40 bg-black/50 lg:hidden" />
          <Dialog.Content className="fixed inset-y-0 left-0 z-50 flex w-[min(20rem,88vw)] flex-col border-r border-[var(--color-border)] bg-[var(--color-surface-elevated)] shadow-xl focus:outline-none lg:hidden">
            <Dialog.Title className="sr-only">{openMenuLabel}</Dialog.Title>
            <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--color-border)] p-3">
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
            {renderExpandedNav(() => setMobileOpen(false), false)}
            {drawerActionSlot ? (
              <div className="shrink-0 border-t border-[var(--color-border)] px-3 py-2">
                {drawerActionSlot}
              </div>
            ) : null}
            <div className="shrink-0 border-t border-[var(--color-border)] p-3">
              {sidebarFooter}
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {/* Main workspace column */}
      <div className="flex min-w-0 flex-1 flex-col lg:h-full lg:overflow-hidden">
        <header className="sticky top-0 z-30 flex min-h-16 shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--color-border)] bg-[var(--color-surface-elevated)] px-3 py-2 sm:px-4 lg:h-16 lg:flex-nowrap">
          <div className="flex min-w-0 items-center gap-2">
            <button
              ref={mobileMenuButtonRef}
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label={openMenuLabel}
              className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-[var(--radius-md)] border border-[var(--color-border)] text-[var(--color-ink)] transition-colors motion-reduce:transition-none hover:bg-[var(--color-surface-muted)] lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            {mobileHeaderBrand ? <div className="lg:hidden">{mobileHeaderBrand}</div> : null}
          </div>
          <div className="flex min-w-0 flex-1 flex-wrap items-center justify-end gap-2">
            {topBar}
          </div>
        </header>

        {bannerSlot ? <div className="shrink-0 px-4 pt-3">{bannerSlot}</div> : null}

        <main className="min-w-0 flex-1 p-4 sm:p-6 lg:overflow-y-auto">{children}</main>
      </div>
    </div>
  );
}
