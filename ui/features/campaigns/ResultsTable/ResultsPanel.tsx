"use client";
import { ErrorText } from "@/components/ErrorText/ErrorText";
import { api } from "@/lib/api/api";
import type { SegmentDetail } from "@/lib/types/types";
import { useAction } from "@/lib/useAction/useAction";
import { SuggestionList } from "../SuggestionList/SuggestionList";
import { ResultsTable } from "./ResultsTable";

/** How the segment did, what to change next time, and the end of the campaign. */
export function ResultsPanel({ detail: { campaign: { id, stage }, metrics, learning }, refresh }: { detail: SegmentDetail; refresh: () => Promise<void> }) {
  const { busy, error, run } = useAction(`segment.results:${id}`);
  const act = (work: () => Promise<unknown>) => void run(async () => { await work(); await refresh(); });
  return (
    <>
      {metrics.total.sent > 0 ? <ResultsTable metrics={metrics} /> : <p className="muted">There are no results yet.</p>}
      {learning && <SuggestionList suggestions={learning.suggestions} />}
      {stage === "sent" && (
        <p className="row">
          {metrics.total.sent > 0 && <button disabled={busy} onClick={() => act(() => api.learn(id))}>{busy ? "Working…" : "Suggest changes for the next campaign"}</button>}
          <button disabled={busy} onClick={() => act(() => api.endSegment(id))}>End this campaign</button>
        </p>
      )}
      <ErrorText>{error}</ErrorText>
    </>
  );
}
