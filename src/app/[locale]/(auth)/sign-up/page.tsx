import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSession, SignUpForm } from "@/modules/auth";
import { resolvePostLoginLanding } from "@/modules/warehouses";
import { PRIVATE_ROBOTS } from "@/shared/seo/metadata";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { robots: PRIVATE_ROBOTS };

export default async function SignUpPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ invite?: string }>;
}) {
  const [{ locale }, query] = await Promise.all([params, searchParams]);
  const session = await getSession();

  if (session) {
    if (query.invite) {
      redirect(`/${locale}/invite/${encodeURIComponent(query.invite)}`);
    }
    const landing = await resolvePostLoginLanding(
      session.user.id,
      session.user.lastVisitedWarehouseId,
    );
    if (landing.nextWarehouseId) {
      redirect(`/${locale}/w/${landing.nextWarehouseId}`);
    }
    redirect(`/${locale}/onboarding`);
  }

  return <SignUpForm locale={locale} inviteToken={query.invite ?? null} />;
}
