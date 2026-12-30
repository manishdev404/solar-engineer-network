import { benefitFor, nextBenefit } from "@testabc/shared";
import { db, maybe, must } from "../../../core/db/db";

/** What a person who joined sees about themselves. Only the holder of their own link gets it. */
export interface Standing {
  referralCode: string; district: string; points: number; position: number; benefit: string;
  next: { label: string; missing: number } | null;
  /** Opens the group chat for this member. */
  chatToken: string;
}

interface Member { referral_code: string; district: string; chat_token: string; point_events: { points: number }[] }

/** A member is found by the invitation of a campaign, or by the company that registered. */
export async function standingOf(column: "campaign_member_id" | "business_id", id: string): Promise<Standing | null> {
  const member = await maybe(db().from("members").select("referral_code, district, chat_token, point_events(points)")
    .eq(column, id).is("opted_out_at", null).maybeSingle()) as unknown as Member | null;
  if (!member) return null;
  const points = member.point_events.reduce((sum, event) => sum + event.points, 0);
  const ahead = await must(db().from("leaderboard").select("points").eq("district", member.district).gt("points", points));
  return {
    referralCode: member.referral_code, district: member.district, points, position: ahead.length + 1,
    benefit: benefitFor(points), next: nextBenefit(points), chatToken: member.chat_token,
  };
}
