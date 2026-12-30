"use client";
import type { MemberAnswer } from "@testabc/shared";
import { ErrorText } from "@/components/ErrorText/ErrorText";
import { KeptDetails } from "@/components/KeptDetails/KeptDetails";
import { api } from "@/lib/api/api";
import type { Member } from "@/lib/types/types";
import { useAction } from "@/lib/useAction/useAction";
import { useKept } from "@/lib/useKept/useKept";

/** A reply that came another way: pasted in, so that it joins the timeline and the AI reads it, or a no that was said by phone. */
export function AnswerForm({ segmentId, member, refresh }: { segmentId: string; member: Member; refresh: () => Promise<void> }) {
  const [text, setText, clear] = useKept(`answer:${member.id}`, "");
  const { busy, error, run } = useAction(`answer.save:${member.id}`);
  const act = (work: () => Promise<unknown>) => void run(async () => { await work(); await refresh(); });
  const save = (answer: MemberAnswer) => act(() => api.answerOf(segmentId, member.id, answer));
  if (!["sent", "opened", "ignored"].includes(member.status) || member.sent.length === 0) return null;
  return (
    <KeptDetails name={`answer:${member.id}`} title="They answered another way">
      <form onSubmit={(event) => { event.preventDefault(); act(async () => { await api.pasteReply(member.business.id, text); clear(); }); }}>
        <label>Paste what they wrote<textarea rows={3} required maxLength={5000} value={text} onChange={(e) => setText(e.target.value)} /></label>
        <button disabled={busy}>{busy ? "Reading…" : "Add to the timeline"}</button>
      </form>
      <div className="row">
        <button disabled={busy} onClick={() => save({ answer: "not_interested" })}>Said no</button>
        <button disabled={busy} onClick={() => save({ answer: "stop" })}>Wants no messages</button>
      </div>
      <ErrorText>{error}</ErrorText>
    </KeptDetails>
  );
}
