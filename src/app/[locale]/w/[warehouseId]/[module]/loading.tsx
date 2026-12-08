import { getTranslations } from "next-intl/server";
import { PageSkeleton } from "@/shared/ui";

export default async function UpcomingModuleLoading() {
  const t = await getTranslations();
  return <PageSkeleton lines={4} loadingLabel={t("common.loading")} />;
}
