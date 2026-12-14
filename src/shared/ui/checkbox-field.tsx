"use client";

import * as Checkbox from "@radix-ui/react-checkbox";
import { useId } from "react";

export interface CheckboxFieldProps {
  readonly label: string;
  readonly description?: string;
  readonly checked: boolean;
  readonly disabled?: boolean;
  readonly onCheckedChange: (checked: boolean) => void;
}

export function CheckboxField({
  label,
  description,
  checked,
  disabled = false,
  onCheckedChange,
}: CheckboxFieldProps) {
  const checkboxId = useId();
  const descriptionId = useId();

  return (
    <div className="flex min-h-11 items-start gap-3 rounded-[var(--radius-md)] border border-slate-200 bg-[var(--color-surface)] px-3 py-2.5 dark:border-slate-700">
      <Checkbox.Root
        id={checkboxId}
        checked={checked}
        disabled={disabled}
        aria-describedby={description ? descriptionId : undefined}
        onCheckedChange={(state) => onCheckedChange(state === true)}
        className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded border border-slate-400 bg-[var(--color-surface)] text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)] disabled:cursor-not-allowed disabled:opacity-50 data-[state=checked]:border-[var(--color-accent)] data-[state=checked]:bg-[var(--color-accent)] dark:border-slate-500"
      >
        <Checkbox.Indicator className="flex items-center justify-center text-current">
          <svg
            aria-hidden="true"
            viewBox="0 0 16 16"
            className="h-3.5 w-3.5"
            fill="none"
            stroke="currentColor"
            strokeWidth={2.5}
          >
            <path d="M3.5 8.5 6.5 11.5 12.5 4.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </Checkbox.Indicator>
      </Checkbox.Root>

      <div className="min-w-0 flex-1">
        <label
          htmlFor={checkboxId}
          className={`block text-sm font-medium text-[var(--color-ink)] ${
            disabled ? "cursor-not-allowed opacity-70" : "cursor-pointer"
          }`}
        >
          {label}
        </label>
        {description && (
          <p id={descriptionId} className="mt-0.5 text-xs text-[var(--color-ink-muted)]">
            {description}
          </p>
        )}
      </div>
    </div>
  );
}
