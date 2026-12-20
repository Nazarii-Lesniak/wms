import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { listPartners, listSkus } from "@/modules/catalog";
import { AsnDirectoryClient, listActiveSkuPackaging, listAsns } from "@/modules/inbound";
import { RoleClampedSync } from "@/modules/warehouses";
import { ErrorAlert } from "@/shared/ui";
import { requireWorkspacePageContext } from "../workspace-guard";

export const dynamic = "force-dynamic";

export default async function WarehouseInboundPage({
  params,
}: {
  params: Promise<{ locale: string; warehouseId: string }>;
}) {
  const { locale: rawLocale, warehouseId } = await params;
  const { locale, session, context } = await requireWorkspacePageContext(rawLocale, warehouseId, {
    consumeClampedNotice: false,
  });
  const t = await getTranslations();

  const [asnsResult, partnersResult, skusResult, packagingResult] = await Promise.all([
    listAsns(session.user.id, warehouseId, { limit: 50 }),
    listPartners(session.user.id, warehouseId, { isActive: true, limit: 100 }),
    listSkus(session.user.id, warehouseId, { isActive: true, limit: 100 }),
    listActiveSkuPackaging(session.user.id, warehouseId),
  ]);

  if (!asnsResult.ok) {
    return (
      <div className="max-w-xl space-y-4">
        <RoleClampedSync pending={context.roleClamped} />
        <ErrorAlert variant="error" message={t("errors.NOT_FOUND")} />
        <Link
          href={`/${locale}/w/${warehouseId}/inbound`}
          className="inline-flex min-h-11 items-center rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-4 py-2 text-sm font-medium text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)]"
        >
          {t("inbound.retry")}
        </Link>
      </div>
    );
  }

  const partners = partnersResult.ok
    ? partnersResult.value.items
        .filter((p) => p.roleType === "supplier" || p.roleType === "both")
        .map((p) => ({ id: p.id, label: p.name }))
    : [];

  const skus = skusResult.ok
    ? skusResult.value.items.map((s) => ({
        id: s.id,
        label: `${s.skuCode} — ${s.name}`,
        code: s.skuCode,
        barcode: s.barcode,
      }))
    : [];

  const packagingOptions = packagingResult.ok ? packagingResult.value : [];

  return (
    <div className="space-y-4">
      <RoleClampedSync pending={context.roleClamped} />
      <AsnDirectoryClient
        warehouseId={warehouseId}
        locale={locale}
        activeRole={context.activeRole}
        initialItems={asnsResult.value.items}
        initialNextCursor={asnsResult.value.nextCursor}
        partners={partners}
        skus={skus}
        packagingOptions={packagingOptions}
      />
    </div>
  );
}
