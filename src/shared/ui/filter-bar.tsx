"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { Search, SlidersHorizontal, X } from "lucide-react";
import { type ReactNode, useState } from "react";
import { Button } from "./button";

export interface FilterBarProps {
  readonly searchValue: string;
  readonly searchPlaceholder: string;
  readonly searchAriaLabel: string;
  readonly onSearchChange: (nextValue: string) => void;
  readonly filters: ReactNode;
  readonly filtersLabel: string;
  readonly closeFiltersLabel?: string;
  readonly activeFilterCount: number;
  readonly resetLabel: string;
  readonly onReset: () => void;
}

export function FilterBar({
  searchValue,
  searchPlaceholder,
  searchAriaLabel,
  onSearchChange,
  filters,
  filtersLabel,
  closeFiltersLabel = "Apply",
  activeFilterCount,
  resetLabel,
  onReset,
}: FilterBarProps) {
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  return (
    <div className="space-y-3 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-3">
      <div className="flex flex-col gap-2 md:flex-row md:items-center">
        <div className="relative flex-1">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--color-ink-muted)]"
          />
          <input
            type="search"
            value={searchValue}
            onChange={(event) => onSearchChange(event.target.value)}
            placeholder={searchPlaceholder}
            aria-label={searchAriaLabel}
            className="min-h-11 w-full rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] pr-3 pl-9 text-sm text-[var(--color-ink)] placeholder:text-[var(--color-ink-muted)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--color-accent)]"
          />
        </div>

        <div className="flex items-center gap-2 md:hidden">
          <Dialog.Root open={mobileDrawerOpen} onOpenChange={setMobileDrawerOpen}>
            <Dialog.Trigger asChild>
              <Button type="button" variant="secondary" className="flex-1">
                <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
                <span>
                  {activeFilterCount > 0 ? `${filtersLabel} (${activeFilterCount})` : filtersLabel}
                </span>
              </Button>
            </Dialog.Trigger>
            <Dialog.Portal>
              <Dialog.Overlay className="fixed inset-0 z-40 bg-black/50 backdrop-blur-[1px]" />
              <Dialog.Content className="fixed right-0 bottom-0 left-0 z-50 flex max-h-[85vh] flex-col rounded-t-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-5 shadow-xl focus:outline-none">
                <div className="mb-4 flex items-center justify-between">
                  <Dialog.Title className="text-base font-semibold text-[var(--color-ink)]">
                    {filtersLabel}
                  </Dialog.Title>
                  <Dialog.Close asChild>
                    <button
                      type="button"
                      aria-label={closeFiltersLabel}
                      className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-[var(--radius-sm)] text-[var(--color-ink-muted)] hover:bg-[var(--color-surface-muted)]"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </Dialog.Close>
                </div>
                <div className="min-h-0 flex-1 space-y-3 overflow-y-auto">{filters}</div>
                <div className="mt-4 flex gap-2 border-t border-[var(--color-border)] pt-4">
                  <Button
                    type="button"
                    variant="secondary"
                    className="flex-1"
                    onClick={() => {
                      onReset();
                      setMobileDrawerOpen(false);
                    }}
                  >
                    {resetLabel}
                  </Button>
                  <Button
                    type="button"
                    variant="primary"
                    className="flex-1"
                    onClick={() => setMobileDrawerOpen(false)}
                  >
                    {closeFiltersLabel}
                  </Button>
                </div>
              </Dialog.Content>
            </Dialog.Portal>
          </Dialog.Root>

          {activeFilterCount > 0 ? (
            <Button type="button" variant="ghost" onClick={onReset}>
              {resetLabel}
            </Button>
          ) : null}
        </div>
      </div>

      <div className="hidden md:grid md:grid-cols-[repeat(auto-fit,minmax(160px,1fr))] md:items-end md:gap-3">
        {filters}
        <div className="flex items-end">
          <Button type="button" variant="secondary" onClick={onReset} className="w-full md:w-auto">
            {resetLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}
