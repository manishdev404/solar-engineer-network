"use client";
import { usePathname, useRouter } from "next/navigation";
import { useCallback } from "react";

/** Opens a page when an action ends, but never pulls a person away who went to another tab in the meantime. */
export function useOpenPage() {
  const router = useRouter();
  const path = usePathname();
  return useCallback((href: string) => { if (window.location.pathname === path) router.push(href); }, [router, path]);
}
