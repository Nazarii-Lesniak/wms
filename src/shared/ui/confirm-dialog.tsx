"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { type ReactNode, useState } from "react";
import { Button } from "./button";
import { TextField } from "./text-field";

export function isConfirmationNameMatched(expected: string, actual: string): boolean {
  return expected === actual;
}

export interface ConfirmDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly title: string;
  readonly description?: string;
  readonly children?: ReactNode;
  readonly requiredText?: string;
  readonly requiredTextLabel?: string;
  readonly confirmLabel: string;
  readonly cancelLabel: string;
  readonly confirmVariant?: "primary" | "danger";
  readonly pending?: boolean;
  readonly confirmDisabled?: boolean;
  readonly mobileSheet?: boolean;
  readonly hideCancel?: boolean;
  readonly onConfirm?: (typedConfirmation: string) => void;
}

export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  requiredText,
  requiredTextLabel,
  confirmLabel,
  cancelLabel,
  confirmVariant = "primary",
  pending = false,
  confirmDisabled = false,
  mobileSheet = false,
  hideCancel = false,
  onConfirm,
}: ConfirmDialogProps) {
  const [typedValue, setTypedValue] = useState("");

  const canConfirm =
    requiredText === undefined ? true : isConfirmationNameMatched(requiredText, typedValue);

  function handleOpenChange(nextOpen: boolean) {
    if (pending && !nextOpen) {
      return;
    }
    if (!nextOpen) {
      setTypedValue("");
    }
    onOpenChange(nextOpen);
  }

  return (
    <Dialog.Root open={open} onOpenChange={handleOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/50 backdrop-blur-[1px]" />
        <Dialog.Content
          className={
            mobileSheet
              ? "fixed inset-x-0 bottom-0 z-50 max-h-[90vh] w-full overflow-y-auto rounded-t-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-6 shadow-xl focus:outline-none sm:inset-auto sm:top-1/2 sm:left-1/2 sm:w-[calc(100vw-2rem)] sm:max-w-md sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-[var(--radius-lg)]"
              : "fixed top-1/2 left-1/2 z-50 max-h-[90vh] w-[calc(100vw-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-6 shadow-xl focus:outline-none"
          }
        >
          <div className="mb-4 flex items-center justify-between gap-3">
            <Dialog.Title className="text-lg font-semibold text-[var(--color-ink)]">
              {title}
            </Dialog.Title>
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

          {description ? (
            <Dialog.Description className="mb-4 text-sm leading-relaxed text-[var(--color-ink-muted)]">
              {description}
            </Dialog.Description>
          ) : null}

          <div className="space-y-4">
            {children}
            {requiredText !== undefined ? (
              <TextField
                label={requiredTextLabel ?? requiredText}
                value={typedValue}
                onChange={(event) => setTypedValue(event.target.value)}
                placeholder={requiredText}
                autoComplete="off"
              />
            ) : null}
          </div>

          {onConfirm ? (
            <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              {!hideCancel ? (
                <Button
                  variant="secondary"
                  onClick={() => handleOpenChange(false)}
                  disabled={pending}
                >
                  {cancelLabel}
                </Button>
              ) : null}
              <Button
                variant={confirmVariant}
                pending={pending}
                disabled={!canConfirm || confirmDisabled}
                fullWidth={hideCancel}
                onClick={() => onConfirm(typedValue)}
              >
                {confirmLabel}
              </Button>
            </div>
          ) : null}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
