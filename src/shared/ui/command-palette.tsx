"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { Search, X } from "lucide-react";
import { type RefObject, useEffect, useMemo, useRef, useState } from "react";
import { EmptyState } from "./empty-state";
import { StatusBadge } from "./status-badge";

export type CommandPaletteGroupKey = "navigation" | "quickActions" | "switchRole";

export interface CommandPaletteEntry {
  readonly id: string;
  readonly group: CommandPaletteGroupKey;
  readonly label: string;
  readonly keywords?: string;
  readonly href?: string;
  readonly onSelect?: () => void;
}

export interface PaletteShortcutCheckInput {
  readonly code: string;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly altKey: boolean;
  readonly paletteOpen: boolean;
  readonly targetTagName: string;
  readonly targetIsContentEditable: boolean;
  readonly targetRole: string | null;
  readonly insideBarcodeInput: boolean;
  readonly otherDialogOpen: boolean;
}

const IGNORED_TAGS = new Set(["INPUT", "TEXTAREA", "SELECT"]);

export function shouldIgnorePaletteShortcut(input: PaletteShortcutCheckInput): boolean {
  if (input.code !== "KeyK" || !(input.ctrlKey || input.metaKey) || input.altKey) {
    return true;
  }
  if (input.paletteOpen) {
    return false;
  }
  if (input.otherDialogOpen || input.insideBarcodeInput) {
    return true;
  }
  if (IGNORED_TAGS.has(input.targetTagName.toUpperCase())) {
    return true;
  }
  if (input.targetIsContentEditable || input.targetRole === "combobox") {
    return true;
  }
  return false;
}

export const COMMAND_PALETTE_GROUP_ORDER: readonly CommandPaletteGroupKey[] = [
  "navigation",
  "quickActions",
  "switchRole",
];

export function orderCommandPaletteEntries(
  entries: readonly CommandPaletteEntry[],
): readonly CommandPaletteEntry[] {
  return COMMAND_PALETTE_GROUP_ORDER.flatMap((groupKey) =>
    entries.filter((entry) => entry.group === groupKey),
  );
}

export function filterCommandPaletteEntries(
  entries: readonly CommandPaletteEntry[],
  rawQuery: string,
): readonly CommandPaletteEntry[] {
  const query = rawQuery.trim().toLowerCase();
  if (!query) {
    return entries;
  }
  return entries.filter((entry) => {
    const labelMatch = entry.label.toLowerCase().includes(query);
    const keywordMatch = entry.keywords ? entry.keywords.toLowerCase().includes(query) : false;
    return labelMatch || keywordMatch;
  });
}

export interface CommandPaletteProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly entries: readonly CommandPaletteEntry[];
  readonly activeRoleLabel: string;
  readonly title: string;
  readonly searchPlaceholder: string;
  readonly activeRolePrefix: string;
  readonly groupLabels: Record<CommandPaletteGroupKey, string>;
  readonly emptyTitle: string;
  readonly emptyDescription: string;
  readonly footerHint: string;
  readonly closeLabel: string;
  readonly returnFocusRef?: RefObject<HTMLElement | null>;
  readonly onNavigate: (href: string) => void;
}

