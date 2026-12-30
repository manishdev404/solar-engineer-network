import type { Reward } from "@testabc/shared";
import { db, maybe, must } from "../../../core/db/db";
import { AppError } from "../../../core/errors/errors";

/** The place of one company in a campaign. Its token is the private link in the message. */
export interface Invite {
  id: string; status: string; campaign_id: string; business_id: string;
  campaigns: { status: string; angle: string; rewards: Reward[] };
}

export async function findInvite(token: string): Promise<Invite | null> {
  return await maybe(db().from("campaign_members").select("id, status, campaign_id, business_id, campaigns(status, angle, rewards)")
    .eq("token", token).maybeSingle()) as unknown as Invite | null;
}

interface OpenInvite { id: string; token: string; status: string; business_id: string; campaigns: { status: string; ended_at: string | null; approved_at: string | null } }

/**
 * The newest running campaign that this company got a message from, if there is one. A large campaign is still "approved"
 * while its last emails go out, and the first replies can come in by then.
 */
export async function openInvite(businessId: string): Promise<OpenInvite | null> {
  const rows = await must(db().from("campaign_members").select("id, token, status, business_id, campaigns(status, ended_at, approved_at)")
    .eq("business_id", businessId).in("status", ["sent", "opened", "ignored"])) as unknown as OpenInvite[];
  return rows.filter(({ campaigns }) => ["approved", "sent"].includes(campaigns.status) && !campaigns.ended_at)
    .sort((a, b) => String(b.campaigns.approved_at).localeCompare(String(a.campaigns.approved_at)))[0] ?? null;
}

export function checkOpen({ campaigns }: Invite): void {
  if (!["approved", "sent"].includes(campaigns.status)) throw new AppError(409, "NOT_APPROVED", "This offer is not open.");
}

export async function addEvent(memberId: string, event: "opened" | "ignored" | "opted_out"): Promise<void> {
  const message = await maybe(db().from("messages").select("id").eq("campaign_member_id", memberId)
    .not("sent_at", "is", null).order("sent_at", { ascending: false }).limit(1).maybeSingle());
  if (message) await maybe(db().from("message_events").insert({ message_id: message.id, event }));
}

/** Only the first visit changes the status, so only the first one is counted. */
export async function markOpened({ id }: Invite): Promise<void> {
  const first = await maybe(db().from("campaign_members").update({ status: "opened" }).eq("id", id).in("status", ["sent", "ignored"]).select("id").maybeSingle());
  if (first) await addEvent(id, "opened");
}

/** They get nothing more from us, from any campaign. A member also leaves the leaderboard and the chat. */
export async function optOutInvite({ id, business_id }: Pick<Invite, "id" | "business_id">): Promise<void> {
  const now = new Date().toISOString();
  await maybe(db().from("businesses").update({ opted_out_at: now }).eq("id", business_id).is("opted_out_at", null));
  await maybe(db().from("members").update({ opted_out_at: now }).eq("business_id", business_id).is("opted_out_at", null));
  const changed = await maybe(db().from("campaign_members").update({ status: "opted_out" }).eq("id", id).neq("status", "opted_out").select("id").maybeSingle());
  if (changed) await addEvent(id, "opted_out");
}
