import { getTranslations } from "next-intl/server";
import { getOutboundOrderDetail, LoaderTerminal } from "@/modules/outbound";
import { RoleClampedSync } from "@/modules/warehouses";
import { ErrorAlert } from "@/shared/ui";
import { requireWorkspacePageContext } from "../../../workspace-guard";

export const dynamic = "force-dynamic";

export default async function OutboundShipPage({
  params,
}: {
  params: Promise<{ locale: string; warehouseId: string; orderId: string }>;
}) {
  const { locale: rawLocale, warehouseId, orderId } = await params;
  const { locale, session, context } = await requireWorkspacePageContext(rawLocale, warehouseId, {
    consumeClampedNotice: false,
  });
  const t = await getTranslations();

  if (context.activeRole !== "loader") {
    return (
      <div className="max-w-xl space-y-4">
        <RoleClampedSync pending={context.roleClamped} />
        <ErrorAlert variant="error" message={t("errors.FORBIDDEN")} />
      </div>
    );
  }

  const detailResult = await getOutboundOrderDetail(session.user.id, warehouseId, orderId);

  if (!detailResult.ok) {
    return (
      <div className="max-w-xl space-y-4">
        <RoleClampedSync pending={context.roleClamped} />
        <ErrorAlert variant="error" message={t("errors.NOT_FOUND")} />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <RoleClampedSync pending={context.roleClamped} />
      <LoaderTerminal
        warehouseId={warehouseId}
        locale={locale}
        initialDetail={detailResult.value}
      />
    </div>
  );
}
