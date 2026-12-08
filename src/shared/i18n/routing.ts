import { defineRouting } from "next-intl/routing";

export const routing = defineRouting({
  locales: ["uk", "en"],
  defaultLocale: "uk",
  localePrefix: "always",
  localeDetection: false,
});

export type AppLocale = (typeof routing.locales)[number];

export function normalizeLocale(rawLocale: string | null | undefined): AppLocale {
  return rawLocale === "en" ? "en" : "uk";
}
