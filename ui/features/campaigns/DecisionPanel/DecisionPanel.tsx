"use client";
import { ErrorText } from "@/components/ErrorText/ErrorText";
import { KeptDetails } from "@/components/KeptDetails/KeptDetails";
import { api } from "@/lib/api/api";
import type { SegmentDetail } from "@/lib/types/types";
import { useAction } from "@/lib/useAction/useAction";
import { useKept } from "@/lib/useKept/useKept";
import type { SegmentEdits } from "../SegmentView/SegmentView";

/** Every human decision before a segment is sent. The one that is next comes first. */
export function DecisionPanel({ campaign: { id, stage }, edits, unsaved, refresh, onSaved, onDropped }: {
  campaign: SegmentDetail["campaign"]; edits: SegmentEdits; unsaved: boolean; refresh: () => Promise<void>; onSaved: () => Promise<void>; onDropped: () => void;
}) {
  const [reason, setReason, clearReason] = useKept(`segment.reason:${id}`, "");
  const { busy, error, run } = useAction(`segment.decide:${id}`);
  const act = (work: () => Promise<unknown>) => void run(async () => { await work(); await refresh(); });
  if (["sent", "ended"].includes(stage)) return null;
  const canReject = ["choose", "write_rest", "review"].includes(stage);
  return (
    <>
      {stage === "review" && (
        <div className="card row">
          {unsaved ? (
            <><button className="primary" disabled={busy} onClick={() => void run(async () => { await api.editSegment(id, edits); await onSaved(); })}>Save changes</button>
              <button disabled={busy} onClick={onDropped}>Undo changes</button><span className="muted hint">Save your changes before you approve.</span></>
          ) : (
            <><button className="primary" disabled={busy} onClick={() => act(() => api.approve(id))}>Approve</button>
              <span className="muted hint">Read the email, the companies and the offer first. Nothing is sent by approving.</span></>
          )}
        </div>
      )}
      {["approved", "rejected"].includes(stage) && <button disabled={busy} onClick={() => act(() => api.backToDraft(id))}>Back to draft</button>}
      {canReject && (
        <KeptDetails name={`segment.reject:${id}`} title="Reject this segment">
          <div className="row">
            <label>Reason<input value={reason} onChange={(e) => setReason(e.target.value)} /></label>
            <button disabled={busy || reason.trim().length < 3} onClick={() => act(async () => { await api.reject(id, reason); clearReason(); })}>Reject</button>
          </div>
        </KeptDetails>
      )}
      <ErrorText>{error}</ErrorText>
    </>
  );
}
