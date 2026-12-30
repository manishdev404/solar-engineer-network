"use client";
import type { LeadResponse, NextStep } from "@testabc/shared";
import type { ReactNode } from "react";
import { ErrorText } from "@/components/ErrorText/ErrorText";
import type { CampaignEmail } from "@/lib/types/types";
import { useAction } from "@/lib/useAction/useAction";
import { useKept } from "@/lib/useKept/useKept";

const TO_ANSWER: Record<LeadResponse, string> = {
  interested: "They are interested. The follow-up thanks them and explains how to register.",
  question: "They have a question. The follow-up answers it first.",
  undecided: "They are not sure yet. The follow-up takes up their reason, without pressure.",
  unclear: "It is not clear what they want. The follow-up asks one simple question.",
  not_interested: "They said no.",
};
const NOTHING_TO_DO: Partial<Record<NextStep, string>> = {
  waiting: "We wrote last. You can write again when they reply.", reading: "The AI is reading their reply. The follow-up comes after that.",
  not_sent: "The first email has not been sent to this company yet.", closed: "This conversation is finished. No follow-up is sent.",
};

/** What comes next after the first email. A follow-up is written only when it is its turn, and from what they said. `children` is the draft, if there is one. */
export function NextEmail({ id, step, sent, children, write }: {
  id: string; step: NextStep; sent: CampaignEmail[]; children: ReactNode; write: (note: string | null) => Promise<void>;
}) {
  const [note, setNote, clearNote] = useKept(`followUp.note:${id}`, "");
  const { busy, error, run } = useAction(`followUp.write:${id}`);
  const nothing = NOTHING_TO_DO[step];
  if (nothing) return <p className="muted">{nothing}</p>;
  const last = sent.at(-1);
  const isReply = last?.direction === "in";
  return (
    <section className="card" aria-label="Follow-up">
      <strong>{children ? "Follow-up, ready for you to check" : "Next: follow-up"}</strong>
      <p className="muted">{isReply && last.response ? TO_ANSWER[last.response] : "They have not replied yet. You can wait, or send one friendly reminder. If they reply first, it is written again to fit their answer."}</p>
      {children}
      <label>{children ? "Not right? Say what should be different" : "Anything it should mention? (optional)"}
        <input value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} placeholder="Training starts in January" /></label>
      <button className={children ? undefined : "primary"} disabled={busy} onClick={() => void run(async () => { await write(note.trim() || null); clearNote(); })}>
        {busy ? "Writing…" : children ? "Write it again" : isReply ? "Write the follow-up" : "Write a reminder"}</button>
      <ErrorText>{error}</ErrorText>
    </section>
  );
}
