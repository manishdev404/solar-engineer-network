import { db, maybe } from "../../../core/db/db";
import { nudgeQueue, QUEUED } from "../../emails/queue/queue";
import { newMessageId, testInbox } from "../mailer/mailer";

export interface CampaignEmail {
  business: { id: string; name: string; email: string | null }; language: string; subject: string; text: string;
  /** The approval of the campaign. It covers these exact words. */
  approved: { at: string | null; by: string | null };
}

/**
 * Puts a campaign email in the queue for our test inbox, or only writes it down when there is none. In both cases it is saved in the
 * conversation of the test entry, so that a reply is found and read, and a follow-up can go on from it. The database checks the rules when it is saved.
 */
export async function deliver({ business, language, subject, text, approved }: CampaignEmail): Promise<void> {
  const [inbox, now] = [testInbox(), new Date().toISOString()];
  const messageId = inbox ? newMessageId() : null;
  await maybe(db().from("lead_emails").insert({
    business_id: business.id, direction: "out", sent_by: inbox ? "app" : "person", address: inbox ?? business.email ?? "unknown", subject, body: text, language, message_id: messageId,
    sent_at: now, approved_at: approved.at, approved_by: approved.by, ...(inbox && QUEUED),
  }));
  await maybe(db().from("businesses").update({ emailed_at: now, updated_at: now }).eq("id", business.id));
  if (inbox) nudgeQueue();
}
