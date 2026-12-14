import { getTranslations } from "next-intl/server";
import { PageSkeleton } from "@/shared/ui";

export default async function InventoryLoading() {
  const t = await getTranslations();
  return <PageSkeleton variant="table" loadingLabel={t("common.loading")} />;
}
