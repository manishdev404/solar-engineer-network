import { isOutdated, type LeadResponse, type NextStep, nextStep } from "@testabc/shared";
import { db, must } from "../../../core/db/db";
import type { CampaignMember } from "../members/members";

export interface CampaignEmail {
  id: string; business_id: string; direction: "out" | "in"; subject: string; body: string; english: string | null; language: string | null; note: string | null;
  sent_at: string | null; created_at: string; response: LeadResponse | null; response_level: string | null; response_quote: string | null;
  delivery: string | null; delivery_error: string | null;
}
/** `sent` is what was said since the approval, oldest first. `draft` is a follow-up that waits for a person. */
export interface Conversation { sent: CampaignEmail[]; draft: CampaignEmail | null; step: NextStep }
export type MemberWithEmails = CampaignMember & Conversation;

const GOT_IT = ["sent", "opened", "ignored", "joined", "opted_out"];

/** A draft from before their last reply does not answer it, so it is left out and has to be written again. */
function split(rows: CampaignEmail[], since: string): Pick<Conversation, "sent" | "draft"> {
  const from = Date.parse(since);
  const sent = rows.filter((one) => one.sent_at && Date.parse(one.sent_at) >= from).sort((a, b) => Date.parse(a.sent_at ?? "") - Date.parse(b.sent_at ?? ""));
  return { sent, draft: rows.find((one) => !one.sent_at && Date.parse(one.created_at) >= from && !isOutdated(one, sent)) ?? null };
}

/** Every member with its whole email timeline in this campaign, and what has to happen next. */
export async function withEmails(campaign: { status: string; approved_at: string | null }, members: CampaignMember[]): Promise<MemberWithEmails[]> {
  const ids = members.filter(({ business }) => business.is_test).map(({ business }) => business.id);
  const since = campaign.status === "sent" ? campaign.approved_at : null;
  const rows = since && ids.length > 0
    ? await must(db().from("lead_emails").select("*").in("business_id", ids).order("created_at")) as CampaignEmail[] : [];
  return members.map((member) => {
    const { sent, draft } = since ? split(rows.filter((one) => one.business_id === member.business.id), since) : { sent: [], draft: null };
    const step = nextStep({ group: member.group, wasSent: member.business.is_test && GOT_IT.includes(member.status), sent });
    return { ...member, sent, step, draft: step === "answer" || step === "remind" ? draft : null };
  });
}
