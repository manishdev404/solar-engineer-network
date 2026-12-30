"use client";
import { type EmailText, emailTextSchema } from "@testabc/shared";
import { ErrorText } from "@/components/ErrorText/ErrorText";
import { EnglishText } from "@/features/leads/EnglishText/EnglishText";
import { NextEmail } from "@/features/leads/NextEmail/NextEmail";
import { SubjectField } from "@/features/leads/SubjectField/SubjectField";
import { api } from "@/lib/api/api";
import type { CampaignEmail, Member } from "@/lib/types/types";
import { useAction } from "@/lib/useAction/useAction";
import { useKept } from "@/lib/useKept/useKept";

interface Props { segmentId: string; member: Member; sendTo: string | null; refresh: () => Promise<void> }

/** The text of a follow-up. A person reads it, can change it, and sends it. */
function Draft({ segmentId, member, sendTo, refresh, draft }: Props & { draft: CampaignEmail }) {
  const [edits, setEdits, clear] = useKept<Partial<EmailText>>(`followUp.edits:${draft.id}`, {});
  const { busy, error, run } = useAction(`followUp.send:${draft.id}`);
  const { subject, body } = { subject: draft.subject, body: draft.body, ...edits };
  const send = () => void run(async () => {
    try { await api.sendFollowUp(segmentId, member.id, { draftId: draft.id, ...emailTextSchema.parse({ subject, body }) }); clear(); } finally { await refresh(); }
  });
  return (
    <>
      <SubjectField subject={subject} language={draft.language} onChange={(value) => setEdits({ ...edits, subject: value })} />
      <label>Email<textarea lang={draft.language ?? undefined} rows={12} maxLength={3000} value={body} onChange={(e) => setEdits({ ...edits, body: e.target.value })} /></label>
      <EnglishText id={draft.id} title="In English, as the AI wrote it" text={draft.english} />
      <div className="row"><button className="primary" disabled={busy} onClick={send}>{busy ? "Sending…" : "Approve and send"}</button>
        <span className="muted hint">{sendTo ? `It goes to your own inbox, ${sendTo}.` : "It is only recorded. No email leaves the app."}</span></div>
      <ErrorText>{error}</ErrorText>
    </>
  );
}

/** What comes next with one company of a campaign. */
export function FollowUp(props: Props) {
  const { segmentId, member: { id, step, sent, draft }, refresh } = props;
  return (
    <NextEmail id={id} step={step} sent={sent} write={async (note) => { await api.writeFollowUp(segmentId, id, note); await refresh(); }}>
      {draft && <Draft key={draft.id} {...props} draft={draft} />}
    </NextEmail>
  );
}
