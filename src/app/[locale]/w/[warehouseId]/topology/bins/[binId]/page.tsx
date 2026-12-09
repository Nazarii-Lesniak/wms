import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { BinDetailClient, getBinDetail } from "@/modules/topology";
import { RoleClampedSync } from "@/modules/warehouses";
import { EmptyState, ErrorAlert } from "@/shared/ui";
import { requireWorkspacePageContext } from "../../../workspace-guard";

export const dynamic = "force-dynamic";

export default async function TopologyBinDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; warehouseId: string; binId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale: rawLocale, warehouseId, binId } = await params;
  const resolvedSearchParams = await searchParams;
  const { locale, session, context } = await requireWorkspacePageContext(rawLocale, warehouseId, {
    consumeClampedNotice: false,
  });
  const t = await getTranslations();

  const rawReturnTo = resolvedSearchParams.returnTo;
  const backQueryString = typeof rawReturnTo === "string" ? rawReturnTo : "";
  const backHref = `/${locale}/w/${warehouseId}/topology${backQueryString ? `?${backQueryString}` : ""}`;

  const detailResult = await getBinDetail(session.user.id, warehouseId, binId);
  if (!detailResult.ok) {
    return (
      <div className="max-w-xl space-y-4">
        <RoleClampedSync pending={context.roleClamped} />
        <ErrorAlert variant="error" message={t("topology.detail.notFoundDescription")} />
        <EmptyState
          title={t("topology.detail.notFoundTitle")}
          description={t("topology.detail.notFoundDescription")}
          action={
            <Link
              href={backHref}
              className="inline-flex min-h-11 items-center rounded-[var(--radius-md)] bg-[var(--color-accent)] px-4 text-sm font-medium text-[var(--color-accent-ink)]"
            >
              {t("topology.backToDirectory")}
            </Link>
          }
        />
      </div>
    );
  }

  return (
    <>
      <RoleClampedSync pending={context.roleClamped} />
      <BinDetailClient
        locale={locale}
        warehouseId={warehouseId}
        bin={detailResult.value.bin}
        freezeHistory={detailResult.value.freezeHistory}
        capabilities={detailResult.value.capabilities}
        backQueryString={backQueryString}
      />
    </>
  );
}
