"use client";

import { type TextareaHTMLAttributes, useId } from "react";

export interface TextAreaFieldProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  readonly label: string;
  readonly error?: string;
  readonly hint?: string;
  readonly maxLength?: number;
}

export function TextAreaField({
  label,
  error,
  hint,
  maxLength = 500,
  value,
  defaultValue,
  required,
  id,
  className = "",
  ...rest
}: TextAreaFieldProps) {
  const generatedId = useId();
  const textareaId = id ?? generatedId;
  const errorId = `${textareaId}-error`;
  const hintId = `${textareaId}-hint`;
  const currentLength =
    typeof value === "string"
      ? value.length
      : typeof defaultValue === "string"
        ? defaultValue.length
        : 0;

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={textareaId} className="block text-sm font-medium text-[var(--color-ink)]">
          {label}
          {required ? (
            <span aria-hidden="true" className="ml-1 text-[var(--color-danger)]">
              *
            </span>
          ) : null}
        </label>
        <span className="text-xs tabular-nums text-[var(--color-ink-muted)]">
          {currentLength} / {maxLength}
        </span>
      </div>
      <textarea
        id={textareaId}
        value={value}
        defaultValue={defaultValue}
        maxLength={maxLength}
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : hint ? hintId : undefined}
        className={`min-h-24 w-full resize-none rounded-[var(--radius-md)] border bg-[var(--color-surface)] px-3 py-2 text-sm text-[var(--color-ink)] placeholder:text-[var(--color-ink-muted)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--color-accent)] disabled:cursor-not-allowed disabled:bg-[var(--color-surface-muted)] disabled:opacity-50 disabled:hover:border-[var(--color-border)] ${
          error ? "border-[var(--color-danger)]" : "border-[var(--color-border)]"
        } ${className}`}
        {...rest}
      />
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
