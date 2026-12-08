import { redirect } from "next/navigation";
import { getSession } from "@/modules/auth";
import { OnboardingForm, resolvePostLoginLanding } from "@/modules/warehouses";

export const dynamic = "force-dynamic";

export default async function OnboardingPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ notice?: string }>;
}) {
  const [{ locale }, query] = await Promise.all([params, searchParams]);
  const session = await getSession();
  if (!session) {
    redirect(`/${locale}/sign-in`);
  }

  const landing = await resolvePostLoginLanding(
    session.user.id,
    session.user.lastVisitedWarehouseId,
  );
  if (landing.nextWarehouseId) {
    redirect(`/${locale}/w/${landing.nextWarehouseId}`);
  }

  return <OnboardingForm locale={locale} notice={query.notice ?? null} />;
}
