import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { type BinFreezeHoldItem, BinFreezeHoldTrigger, listBinFreezeHolds } from "@/modules/audit";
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

  const [detailResult, holdsResult] = await Promise.all([
    getBinDetail(session.user.id, warehouseId, binId),
    listBinFreezeHolds({ warehouseId, callerUserId: session.user.id, binId }),
  ]);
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

  const activeHolds: readonly BinFreezeHoldItem[] = holdsResult.ok
    ? (holdsResult.value as readonly Record<string, unknown>[]).map((hold) => ({
        id: String(hold.id ?? ""),
        holdOrigin: String(hold.holdOrigin ?? "manual"),
        reasonCode: String(hold.reasonCode ?? "other"),
        isActive: Boolean(hold.isActive ?? hold.releasedAt === null),
      }))
    : [];

  return (
    <>
      <RoleClampedSync pending={context.roleClamped} />
      <BinDetailClient
        locale={locale}
        warehouseId={warehouseId}
        bin={detailResult.value.bin}
        freezeHistory={detailResult.value.freezeHistory}
        activeHolds={activeHolds}
        extraActions={
          context.activeRole === "warehouse_manager" && detailResult.value.bin.isActive ? (
            <BinFreezeHoldTrigger
              warehouseId={warehouseId}
              binId={detailResult.value.bin.id}
              binCanonicalAddress={detailResult.value.bin.canonicalAddress}
              holds={activeHolds}
            />
          ) : null
        }
        capabilities={detailResult.value.capabilities}
        backQueryString={backQueryString}
      />
    </>
  );
}
