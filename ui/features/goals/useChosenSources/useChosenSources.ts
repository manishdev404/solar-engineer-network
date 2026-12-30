"use client";
import type { GoalSources } from "@testabc/shared";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect } from "react";
import { useKept } from "@/lib/useKept/useKept";

const NONE: GoalSources = { datasetIds: [], runIds: [] };

/** The chosen lists and maps. A link such as /goals?datasetId=… starts with that one. */
export function useChosenSources() {
  const router = useRouter();
  const path = usePathname();
  const address = useSearchParams();
  const [sources, setSources, clear] = useKept("goal.sources", NONE);
  const datasetId = address.get("datasetId");
  const runId = address.get("runId");
  useEffect(() => {
    if (!datasetId && !runId) return;
    setSources({ datasetIds: datasetId ? [datasetId] : [], runIds: runId ? [runId] : [] });
    router.replace(path);
  }, [datasetId, runId, setSources, router, path]);
  return { sources, setSources, clear };
}
