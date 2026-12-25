"use client";

import Link from "next/link";
import { Button, ErrorAlert, RackLoopLogo } from "@/shared/ui";
import "./globals.css";

export default function RootGlobalErrorPage({
  error,
  reset,
}: {
  readonly error: Error & { digest?: string };
  readonly reset: () => void;
}) {
  const opaqueCode = error.digest?.trim();
  const baseMessage =
    "Не вдалося завантажити сторінку. Спробуйте оновити екран або поверніться на головну.";
  const message = opaqueCode ? `${baseMessage} (Код звернення: ${opaqueCode})` : baseMessage;

  return (
    <html lang="uk">
      <body className="min-h-screen antialiased">
        <main className="flex min-h-screen w-full items-center justify-center bg-[var(--color-surface-muted)] px-4 py-12">
          <div className="w-full max-w-md space-y-5 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-6 shadow-sm">
            <RackLoopLogo variant="static" size="sm" showWordmark />

            <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--color-ink)]">
              Сталася несподівана помилка
            </h1>

            <ErrorAlert variant="error" message={message} />

            <div className="flex flex-col gap-2 sm:flex-row">
              <Button variant="primary" className="flex-1" onClick={reset}>
                Спробувати ще раз
              </Button>
              <Link
                href="/"
                className="inline-flex min-h-11 flex-1 items-center justify-center rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-4 text-sm font-medium text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)]"
              >
                Повернутися на головну
              </Link>
            </div>
          </div>
        </main>
      </body>
    </html>
  );
}
