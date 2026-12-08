import { PageSkeleton } from "@/shared/ui";

export default function OnboardingLoading() {
  return (
    <div className="mx-auto max-w-md py-12">
      <PageSkeleton lines={4} />
    </div>
  );
}
