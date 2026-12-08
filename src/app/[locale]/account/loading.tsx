import { PageSkeleton } from "@/shared/ui";

export default function AccountLoading() {
  return (
    <div className="mx-auto max-w-2xl py-8">
      <PageSkeleton lines={6} />
    </div>
  );
}
