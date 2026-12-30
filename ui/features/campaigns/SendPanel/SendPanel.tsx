"use client";
import { ErrorText } from "@/components/ErrorText/ErrorText";
import { api } from "@/lib/api/api";
import type { SegmentDetail, SendResult } from "@/lib/types/types";
import { useAction } from "@/lib/useAction/useAction";
import { useKeptInMemory } from "@/lib/useKept/useKept";

/** Sends the first email to a segment in one go. Follow-ups are sent one by one, in the conversations. Real companies are never contacted: with a test inbox, the emails about them come to us. */
export function SendPanel({ detail: { campaign: { id, stage }, members, sendTo }, refresh }: { detail: SegmentDetail; refresh: () => Promise<void> }) {
  const { busy, error, run } = useAction(`segment.send:${id}`);
  const [result, setResult] = useKeptInMemory<SendResult | null>(`segment.sent:${id}`, null);
  const send = () => void run(async () => { setResult(await api.sendSegment(id)); await refresh(); });
  const testers = members.filter(({ business }) => business.is_test);
  const unsent = testers.filter(({ status }) => status === "pending").length;
  const real = members.length - testers.length;
  // Also in a segment that was sent before there was a test inbox: its companies have no copy yet, so no email came to us.
  const waiting = sendTo ? members.filter(({ business, group }) => !business.is_test && !["joined", "declined"].includes(group)
    && !testers.some((copy) => copy.business.copy_of === business.id)).length : 0;
  if (stage === "ended") return <p className="card">This campaign has ended. Its companies are free for the next one.</p>;
  return (
      <div className="card">
        {stage === "approved" && (sendTo
          ? <p>Every email goes to your own inbox, <strong>{sendTo}</strong>. A test copy stands in for {real === 1 ? "the real company" : `each of the ${real} real companies`}, and no company is ever contacted. Answer an email, and the reply shows up here.</p>
          : <p>No email leaves the app. Send records the message for {testers.length} {testers.length === 1 ? "test entry" : "test entries"}. The {real} real companies stay "prepared, not sent".</p>)}
        {!sendTo && testers.length === 0 && <p className="muted">Add a test entry under Companies first, so that there is somebody who can open the link and join.</p>}
        <div className="row">
          {stage === "approved" && <button className="primary" disabled={busy} onClick={send}>{busy ? "Sending…" : "Send the first email"}</button>}
          {stage === "sent" && waiting + unsent > 0 && <button className="primary" disabled={busy} onClick={send}>Send {waiting + unsent} missing {waiting + unsent === 1 ? "email" : "emails"}</button>}
          {stage === "sent" && sendTo && <button disabled={busy} onClick={() => void run(async () => { await api.checkInbox(); await refresh(); })}>Check for replies</button>}
          {stage === "sent" && sendTo && <span className="muted hint">New replies also show up by themselves, within about a minute.</span>}
        </div>
        {result && (
          <p role="status">Recorded as sent: {result.recorded}{result.queued > 0 && ` · on the way to your inbox: ${result.queued}`}{result.already > 0 && ` · already sent before: ${result.already}`} · prepared, not sent: {result.prepared}
            {result.skipped.length > 0 && ` · skipped: ${result.skipped.map(({ name, reason }) => `${name} (${reason})`).join(", ")}`}</p>
        )}
        <ErrorText>{error}</ErrorText>
      </div>
  );
}