export function CommandPalette({
  open,
  onOpenChange,
  entries,
  activeRoleLabel,
  title,
  searchPlaceholder,
  activeRolePrefix,
  groupLabels,
  emptyTitle,
  emptyDescription,
  footerHint,
  closeLabel,
  returnFocusRef,
  onNavigate,
}: CommandPaletteProps) {
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const itemRefs = useRef<Map<number, HTMLButtonElement>>(new Map());
  const skipFocusRestoreRef = useRef(false);

  const orderedFiltered = useMemo(
    () => orderCommandPaletteEntries(filterCommandPaletteEntries(entries, query)),
    [entries, query],
  );

  useEffect(() => {
    if (!open) {
      setQuery("");
      setActiveIndex(0);
      return;
    }
    setActiveIndex(0);
  }, [open]);

  useEffect(() => {
    if (!open) {
      return;
    }
    const target = itemRefs.current.get(activeIndex);
    if (target && typeof target.scrollIntoView === "function") {
      target.scrollIntoView({ block: "nearest" });
    }
  }, [activeIndex, open]);

  function closeWithFocusRestore(restoreFocus: boolean) {
    skipFocusRestoreRef.current = !restoreFocus;
    onOpenChange(false);
  }

  function executeEntry(entry: CommandPaletteEntry) {
    if (entry.href) {
      closeWithFocusRestore(false);
      onNavigate(entry.href);
      return;
    }
    closeWithFocusRestore(true);
    entry.onSelect?.();
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (orderedFiltered.length === 0) {
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((current) => (current + 1) % orderedFiltered.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((current) => (current - 1 + orderedFiltered.length) % orderedFiltered.length);
    } else if (event.key === "Enter") {
      const selected = orderedFiltered[activeIndex];
      if (selected) {
        event.preventDefault();
        executeEntry(selected);
      }
    }
  }

  let flatIndex = 0;

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) {
          closeWithFocusRestore(true);
        } else {
          onOpenChange(true);
        }
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50" />
        <Dialog.Content
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            inputRef.current?.focus();
          }}
          onCloseAutoFocus={(event) => {
            if (skipFocusRestoreRef.current) {
              skipFocusRestoreRef.current = false;
              return;
            }
            if (returnFocusRef?.current) {
              event.preventDefault();
              returnFocusRef.current.focus();
            }
          }}
          onKeyDown={handleKeyDown}
          className="fixed top-1/2 left-1/2 z-50 w-[calc(100%-1.5rem)] max-w-xl -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] shadow-2xl focus:outline-none"
        >
          <Dialog.Title className="sr-only">{title}</Dialog.Title>

          <div className="flex items-center gap-2 border-b border-[var(--color-border)] px-3 py-2.5">
            <Search className="h-4 w-4 shrink-0 text-[var(--color-ink-muted)]" />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setActiveIndex(0);
              }}
              placeholder={searchPlaceholder}
              aria-label={searchPlaceholder}
              className="min-h-11 w-full bg-transparent text-sm text-[var(--color-ink)] placeholder:text-[var(--color-ink-muted)] focus:outline-none"
            />
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label={closeLabel}
                className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-[var(--radius-md)] text-[var(--color-ink-muted)] hover:bg-[var(--color-surface-muted)] hover:text-[var(--color-ink)]"
              >
                <X className="h-4 w-4" />
              </button>
            </Dialog.Close>
          </div>

          <div className="flex items-center gap-2 border-b border-[var(--color-border)] bg-[var(--color-surface-muted)] px-3 py-2 text-xs text-[var(--color-ink-muted)]">
            <span>{activeRolePrefix}:</span>
            <StatusBadge variant="info">{activeRoleLabel}</StatusBadge>
          </div>

          <div className="max-h-[55vh] overflow-y-auto p-2">
            {orderedFiltered.length === 0 ? (
              <EmptyState title={emptyTitle} description={emptyDescription} />
            ) : (
              <div className="space-y-3">
                {COMMAND_PALETTE_GROUP_ORDER.map((groupKey) => {
                  const groupItems = orderedFiltered.filter((entry) => entry.group === groupKey);
                  if (groupItems.length === 0) {
                    return null;
                  }
                  return (
                    <div key={groupKey}>
                      <div className="px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide text-[var(--color-ink-muted)]">
                        {groupLabels[groupKey]}
                      </div>
                      <ul className="space-y-0.5">
                        {groupItems.map((entry) => {
                          const currentIndex = flatIndex;
                          flatIndex += 1;
                          const isSelected = currentIndex === activeIndex;
                          return (
                            <li key={entry.id}>
                              <button
                                ref={(node) => {
                                  if (node) {
                                    itemRefs.current.set(currentIndex, node);
                                  } else {
                                    itemRefs.current.delete(currentIndex);
                                  }
                                }}
                                type="button"
                                onMouseEnter={() => setActiveIndex(currentIndex)}
                                onClick={() => executeEntry(entry)}
                                className={`flex min-h-11 w-full items-center justify-between rounded-[var(--radius-md)] px-3 py-2 text-left text-sm transition-colors motion-reduce:transition-none ${
                                  isSelected
                                    ? "bg-[var(--color-nav-active-surface)] font-semibold text-[var(--color-nav-active-ink)]"
                                    : "text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)]"
                                }`}
                              >
                                <span className="truncate">{entry.label}</span>
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="border-t border-[var(--color-border)] bg-[var(--color-surface-muted)] px-3 py-2 text-xs text-[var(--color-ink-muted)]">
            {footerHint}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
