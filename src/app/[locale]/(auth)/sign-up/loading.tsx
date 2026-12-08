import { PageSkeleton } from "@/shared/ui";

export default function SignUpLoading() {
  return (
    <div className="mx-auto max-w-md py-12">
      <PageSkeleton lines={5} />
    </div>
  );
}
