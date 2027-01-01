"use client";

import { ChevronDown, Lock } from "lucide-react";
import { type SelectHTMLAttributes, useId } from "react";

export interface SelectOption {
  readonly value: string;
  readonly label: string;
  readonly disabled?: boolean;
}

export interface SelectFieldProps extends SelectHTMLAttributes<HTMLSelectElement> {
  readonly label: string;
  readonly options: readonly SelectOption[];
  readonly error?: string;
  readonly hint?: string;
  readonly placeholderOption?: string;
}

export function SelectField({
  label,
  options,
  error,
  hint,
  placeholderOption,
  required,
  disabled,
  id,
  className = "",
  ...rest
}: SelectFieldProps) {
  const generatedId = useId();
  const selectId = id ?? generatedId;
  const errorId = `${selectId}-error`;
  const hintId = `${selectId}-hint`;

  return (
    <div className="flex min-w-0 max-w-full flex-col justify-end space-y-1.5">
      <label htmlFor={selectId} className="block text-sm font-medium text-[var(--color-ink)]">
        {label}
        {required ? (
          <span aria-hidden="true" className="ml-1 text-[var(--color-danger)]">
            *
          </span>
        ) : null}
      </label>
      <div className="relative min-w-0 max-w-full">
        <select
          id={selectId}
          required={required}
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : hint ? hintId : undefined}
          className={`min-h-11 w-full max-w-full appearance-none truncate text-ellipsis rounded-[var(--radius-md)] border bg-[var(--color-surface)] py-2 pr-8 pl-3 text-sm text-[var(--color-ink)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--color-accent)] disabled:cursor-not-allowed disabled:bg-[var(--color-surface-muted)] disabled:opacity-50 disabled:hover:border-[var(--color-border)] sm:min-w-[11rem] ${
            error ? "border-[var(--color-danger)]" : "border-[var(--color-border)]"
          } ${className}`}
          {...rest}
        >
          {placeholderOption !== undefined ? <option value="">{placeholderOption}</option> : null}
          {options.map((option) => (
            <option key={option.value} value={option.value} disabled={option.disabled}>
              {option.label}
            </option>
          ))}
        </select>
        {disabled ? (
          <Lock
            aria-hidden="true"
            data-disabled-lock="true"
            className="pointer-events-none absolute top-1/2 right-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[var(--color-ink-muted)]"
          />
        ) : (
          <ChevronDown
            aria-hidden="true"
            data-select-chevron="true"
            className="pointer-events-none absolute top-1/2 right-2.5 h-4 w-4 -translate-y-1/2 text-[var(--color-ink-muted)]"
          />
        )}
      </div>
      {error ? (
        <p id={errorId} role="alert" className="text-xs font-medium text-[var(--color-danger)]">
          {error}
        </p>
      ) : hint ? (
        <p id={hintId} className="text-xs text-[var(--color-ink-muted)]">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
