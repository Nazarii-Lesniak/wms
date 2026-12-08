import { getTranslations } from "next-intl/server";
import { PageSkeleton } from "@/shared/ui";

export default async function SignUpLoading() {
  const t = await getTranslations();
  return (
    <div className="mx-auto max-w-md py-12">
      <PageSkeleton lines={4} loadingLabel={t("common.loading")} />
    </div>
  );
}
