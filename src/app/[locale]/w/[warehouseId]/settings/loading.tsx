import { getTranslations } from "next-intl/server";
import { PageSkeleton } from "@/shared/ui";

export default async function WarehouseSettingsLoading() {
  const t = await getTranslations();
  return <PageSkeleton lines={5} loadingLabel={t("common.loading")} />;
}
