"use client";

import { useEffect, useId, useRef, useState } from "react";
import { MediaThumbnail } from "./media-thumbnail";

export interface ImageUploadFieldProps {
  readonly label: string;
  readonly hint?: string;
  readonly chooseLabel: string;
  readonly replaceLabel: string;
  readonly removeLabel: string;
  readonly currentUrl?: string | null;
  readonly selectedFileName?: string | null;
  readonly removeChecked: boolean;
  readonly disabled?: boolean;
  readonly error?: string;
  readonly onFileChange: (file: File | null) => void;
  readonly onRemoveToggle: (remove: boolean) => void;
}

export function ImageUploadField({
  label,
  hint,
  chooseLabel,
  replaceLabel,
  removeLabel,
  currentUrl = null,
  selectedFileName = null,
  removeChecked,
  disabled = false,
  error,
  onFileChange,
  onRemoveToggle,
}: ImageUploadFieldProps) {
  const inputId = useId();
  const errorId = useId();
  const hintId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  const effectivePreview = removeChecked ? null : (previewUrl ?? currentUrl);
  const describedBy =
    [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(" ") || undefined;

  return (
    <div className="space-y-2">
      <label htmlFor={inputId} className="block text-sm font-medium text-[var(--color-ink)]">
        {label}
      </label>

      <div className="flex flex-wrap items-center gap-3 rounded-[var(--radius-md)] border border-slate-200 bg-[var(--color-surface)] p-3 dark:border-slate-700">
        <MediaThumbnail src={effectivePreview} alt={label} size="lg" />

        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <input
            ref={inputRef}
            id={inputId}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            disabled={disabled}
            aria-invalid={error ? "true" : undefined}
            aria-describedby={describedBy}
            className="sr-only"
            onChange={(event) => {
              const file = event.target.files?.[0] ?? null;
              if (previewUrl) {
                URL.revokeObjectURL(previewUrl);
              }
              if (file) {
                setPreviewUrl(URL.createObjectURL(file));
                onRemoveToggle(false);
              } else {
                setPreviewUrl(null);
              }
              onFileChange(file);
            }}
          />

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={disabled}
              onClick={() => inputRef.current?.click()}
              className="inline-flex min-h-11 items-center justify-center rounded-[var(--radius-md)] border border-slate-300 bg-[var(--color-surface-muted)] px-4 text-sm font-medium text-[var(--color-ink)] hover:bg-slate-200/70 disabled:cursor-not-allowed disabled:opacity-60 dark:border-slate-600 dark:hover:bg-slate-800"
            >
              {effectivePreview ? replaceLabel : chooseLabel}
            </button>

            {(effectivePreview || removeChecked) && (
              <button
                type="button"
                disabled={disabled}
                onClick={() => {
                  if (previewUrl) {
                    URL.revokeObjectURL(previewUrl);
                    setPreviewUrl(null);
                  }
                  if (inputRef.current) {
                    inputRef.current.value = "";
                  }
                  onFileChange(null);
                  onRemoveToggle(!removeChecked);
                }}
                className="inline-flex min-h-11 items-center justify-center rounded-[var(--radius-md)] border border-slate-300 px-3 text-sm font-medium text-rose-700 hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-slate-600 dark:text-rose-300 dark:hover:bg-rose-950/30"
              >
                {removeLabel}
              </button>
            )}
          </div>

          {selectedFileName && !removeChecked && (
            <p className="truncate text-xs text-[var(--color-ink-muted)]">{selectedFileName}</p>
          )}
        </div>
      </div>

      {hint && (
        <p id={hintId} className="text-xs text-[var(--color-ink-muted)]">
          {hint}
        </p>
      )}
      {error && (
        <p
          id={errorId}
          role="alert"
          className="text-xs font-medium text-rose-600 dark:text-rose-400"
        >
          {error}
        </p>
      )}
    </div>
  );
}
