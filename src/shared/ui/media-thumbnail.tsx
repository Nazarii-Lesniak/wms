"use client";

import { useState } from "react";

export interface MediaThumbnailProps {
  readonly src: string | null | undefined;
  readonly alt: string;
  readonly size?: "sm" | "md" | "lg";
  readonly className?: string;
}

const SIZE_CLASSES: Record<NonNullable<MediaThumbnailProps["size"]>, string> = {
  sm: "h-10 w-10",
  md: "h-14 w-14",
  lg: "h-20 w-20",
};

export function MediaThumbnail({ src, alt, size = "md", className = "" }: MediaThumbnailProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const resolvedSrc = src && src.trim().length > 0 && failedSrc !== src ? src : null;
  const sizeClass = SIZE_CLASSES[size];

  if (!resolvedSrc) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={`inline-flex shrink-0 items-center justify-center rounded-[var(--radius-md)] border border-slate-200 bg-[var(--color-surface-muted)] text-[var(--color-ink-muted)] dark:border-slate-700 ${sizeClass} ${className}`}
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          className="h-5 w-5"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.75}
        >
          <rect x="3" y="3" width="18" height="18" rx="2" />
          <circle cx="8.5" cy="8.5" r="1.5" />
          <path d="m21 15-5-5L5 21" />
        </svg>
      </div>
    );
  }

  return (
    <div
      className={`relative inline-flex shrink-0 overflow-hidden rounded-[var(--radius-md)] border border-slate-200 bg-[var(--color-surface-muted)] dark:border-slate-700 ${sizeClass} ${className}`}
    >
      {/* biome-ignore lint/performance/noImgElement: fixed-box external URL thumbnail supports arbitrary UploadThing/test URLs without domain allowlist lock-in */}
      <img
        src={resolvedSrc}
        alt={alt}
        className="h-full w-full object-cover"
        onError={() => setFailedSrc(resolvedSrc)}
      />
    </div>
  );
}
