import { redirect } from "next/navigation";
import { getSession } from "@/modules/auth";
import {
  getWarehouseShellContext,
  requireWarehouseContext,
  resolvePostLoginLanding,
  type WarehouseShellContext,
} from "@/modules/warehouses";
import { normalizeLocale } from "@/shared/i18n/routing";

export async function requireWorkspacePageContext(
  rawLocale: string,
  warehouseId: string,
  options: { readonly consumeClampedNotice: boolean },
): Promise<{
  readonly locale: "uk" | "en";
  readonly session: NonNullable<Awaited<ReturnType<typeof getSession>>>;
  readonly context: WarehouseShellContext;
}> {
  const locale = normalizeLocale(rawLocale);
  const session = await getSession();
  if (!session) {
    redirect(`/${locale}/sign-in`);
  }

  const contextOutcome = options.consumeClampedNotice
    ? await getWarehouseShellContext(session.user.id, warehouseId, { consumeClampedNotice: true })
    : await requireWarehouseContext(session.user.id, warehouseId);

  if (!contextOutcome.ok) {
    const landing = await resolvePostLoginLanding(session.user.id, null);
    if (landing.nextWarehouseId) {
      redirect(`/${locale}/w/${landing.nextWarehouseId}?notice=access_removed`);
    }
    redirect(`/${locale}/onboarding?notice=access_removed`);
  }

  return { locale, session, context: contextOutcome.value };
}
