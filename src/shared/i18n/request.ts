import { hasLocale } from "next-intl";
import { getRequestConfig } from "next-intl/server";
import { loadLocaleMessages } from "./load-messages";
import { routing } from "./routing";

export default getRequestConfig(async ({ requestLocale }) => {
  const requestedLocale = await requestLocale;
  const locale = hasLocale(routing.locales, requestedLocale)
    ? requestedLocale
    : routing.defaultLocale;

  const messages = loadLocaleMessages(locale);

  return {
    locale,
    messages,
  };
});
