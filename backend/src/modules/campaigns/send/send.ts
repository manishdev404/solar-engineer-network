import { buildMessage } from "@testabc/shared";
import { audit, db, DbError, maybe, must } from "../../../core/db/db";
import { AppError } from "../../../core/errors/errors";
import { makeTestCopy } from "../../testers/copy/copy";
import { deliver } from "../deliver/deliver";
import { isAllowedTester, testInbox } from "../mailer/mailer";
import { type CampaignMember, campaignMembers } from "../members/members";
import { getCampaign, getTemplates } from "../service/campaigns.service";

/** `queued` is how many of the recorded ones are on their way to our test inbox. */
export interface SendResult { recorded: number; queued: number; prepared: number; already: number; skipped: { name: string; reason: string }[] }
const PREPARED = "A real company is never contacted in this test";

function reasonToSkip({ business, status, group }: CampaignMember): string | null {
  if (business.opted_out_at || status === "opted_out") return "opted out";
  if (group === "joined") return "joined already";
  if (group === "declined") return "said no";
  if (!isAllowedTester(business.email)) return "its email is not in ALLOWED_TEST_EMAILS";
  return null;
}

/**
 * The id of the new record, or null when there was one before. A second click then does nothing.
 * "shared" means that a person passes it on, and "email" that it went to our test inbox.
 */
async function record(memberId: string, message: { channel: "email" | "shared"; language: string; body: string; metadata: object }): Promise<string | null> {
  const before = await must(db().from("messages").select("id").eq("campaign_member_id", memberId).eq("kind", "first").in("channel", ["email", "shared"]).limit(1));
  if (before.length > 0) return null;
  try {
    const { id } = await must(db().from("messages").insert({ campaign_member_id: memberId, kind: "first", ...message, sent_at: new Date().toISOString() }).select("id").single());
    return id;
  } catch (error) {
    if (error instanceof DbError && error.code === "23505") return null;
    throw error;
  }
}

/** Adds the test copy of every real company that may still be written to, so that its email comes to us instead. */
async function addCopies(campaignId: string, members: CampaignMember[], inbox: string): Promise<void> {
  for (const { business } of members) {
    if (business.is_test || business.opted_out_at || business.closed_as) continue;
    const copy = await makeTestCopy(business.id, inbox);
    await maybe(db().from("campaign_members").upsert({ campaign_id: campaignId, business_id: copy.id }, { onConflict: "campaign_id,business_id", ignoreDuplicates: true }));
  }
}

/**
 * Sends the first email to a whole segment in one go. What follows is written for each company, in followUp.ts. A real company always stays "prepared, not sent", and the database refuses a message
 * to it as well. With a test inbox, its test copy gets the email, which means that it comes to us. Without one, no email
 * leaves the app and the messages of the test entries are only recorded.
 */
export async function sendSegment(id: string, actor: string): Promise<SendResult> {
  const campaign = await getCampaign(id);
  if (!["approved", "sent"].includes(campaign.status)) throw new AppError(409, "NOT_APPROVED", "Approve this segment first.");
  if (campaign.ended_at) throw new AppError(409, "ENDED", "This campaign has ended.");
  const inbox = testInbox();
  const templates = await getTemplates(id);
  if (inbox) await addCopies(id, await campaignMembers(campaign), inbox);
  const members = await campaignMembers(campaign);

  const result: SendResult = { recorded: 0, queued: 0, prepared: 0, already: 0, skipped: [] };
  for (const member of members) {
    const { business, link } = member;
    if (!business.is_test) {
      await maybe(db().from("campaign_members").update({ status: "held", hold_reason: PREPARED }).eq("id", member.id).eq("status", "pending"));
      result.prepared++;
      continue;
    }
    const reason = reasonToSkip(member);
    const template = templates.find((one) => one.language === business.language) ?? templates.find((one) => one.language === "en");
    if (reason || !template || !link) { result.skipped.push({ name: business.name, reason: reason ?? "there is no message for it" }); continue; }
    const { email, subject } = buildMessage(template, { name: business.name, link, found: member.found });
    const messageId = await record(member.id, { channel: inbox ? "email" : "shared", language: template.language, body: email, metadata: { subject } });
    if (messageId) {
      try {
        await deliver({ business, language: template.language, subject, text: email, approved: { at: campaign.approved_at, by: campaign.approved_by } });
        if (inbox) result.queued++;
      } catch (error) {
        // Nothing half done stays, so that Send can be pressed again.
        await maybe(db().from("messages").delete().eq("id", messageId));
        throw error;
      }
    }
    if (messageId) await maybe(db().from("message_events").insert({ message_id: messageId, event: "sent" }));
    result[messageId ? "recorded" : "already"]++;
    // Also when the message was there already, in case the server stopped between these steps.
    await maybe(db().from("campaign_members").update({ status: "sent" }).eq("id", member.id).eq("status", "pending"));
  }
  await maybe(db().from("campaigns").update({ status: "sent" }).eq("id", id).eq("status", "approved"));
  await audit(actor, "send_first", "campaign", id, { ...result });
  return result;
}
