import { getTranslations, setRequestLocale } from "next-intl/server";

export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const translate = await getTranslations("app");

  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col items-start justify-center gap-4 px-6 py-12">
      <span className="inline-flex items-center rounded-md bg-blue-50 px-3 py-1 text-sm font-medium text-blue-700">
        {translate("status")}
      </span>
      <h1 className="text-3xl font-semibold tracking-tight">{translate("title")}</h1>
      <p className="text-base text-slate-600">{translate("subtitle")}</p>
    </main>
  );
}
