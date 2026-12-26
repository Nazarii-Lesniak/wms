import Link from "next/link";
import { RackLoopLogo, StatusBadge } from "@/shared/ui";
import "./globals.css";

export default function RootNotFoundPage() {
  return (
    <html lang="uk">
      <body className="min-h-screen antialiased">
        <main className="flex min-h-screen w-full items-center justify-center bg-[var(--color-surface-muted)] px-4 py-12">
          <div className="w-full max-w-md space-y-5 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-6 shadow-sm">
            <div className="flex items-center justify-between gap-3">
              <RackLoopLogo variant="static" size="sm" showWordmark />
              <StatusBadge variant="warning">404</StatusBadge>
            </div>

            <div className="space-y-2">
              <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--color-ink)]">
                Сторінку не знайдено
              </h1>
              <p className="text-sm leading-relaxed text-[var(--color-ink-muted)]">
                Запитана адреса не існує або була переміщена. Перевірте посилання або поверніться на
                головну.
              </p>
            </div>

            <Link
              href="/"
              className="inline-flex min-h-11 w-full items-center justify-center rounded-[var(--radius-md)] bg-[var(--color-accent)] px-4 text-sm font-medium text-[var(--color-accent-ink)] hover:bg-[var(--color-accent-hover)]"
            >
              Повернутися на головну
            </Link>
          </div>
        </main>
      </body>
    </html>
  );
}
