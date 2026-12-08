"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

export function RoleClampedSync({ pending }: { readonly pending: boolean }) {
  const router = useRouter();
  const refreshedRef = useRef(false);

  useEffect(() => {
    if (pending && !refreshedRef.current) {
      refreshedRef.current = true;
      router.refresh();
    }
  }, [pending, router]);

  return null;
}
