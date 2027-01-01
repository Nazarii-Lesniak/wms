"use client";

import { useEffect, useState } from "react";

export interface LocalTimestampParts {
  readonly date: string;
  readonly time: string;
  readonly isoUtc: string;
  readonly tooltip: string;
}

export function formatLocalTimestampParts(
  value: string | Date | null | undefined,
  timeZone?: string,
): LocalTimestampParts | null {
  if (value === null || value === undefined || value === "") {
    return null;
  }

  const parsed = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }

  const isoUtc = parsed.toISOString();
  const dateFormatter = new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    ...(timeZone ? { timeZone } : {}),
  });
  const timeFormatter = new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    ...(timeZone ? { timeZone } : {}),
  });

  const dateParts = dateFormatter.formatToParts(parsed);
  const day = dateParts.find((part) => part.type === "day")?.value ?? "00";
  const month = dateParts.find((part) => part.type === "month")?.value ?? "00";
  const year = dateParts.find((part) => part.type === "year")?.value ?? "0000";

  const timeParts = timeFormatter.formatToParts(parsed);
  const hour = timeParts.find((part) => part.type === "hour")?.value ?? "00";
  const minute = timeParts.find((part) => part.type === "minute")?.value ?? "00";

  return {
    date: `${day}.${month}.${year}`,
    time: `${hour}:${minute}`,
    isoUtc,
    tooltip: `${isoUtc} (UTC)`,
  };
}

export interface LocalTimestampProps {
  readonly value: string | Date | null | undefined;
  readonly timeZone?: string;
  readonly className?: string;
}

export function LocalTimestamp({ value, timeZone, className = "" }: LocalTimestampProps) {
  const [resolvedTimeZone, setResolvedTimeZone] = useState<string | undefined>(timeZone);

  useEffect(() => {
    if (timeZone) {
      setResolvedTimeZone(timeZone);
      return;
    }
    try {
      const browserTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      if (browserTimeZone) {
        setResolvedTimeZone(browserTimeZone);
      }
    } catch {
      // Fall back to default runtime timezone when Intl resolvedOptions is unavailable.
    }
  }, [timeZone]);

  const parts = formatLocalTimestampParts(value, resolvedTimeZone);
  if (!parts) {
    return (
      <span className={`inline-block tabular-nums text-[var(--color-ink-muted)] ${className}`}>
        —
      </span>
    );
  }

  return (
    <time
      dateTime={parts.isoUtc}
      title={parts.tooltip}
      suppressHydrationWarning
      className={`inline-flex min-w-[5.25rem] flex-col leading-tight tabular-nums ${className}`}
    >
      <span suppressHydrationWarning className="text-sm text-[var(--color-ink)]">
        {parts.date}
      </span>
      <span suppressHydrationWarning className="text-xs text-[var(--color-ink-muted)]">
        {parts.time}
      </span>
    </time>
  );
}
