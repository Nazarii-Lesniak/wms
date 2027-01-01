"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import type { FormEvent, ReactNode } from "react";
import { Button } from "./button";
import { ErrorAlert } from "./error-alert";

export interface FormDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly title: string;
  readonly entityCode?: string;
  readonly description?: string;
  readonly errorMessage?: string | null;
  readonly errorVariant?: "error" | "warning" | "info";
  readonly children: ReactNode;
  readonly cancelLabel: string;
  readonly submitLabel: string;
  readonly pendingLabel?: string;
  readonly submitVariant?: "primary" | "danger" | "secondary";
  readonly pending?: boolean;
  readonly isDirty?: boolean;
  readonly submitDisabled?: boolean;
  readonly onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}

export function formatFormDialogTitle(title: string, entityCode?: string): string {
  const trimmedCode = entityCode?.trim();
  if (!trimmedCode) {
    return title;
  }
  return title.includes(trimmedCode) ? title : `${title} — ${trimmedCode}`;
}

export function isFormDialogSubmitDisabled(submitDisabled: boolean, isDirty?: boolean): boolean {
  if (submitDisabled) {
    return true;
  }
  return isDirty === false;
}

export function guardDialogOpenChange(
  pending: boolean,
  nextOpen: boolean,
  onOpenChange: (open: boolean) => void,
): void {
  if (pending && !nextOpen) {
    return;
  }
  onOpenChange(nextOpen);
}

export function FormDialog({
  open,
  onOpenChange,
  title,
  entityCode,
  description,
  errorMessage,
  errorVariant = "error",
  children,
  cancelLabel,
  submitLabel,
  pendingLabel,
  submitVariant = "primary",
  pending = false,
  isDirty,
  submitDisabled = false,
  onSubmit,
}: FormDialogProps) {
  function handleOpenChange(nextOpen: boolean) {
    guardDialogOpenChange(pending, nextOpen, onOpenChange);
  }

  const resolvedTitle = formatFormDialogTitle(title, entityCode);
  const resolvedSubmitDisabled = isFormDialogSubmitDisabled(submitDisabled, isDirty);

  return (
    <Dialog.Root open={open} onOpenChange={handleOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/50 backdrop-blur-[1px]" />
        <Dialog.Content className="fixed right-0 bottom-0 left-0 z-50 flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] shadow-xl focus:outline-none sm:top-1/2 sm:right-auto sm:bottom-auto sm:left-1/2 sm:w-[calc(100vw-2rem)] sm:max-w-lg sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-[var(--radius-lg)]">
          <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[var(--color-border)] px-5 py-4">
            <div className="space-y-1">
              <Dialog.Title className="text-lg font-semibold text-[var(--color-ink)]">
                {resolvedTitle}
              </Dialog.Title>
              {description ? (
                <Dialog.Description className="text-sm text-[var(--color-ink-muted)]">
                  {description}
                </Dialog.Description>
              ) : null}
            </div>
            <Dialog.Close asChild>
              <button
                type="button"
                disabled={pending}
                aria-label={cancelLabel}
                className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-[var(--radius-sm)] text-[var(--color-ink-muted)] transition-colors hover:bg-[var(--color-surface-muted)] hover:text-[var(--color-ink)] disabled:pointer-events-none disabled:opacity-50"
              >
                <X className="h-4 w-4" />
              </button>
            </Dialog.Close>
          </div>

          <form onSubmit={onSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4 [&_.grid]:items-end">
              {errorMessage ? <ErrorAlert variant={errorVariant} message={errorMessage} /> : null}
              {children}
            </div>

            <div className="mt-auto flex shrink-0 flex-col-reverse gap-2 border-t border-[var(--color-border)] bg-[var(--color-surface-elevated)] px-5 py-4 sm:flex-row sm:justify-end">
              <Button
                type="button"
                variant="secondary"
                onClick={() => onOpenChange(false)}
                disabled={pending}
              >
                {cancelLabel}
              </Button>
              <Button
                type="submit"
                variant={submitVariant}
                pending={pending}
                pendingLabel={pendingLabel}
                disabled={resolvedSubmitDisabled}
              >
                {submitLabel}
              </Button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
