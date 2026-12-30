import { isStop, type MemberAnswer, readReplySchema } from "@testabc/shared";
import { callAi } from "../../../core/aiClient/aiClient";
import { audit, db, maybe } from "../../../core/db/db";
import { AppError } from "../../../core/errors/errors";
import { addEvent, openInvite, optOutInvite } from "../invites/invites";

const READ_MS = 120_000;
type Reading = { response: string } | "stop" | "no_answer";

/** "Stop" is understood by code, so that nobody has to wait for an AI to be left alone. */
async function read(answer: MemberAnswer): Promise<Reading> {
  if ("answer" in answer) return answer.answer === "stop" || answer.answer === "no_answer" ? answer.answer : { response: answer.answer };
  if (isStop(answer.text)) return "stop";
  const reading = readReplySchema.parse(await callAi("/emails/read", { text: answer.text }, READ_MS));
  return reading.wantsNoMore ? "stop" : { response: reading.response };
}

/** A reply that came by email also counts for the campaign it answers. The AI has read it already. */
export async function noteReply(businessId: string, text: string, reading: { response: string; wantsNoMore: boolean }): Promise<void> {
  const invite = await openInvite(businessId);
  if (!invite) return;
  await maybe(db().from("campaign_members").update({ response: reading.wantsNoMore ? "not_interested" : reading.response, response_text: text, responded_at: new Date().toISOString() }).eq("id", invite.id));
  if (reading.wantsNoMore) await optOutInvite(invite);
}

/** Writes down what one company answered. A person pastes the words in, or chooses the answer. */
export async function recordAnswer(campaignId: string, memberId: string, answer: MemberAnswer, actor: string): Promise<{ response: string }> {
  const member = await maybe(db().from("campaign_members").select("id, status, business_id").eq("id", memberId).eq("campaign_id", campaignId).maybeSingle());
  if (!member) throw new AppError(404, "NOT_FOUND", "This company is not in this campaign.");
  if (!["sent", "opened", "ignored"].includes(member.status)) throw new AppError(409, "NOT_SENT", "Only a company that got the message, and has not joined or opted out, can have an answer.");
  const reading = await read(answer);
  const text = "text" in answer ? answer.text : null;
  if (reading === "stop") {
    await maybe(db().from("campaign_members").update({ response: "not_interested", response_text: text, responded_at: new Date().toISOString() }).eq("id", memberId));
    await optOutInvite({ id: memberId, business_id: member.business_id });
  } else if (reading === "no_answer") {
    if (member.status !== "sent") throw new AppError(409, "HAS_REACTED", "This company has opened the link, so it did react.");
    await maybe(db().from("campaign_members").update({ status: "ignored" }).eq("id", memberId).eq("status", "sent"));
    await addEvent(memberId, "ignored");
  } else {
    await maybe(db().from("campaign_members").update({ response: reading.response, response_text: text, responded_at: new Date().toISOString() }).eq("id", memberId));
  }
  const response = typeof reading === "string" ? reading : reading.response;
  await audit(actor, "record_answer", "campaign", campaignId, { memberId, response, byHand: text === null });
  return { response };
}
