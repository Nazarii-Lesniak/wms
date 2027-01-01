"use client";

import { Eye, EyeOff, Lock } from "lucide-react";
import { type InputHTMLAttributes, useId, useState } from "react";

export interface TextFieldProps extends InputHTMLAttributes<HTMLInputElement> {
  readonly label: string;
  readonly error?: string;
  readonly hint?: string;
  readonly unitSuffix?: string;
  readonly passwordToggleLabels?: {
    readonly show: string;
    readonly hide: string;
  };
}

export function TextField({
  label,
  error,
  hint,
  unitSuffix,
  required,
  disabled,
  id,
  type = "text",
  passwordToggleLabels,
  className = "",
  ...rest
}: TextFieldProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const errorId = `${inputId}-error`;
  const hintId = `${inputId}-hint`;
  const [showPassword, setShowPassword] = useState(false);

  const isPassword = type === "password";
  const resolvedType = isPassword && showPassword ? "text" : type;
  const hasTrailingAddon = isPassword || Boolean(unitSuffix) || Boolean(disabled);
  const trailingPaddingClass = isPassword ? "pr-12" : unitSuffix ? "pr-14" : disabled ? "pr-9" : "";

  return (
    <div className="space-y-1.5">
      <label htmlFor={inputId} className="block text-sm font-medium text-[var(--color-ink)]">
        {label}
        {required ? (
          <span aria-hidden="true" className="ml-1 text-[var(--color-danger)]">
            *
          </span>
        ) : null}
      </label>
      <div className="relative flex items-center">
        <input
          id={inputId}
          type={resolvedType}
          required={required}
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : hint ? hintId : undefined}
          className={`min-h-11 w-full rounded-[var(--radius-md)] border bg-[var(--color-surface)] px-3 py-2 text-sm text-[var(--color-ink)] placeholder:text-[var(--color-ink-muted)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--color-accent)] disabled:cursor-not-allowed disabled:bg-[var(--color-surface-muted)] disabled:opacity-50 disabled:hover:border-[var(--color-border)] ${
            error ? "border-[var(--color-danger)]" : "border-[var(--color-border)]"
          } ${hasTrailingAddon ? trailingPaddingClass : ""} ${className}`}
          {...rest}
        />
        {isPassword ? (
          <button
            type="button"
            onClick={() => setShowPassword((previous) => !previous)}
            aria-label={
              showPassword
                ? (passwordToggleLabels?.hide ?? "Hide")
                : (passwordToggleLabels?.show ?? "Show")
            }
            className="absolute right-1 inline-flex min-h-9 min-w-9 items-center justify-center rounded-[var(--radius-sm)] text-[var(--color-ink-muted)] hover:bg-[var(--color-surface-muted)] hover:text-[var(--color-ink)]"
          >
            {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        ) : unitSuffix ? (
          <span
            aria-hidden="true"
            data-unit-suffix="true"
            className="pointer-events-none absolute right-3 text-xs font-medium text-[var(--color-ink-muted)]"
          >
            {unitSuffix}
          </span>
        ) : disabled ? (
          <Lock
            aria-hidden="true"
            data-disabled-lock="true"
            className="pointer-events-none absolute right-3 h-3.5 w-3.5 text-[var(--color-ink-muted)]"
          />
        ) : null}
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
