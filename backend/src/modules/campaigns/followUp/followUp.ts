import { type EmailText, type NextStep, type RegistrationEmail } from "@testabc/shared";
import { audit } from "../../../core/db/db";
import { AppError } from "../../../core/errors/errors";
import { approveDraft, draftFollowUp, passOn, sendDraft } from "../../emails/service/emails.service";
import { type MemberWithEmails, withEmails } from "../conversation/conversation";
import { testInbox } from "../mailer/mailer";
import { campaignMembers } from "../members/members";
import { getCampaign } from "../service/campaigns.service";

const NOT_NOW: Partial<Record<NextStep, string>> = {
  not_sent: "Send the first email before a follow-up.",
  reading: "The AI has not read their reply yet. A follow-up has to answer it, so wait a moment.",
  waiting: "Our last email has no answer yet. Wait for their reply.",
  closed: "This company has joined or said no, so it gets no follow-up.",
};

/** The company, if a follow-up may be written to it now. */
async function memberToFollow(campaignId: string, memberId: string): Promise<MemberWithEmails> {
  const campaign = await getCampaign(campaignId);
  if (campaign.status !== "sent") throw new AppError(409, "NOT_SENT", "Send the first email before a follow-up.");
  if (campaign.ended_at) throw new AppError(409, "ENDED", "This campaign has ended.");
  const member = (await withEmails(campaign, await campaignMembers(campaign))).find((one) => one.id === memberId);
  if (!member) throw new AppError(404, "NOT_FOUND", "This company is not in this campaign.");
  if (!member.business.is_test) throw new AppError(403, "REAL_BUSINESS_CANNOT_BE_MESSAGED", "A real company is never contacted. Its test copy gets the emails.");
  const reason = NOT_NOW[member.step];
  if (reason) throw new AppError(409, "NO_FOLLOW_UP_NOW", reason);
  return member;
}

/** Writes the next email for one company, from what was said until now. Nothing is sent. */
export async function writeFollowUp(campaignId: string, memberId: string, options: RegistrationEmail, actor: string): Promise<{ id: string }> {
  const { business, sent } = await memberToFollow(campaignId, memberId);
  const last = sent.at(-1);
  const { id } = await draftFollowUp(business.id, last?.direction === "in" ? last.response : null, options, actor);
  return { id };
}

/** A person has read these words and sends them. A reply that came in between makes the draft old, and it is not sent. */
export async function sendFollowUp(campaignId: string, memberId: string, { draftId, ...text }: EmailText & { draftId: string }, actor: string): Promise<void> {
  const { business, draft } = await memberToFollow(campaignId, memberId);
  if (draft?.id !== draftId) throw new AppError(409, "OLD_DRAFT", "This follow-up is out of date, because the conversation has moved on. Write it again.");
  await approveDraft(business.id, text, actor);
  if (testInbox()) await sendDraft(business.id, actor);
  else await passOn(business.id, actor);
  await audit(actor, "send_follow_up", "campaign", campaignId, { memberId, emailId: draftId });
}
