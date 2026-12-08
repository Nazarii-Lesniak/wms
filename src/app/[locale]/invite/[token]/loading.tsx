import { PageSkeleton } from "@/shared/ui";

export default function InviteLoading() {
  return (
    <div className="mx-auto max-w-md py-12">
      <PageSkeleton lines={4} />
    </div>
  );
}
