"use client";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect } from "react";
import { put, useJsonStore } from "../stores/stores";

/**
 * A link such as /leads?datasetId=… starts a fresh filter. The address is plain again after that,
 * so that coming back shows the filter as the person left it. False until the link is taken over.
 */
export function useLinkFilter(key: string, empty: object): boolean {
  const router = useRouter();
  const path = usePathname();
  const address = useSearchParams();
  const runId = address.get("runId") ?? "";
  const datasetId = address.get("datasetId") ?? "";
  const waiting = Boolean(runId || datasetId);
  useEffect(() => {
    if (!waiting) return;
    put(useJsonStore, key, { ...empty, runId, datasetId });
    router.replace(path);
  }, [waiting, key, empty, runId, datasetId, router, path]);
  return !waiting;
}
