import { redirect } from "next/navigation";
import { getSession, SignInForm } from "@/modules/auth";
import { resolvePostLoginLanding } from "@/modules/warehouses";

export const dynamic = "force-dynamic";

export default async function SignInPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ invite?: string; error?: string }>;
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

  return (
    <SignInForm
      locale={locale}
      inviteToken={query.invite ?? null}
      initialErrorKey={
        query.error === "unverified_email_collision" || query.error === "account_not_linked"
          ? "errors.reasons.auth_unverified_email_collision"
          : null
      }
    />
  );
}
