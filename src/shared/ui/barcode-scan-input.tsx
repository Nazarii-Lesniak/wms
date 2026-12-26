"use client";

import { Camera, ScanBarcode } from "lucide-react";
import { type KeyboardEvent, useId, useRef, useState } from "react";
import { Button } from "./button";

export interface BarcodeScanOption {
  readonly id: string;
  readonly label: string;
}

export interface BarcodeScanInputProps {
  readonly label: string;
  readonly placeholder: string;
  readonly scanLabel: string;
  readonly cameraLabel: string;
  readonly simulateLabel: string;
  readonly matchedLabel: (address: string) => string;
  readonly notFoundLabel: string;
  readonly options: readonly BarcodeScanOption[];
  readonly value: string;
  readonly onSelectId: (id: string) => void;
  readonly onRawScan?: (rawCode: string) => boolean;
  readonly simulateFallbackIndex?: number;
}

export function matchBarcodeScanOption(
  options: readonly BarcodeScanOption[],
  rawCode: string,
): BarcodeScanOption | null {
  const normalized = rawCode.trim().toLowerCase();
  if (normalized.length === 0) {
    return null;
  }
  return (
    options.find(
      (option) =>
        option.id.toLowerCase() === normalized ||
        option.label.toLowerCase() === normalized ||
        option.label.toLowerCase().includes(normalized),
    ) ?? null
  );
}

export function pickSimulateScanCandidate(
  options: readonly BarcodeScanOption[],
  currentValue: string,
  fallbackIndex = 0,
): BarcodeScanOption | null {
  return (
    options.find((option) => option.id !== currentValue) ??
    options[fallbackIndex] ??
    options[0] ??
    null
  );
}

export function BarcodeScanInput({
  label,
  placeholder,
  scanLabel,
  cameraLabel,
  simulateLabel,
  matchedLabel,
  notFoundLabel,
  options,
  value,
  onSelectId,
  onRawScan,
  simulateFallbackIndex = 0,
}: BarcodeScanInputProps) {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [scanText, setScanText] = useState("");
  const [feedback, setFeedback] = useState<{
    readonly matched: boolean;
    readonly text: string;
  } | null>(null);

  function resolveScanText(rawCode: string) {
    if (rawCode.trim().length === 0) {
      return;
    }
    const found = matchBarcodeScanOption(options, rawCode);
    if (!found) {
      if (onRawScan?.(rawCode)) {
        setScanText("");
        setFeedback({ matched: true, text: matchedLabel(rawCode.trim()) });
        return;
      }
      setFeedback({ matched: false, text: notFoundLabel });
      return;
    }
    onSelectId(found.id);
    setScanText(found.label);
    setFeedback({ matched: true, text: matchedLabel(found.label) });
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter") {
      event.preventDefault();
      resolveScanText(scanText);
    }
  }

  function handleSimulateScan() {
    const nextCandidate = pickSimulateScanCandidate(options, value, simulateFallbackIndex);
    if (!nextCandidate) {
      setFeedback({ matched: false, text: notFoundLabel });
      return;
    }
    resolveScanText(nextCandidate.label);
  }

  function handleCameraTrigger() {
    inputRef.current?.focus();
    const BarcodeDetectorConstructor = (
      globalThis as unknown as {
        readonly BarcodeDetector?: new () => {
          detect: (source: unknown) => Promise<readonly { readonly rawValue?: string }[]>;
        };
      }
    ).BarcodeDetector;
    if (!BarcodeDetectorConstructor) {
      // Focus USB keyboard-wedge input when browser BarcodeDetector is unavailable.
      return;
    }
  }

  return (
    <div data-barcode-input="true" className="space-y-1.5">
      <label htmlFor={inputId} className="block text-xs font-medium text-[var(--color-ink-muted)]">
        {label}
      </label>
      <div className="flex flex-wrap items-center gap-1.5">
        <div className="relative min-w-[140px] flex-1">
          <ScanBarcode
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2 text-[var(--color-ink-muted)]"
          />
          <input
            ref={inputRef}
            id={inputId}
            type="text"
            value={scanText}
            onChange={(event) => setScanText(event.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={placeholder}
            aria-label={label}
            className="min-h-11 w-full rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] pr-2.5 pl-8 text-xs text-[var(--color-ink)] placeholder:text-[var(--color-ink-muted)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--color-accent)]"
          />
        </div>
        <Button type="button" variant="secondary" onClick={() => resolveScanText(scanText)}>
          {scanLabel}
        </Button>
        <Button
          type="button"
          variant="secondary"
          aria-label={cameraLabel}
          onClick={handleCameraTrigger}
        >
          <Camera className="h-4 w-4" aria-hidden="true" />
        </Button>
        <Button type="button" variant="ghost" onClick={handleSimulateScan}>
          {simulateLabel}
        </Button>
      </div>
      {feedback ? (
        <p
          className={`text-xs ${
            feedback.matched ? "text-[var(--color-success)]" : "text-[var(--color-danger)]"
          }`}
        >
          {feedback.text}
        </p>
      ) : null}
    </div>
  );
}
