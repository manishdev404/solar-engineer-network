"use client";
import type { LeadMove, Stage } from "@testabc/shared";
import { ErrorText } from "@/components/ErrorText/ErrorText";
import { api } from "@/lib/api/api";
import { label } from "@/lib/format/format";
import type { LeadDetail } from "@/lib/types/types";
import { useAction } from "@/lib/useAction/useAction";

const REVIEW: [LeadMove, string] = ["reviewed", "The data is correct"];
const OPEN: [LeadMove, string][] = [["closed_success", "Mark as our partner"], ["closed_declined", "Mark as declined"]];
const CLOSED: [LeadMove, string][] = [["reopen", "Open again as a lead"]];
const HINTS: Record<Stage, string> = {
  incomplete: "It is on the failure list. \"Look again\" there searches the map, its website and the web once more.",
  data_extracted: "All details are there, but it has no score. \"Look again\" on the failure list scores it.",
  needs_review: "The sources disagree. Compare them under Proof at the end of this page, then confirm.",
  ready: "Read the profile and the score, then generate an email below.",
  email_draft: "The AI wrote an email. Read it below, change what is wrong, and approve it.",
  email_approved: "A person approved the email. It is under Conversation below. It can only go to our own test inbox, never to the company.",
  email_sent: "Paste the answer below when it comes. After a clear yes, the registration email is written for you to check.",
  replied: "Read the answer below. The company becomes our partner when it fills in the registration page, or when you mark it here.",
  closed_success: "It registered, or somebody of our team marked it as our partner. A new contract is added to it, and makes no new lead.",
  closed_declined: "It said no. It gets no new invitation.",
};

/** What a person decides about the company. None of these buttons sends a message. */
export function StageActions({ lead, reload }: { lead: LeadDetail["lead"]; reload: () => Promise<void> }) {
  const { busy, error, run } = useAction();
  // A tester has no data to complete, so only the steps after the email are of use.
  if (lead.is_test && !lead.emailed_at) return null;
  const isClosed = lead.stage === "closed_success" || lead.stage === "closed_declined";
  return (
    <section className="card">
      <h2>Next step</h2>
      {!lead.is_test && lead.missing.length > 0 && <p>Still missing: {lead.missing.map((field) => (field === "pincode" ? "PIN code" : label(field))).join(", ")}</p>}
      <p className="muted">{lead.opted_out_at ? "This business opted out, so the lead stays closed." : HINTS[lead.stage]}</p>
      {lead.needs_review && <p><strong>To review: {lead.review_reasons.join(", ")}</strong></p>}
      {!lead.opted_out_at && (
        <div className="row">{(isClosed ? CLOSED : lead.stage === "needs_review" ? [REVIEW, ...OPEN] : OPEN).map(([to, text], i) => (
          <button key={to} className={i === 0 ? "primary" : undefined} disabled={busy}
            onClick={() => void run(async () => { await api.moveLead(lead.talk_id ?? lead.id, to); await reload(); })}>{text}</button>
        ))}</div>
      )}
      <ErrorText>{error}</ErrorText>
    </section>
  );
}
