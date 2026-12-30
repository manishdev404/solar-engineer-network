"use client";
import { createContext, type ReactNode, useContext } from "react";
import { api } from "@/lib/api/api";
import type { SavedHandCheck } from "@/lib/types/types";
import { useLoad } from "@/lib/useLoad/useLoad";

const WANTED = 25;
const Saved = createContext<{ checks: SavedHandCheck[] | null; reload: () => Promise<void> }>({ checks: null, reload: async () => {} });
export const useHandChecks = () => useContext(Saved);

/** Loads the marks once for all buttons on a page. */
export function HandChecks({ children }: { children: ReactNode }) {
  const { data, reload } = useLoad("handChecks", api.handChecks);
  return <Saved.Provider value={{ checks: data, reload }}>{children}</Saved.Provider>;
}

/** How many AI outputs were checked by hand in all, and how many were right. */
export function HandCheckCount() {
  const { checks } = useHandChecks();
  if (!checks) return null;
  const right = checks.filter(({ isCorrect }) => isCorrect).length;
  const of = (type: SavedHandCheck["outputType"]) => checks.filter(({ outputType }) => outputType === type).length;
  return (
    <p role="status"><strong>Checked by hand: {checks.length} of {WANTED}{checks.length > 0 && ` · ${right} right, ${checks.length - right} wrong`}</strong>
      <span className="muted"> In all companies: {of("extraction")} records, {of("check")} checks, {of("duplicate")} duplicates, {of("segment")} segments.</span></p>
  );
}
