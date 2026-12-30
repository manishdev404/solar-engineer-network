"use client";
import { useState } from "react";
import { ErrorText } from "@/components/ErrorText/ErrorText";
import { KeptDetails } from "@/components/KeptDetails/KeptDetails";
import { isOnItsWay, Timeline } from "@/features/campaigns/Timeline/Timeline";
import { api } from "@/lib/api/api";
import type { LeadDetail } from "@/lib/types/types";
import { useAction } from "@/lib/useAction/useAction";
import { useEvery } from "@/lib/useEvery/useEvery";
import { useKept } from "@/lib/useKept/useKept";
import { useLoad } from "@/lib/useLoad/useLoad";
import { EmailChoice } from "../EmailChoice/EmailChoice";
import { EmailDraft } from "../EmailDraft/EmailDraft";
import { NextEmail } from "../NextEmail/NextEmail";
import { PassOn } from "../PassOn/PassOn";
import { PasteReply } from "../PasteReply/PasteReply";
import { RegistrationPanel } from "../RegistrationPanel/RegistrationPanel";
import { ResponseBadge } from "../ResponseBadge/ResponseBadge";
import { WelcomePanel } from "../WelcomePanel/WelcomePanel";

/** Why no email can be written now, or null. The backend checks the same. */
function blocked(lead: LeadDetail["lead"]): string | null {
  if (lead.opted_out_at) return "This business opted out, so it cannot be emailed.";
  if (!lead.email) return "This lead has no email address.";
  if (lead.stage === "closed_declined") return "This lead is closed. Open it again to write another email.";
  if (!lead.is_test && (lead.stage === "incomplete" || lead.stage === "data_extracted")) return "This company is on the failure list. An email needs all its details and a score first.";
  if (!lead.is_test && lead.stage === "needs_review") return "Confirm the data above first, then an email can be written.";
  return null;
}

/** The whole conversation with a lead: choose the first email, send it, and then answer what they say. */
export function EmailPanel({ lead: company, reload }: { lead: LeadDetail["lead"]; reload: () => Promise<void> }) {
  // The emails about a real company are kept on its test copy, whether a person or a campaign has sent the first one.
  const lead = company.talk_id ? { ...company, id: company.talk_id, is_test: true } : company;
  const { data, error, reload: reloadEmails } = useLoad(`emails:${lead.id}`, () => api.emails(lead.id));
  const action = useAction(`email.check:${lead.id}`);
  const [found, setFound] = useState<number | null>(null);
  const [choosing, setChoosing] = useKept(`email.choosing:${lead.id}`, false);
  const refresh = async () => { await Promise.all([reload(), reloadEmails()]); };
  useEvery(20_000, Boolean(lead.emailed_at && data?.inboxReady), refresh);
  // An email on its way arrives within seconds.
  useEvery(3_000, data?.emails.some(isOnItsWay) ?? false, reloadEmails);
  if (!data) return <><h2>Conversation</h2><ErrorText>{error}</ErrorText></>;
  const draft = data.emails.find((email) => !email.sent_at);
  const sent = data.emails.filter((email) => email.sent_at);
  const problem = blocked(lead);
  const isPartner = lead.stage === "closed_success";
  const isFirst = !lead.emailed_at && !isPartner;
  const editor = draft && <EmailDraft key={draft.id} leadId={lead.id} draft={draft} isTest={lead.is_test} inbox={data.sendTo} onChange={refresh} />;
  return (
    <>
      <h2>Conversation <ResponseBadge lead={lead} /></h2>
      {company.talk_id && data.sendTo && <p className="muted">These emails go to your own inbox, {data.sendTo}. The company itself is never contacted.</p>}
      {sent.length > 0 && <Timeline emails={sent} refresh={refresh} />}
      {problem && <p className="muted">{problem}</p>}
      {!problem && isFirst && (draft && !choosing
        ? <>{editor}<button onClick={() => setChoosing(true)}>Choose another email</button></>
        : <EmailChoice leadId={lead.id} onChosen={async () => { await refresh(); setChoosing(false); }} />)}
      {!problem && isPartner && editor}
      {!problem && !isFirst && !isPartner && (
        <NextEmail id={lead.id} step={data.step} sent={sent} write={async (note) => { await api.writeNextEmail(lead.id, note); await refresh(); }}>{editor}</NextEmail>
      )}
      {!draft && lead.is_test && !data.sendTo && <PassOn leadId={lead.id} canPass={false} onDone={refresh} />}
      {lead.emailed_at && data.inboxReady && <div className="row">
        <button disabled={action.busy} onClick={() => void action.run(async () => { setFound((await api.checkInbox()).found); await refresh(); })}>{action.busy ? "Checking…" : "Check for replies"}</button>
        {found !== null && <span className="muted">{found === 0 ? "No new reply." : `${found} new ${found === 1 ? "reply" : "replies"}, in all leads.`}</span>}
      </div>}
      {lead.emailed_at && !data.inboxReady && <p className="muted">Replies are not picked up automatically yet. Add IMAP_URL to backend/.env, or paste the reply below.</p>}
      {lead.emailed_at && <PasteReply leadId={lead.id} onSaved={refresh} />}
      {!problem && (data.registration.registeredAt
        ? <WelcomePanel leadId={lead.id} registeredAt={data.registration.registeredAt} kit={data.kit} onChange={refresh} />
        : <KeptDetails name={`registration:${lead.id}`} title="Registration page"><RegistrationPanel lead={lead} link={data.registration.link} onChange={refresh} /></KeptDetails>)}
      <ErrorText>{action.error ?? error}</ErrorText>
    </>
  );
}
