"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { AlertTriangle, X } from "lucide-react";
import { type ReactNode, useRef, useState } from "react";
import { Button } from "./button";
import { ErrorAlert } from "./error-alert";
import { TextField } from "./text-field";

export function isConfirmationNameMatched(expected: string, actual: string): boolean {
  return expected === actual;
}

export type ConfirmDestructiveKind = "deactivate" | "permanent_delete";
export type ConfirmInitialFocus = "cancel" | "confirm";

export interface ConfirmDialogStateInput {
  readonly destructiveKind?: ConfirmDestructiveKind;
  readonly initialFocus?: ConfirmInitialFocus;
  readonly hideCancel: boolean;
  readonly confirmDisabled: boolean;
  readonly canConfirm: boolean;
  readonly blockerMessage?: string | null;
  readonly hasDeactivateInstead: boolean;
}

export interface ConfirmDialogResolvedState {
  readonly showDangerIcon: boolean;
  readonly shouldFocusCancel: boolean;
  readonly isBlocked: boolean;
  readonly isConfirmDisabled: boolean;
  readonly showDeactivateInstead: boolean;
}

export function resolveConfirmDialogState(
  input: ConfirmDialogStateInput,
): ConfirmDialogResolvedState {
  const isPermanentDelete = input.destructiveKind === "permanent_delete";
  const isBlocked = Boolean(input.blockerMessage && input.blockerMessage.trim().length > 0);
  const resolvedFocus: ConfirmInitialFocus | undefined =
    input.initialFocus ?? (isPermanentDelete ? "cancel" : undefined);

  return {
    showDangerIcon: isPermanentDelete,
    shouldFocusCancel: !input.hideCancel && resolvedFocus === "cancel",
    isBlocked,
    isConfirmDisabled: !input.canConfirm || input.confirmDisabled || isBlocked,
    showDeactivateInstead: isBlocked && input.hasDeactivateInstead,
  };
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
  readonly destructiveKind?: ConfirmDestructiveKind;
  readonly initialFocus?: ConfirmInitialFocus;
  readonly blockerMessage?: string | null;
  readonly onDeactivateInstead?: () => void;
  readonly deactivateInsteadLabel?: string;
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
  destructiveKind,
  initialFocus,
  blockerMessage,
  onDeactivateInstead,
  deactivateInsteadLabel,
  pending = false,
  confirmDisabled = false,
  mobileSheet = false,
  hideCancel = false,
  onConfirm,
}: ConfirmDialogProps) {
  const [typedValue, setTypedValue] = useState("");
  const contentRef = useRef<HTMLDivElement | null>(null);

  const canConfirm =
    requiredText === undefined ? true : isConfirmationNameMatched(requiredText, typedValue);

  const resolvedState = resolveConfirmDialogState({
    destructiveKind,
    initialFocus,
    hideCancel,
    confirmDisabled,
    canConfirm,
    blockerMessage,
    hasDeactivateInstead: Boolean(onDeactivateInstead && deactivateInsteadLabel),
  });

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
          ref={contentRef}
          onOpenAutoFocus={(event) => {
            if (!resolvedState.shouldFocusCancel) {
              return;
            }
            const cancelButton = contentRef.current?.querySelector<HTMLButtonElement>(
              "[data-confirm-cancel='true']",
            );
            if (cancelButton) {
              event.preventDefault();
              cancelButton.focus();
            }
          }}
          className={
            mobileSheet
              ? "fixed inset-x-0 bottom-0 z-50 max-h-[90vh] w-full overflow-y-auto rounded-t-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-6 shadow-xl focus:outline-none sm:inset-auto sm:top-1/2 sm:left-1/2 sm:w-[calc(100vw-2rem)] sm:max-w-md sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-[var(--radius-lg)]"
              : "fixed top-1/2 left-1/2 z-50 max-h-[90vh] w-[calc(100vw-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-6 shadow-xl focus:outline-none"
          }
        >
          <div className="mb-4 flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2.5">
              {resolvedState.showDangerIcon ? (
                <span
                  aria-hidden="true"
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-[var(--color-danger-surface)] text-[var(--color-danger)]"
                >
                  <AlertTriangle className="h-5 w-5" />
                </span>
              ) : null}
              <Dialog.Title className="text-lg font-semibold text-[var(--color-ink)]">
                {title}
              </Dialog.Title>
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

          {description ? (
            <Dialog.Description className="mb-4 text-sm leading-relaxed text-[var(--color-ink-muted)]">
              {description}
            </Dialog.Description>
          ) : null}

          <div className="space-y-4">
            {resolvedState.isBlocked && blockerMessage ? (
              <ErrorAlert variant="warning" message={blockerMessage} />
            ) : null}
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
                  data-confirm-cancel="true"
                  onClick={() => handleOpenChange(false)}
                  disabled={pending}
                >
                  {cancelLabel}
                </Button>
              ) : null}
              {resolvedState.showDeactivateInstead &&
              onDeactivateInstead &&
              deactivateInsteadLabel ? (
                <Button variant="secondary" onClick={onDeactivateInstead} disabled={pending}>
                  {deactivateInsteadLabel}
                </Button>
              ) : null}
              <Button
                variant={confirmVariant}
                pending={pending}
                disabled={resolvedState.isConfirmDisabled}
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
