"use client";
import { type EmailText, emailTextSchema } from "@testabc/shared";
import { ErrorText } from "@/components/ErrorText/ErrorText";
import { api } from "@/lib/api/api";
import { when } from "@/lib/format/format";
import type { LeadEmail } from "@/lib/types/types";
import { useAction } from "@/lib/useAction/useAction";
import { useKept } from "@/lib/useKept/useKept";
import { EnglishText } from "../EnglishText/EnglishText";
import { PassOn } from "../PassOn/PassOn";
import { SendToInbox } from "../SendToInbox/SendToInbox";
import { SubjectField } from "../SubjectField/SubjectField";

/** The AI wrote it, and a person reads, changes and approves it. An approved one can only be sent to our own inbox. */
export function EmailDraft({ leadId, draft, isTest, inbox, onChange }: { leadId: string; draft: LeadEmail; isTest: boolean; inbox: string | null; onChange: () => Promise<void> }) {
  // Only what the person changed is kept. Without changes the saved draft is shown.
  const [edits, setEdits, clearEdits] = useKept<Partial<EmailText>>(`email.edits:${draft.id}`, {});
  const { subject, body } = { subject: draft.subject, body: draft.body, ...edits };
  const { busy, error, run } = useAction(`email.save:${draft.id}`);
  const edited = subject !== draft.subject || body !== draft.body;
  const save = (keep: typeof api.saveEmail) => void run(async () => { await keep(leadId, { draftId: draft.id, ...emailTextSchema.parse({ subject, body }) }); await onChange(); clearEdits(); });
  return (
    <div className="card">
      <p>{draft.approved_at && !edited ? <span className="badge ok">Approved {when(draft.approved_at)}</span> : <span className="badge incomplete">A person must check this</span>}
        <span className="muted"> {inbox ? `Send puts it in your own inbox, ${inbox}. The company is never contacted.` : `To ${draft.address}. Emails are switched off, so nothing is sent to anyone.`}</span></p>
      <SubjectField subject={subject} language={draft.language} onChange={(value) => setEdits({ ...edits, subject: value })} />
      <label>Email<textarea rows={11} lang={draft.language ?? "en"} value={body} maxLength={3000} onChange={(e) => setEdits({ ...edits, body: e.target.value })} /></label>
      <EnglishText id={draft.id} title="In English, as the AI wrote it (without your changes)" text={draft.english} />
      <div className="row">
        <button className="primary" disabled={busy || (Boolean(draft.approved_at) && !edited)} onClick={() => save(api.approveEmail)}>I have read it, approve</button>
        <button disabled={busy || !edited} onClick={() => save(api.saveEmail)}>Save without approving</button>
        {inbox && draft.approved_at && !edited && <SendToInbox leadId={leadId} inbox={inbox} onDone={onChange} />}
        {!inbox && isTest && draft.approved_at && !edited && <PassOn leadId={leadId} canPass onDone={onChange} />}
      </div>
      <ErrorText>{error}</ErrorText>
    </div>
  );
}
