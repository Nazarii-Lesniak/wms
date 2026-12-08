import { getTranslations } from "next-intl/server";
import { PageSkeleton } from "@/shared/ui";

export default async function AccountLoading() {
  const t = await getTranslations();
  return (
    <div className="mx-auto max-w-2xl px-4 py-8">
      <PageSkeleton lines={5} loadingLabel={t("common.loading")} />
    </div>
  );
}
