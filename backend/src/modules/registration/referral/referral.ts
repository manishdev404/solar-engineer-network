import { POINTS, type Reward } from "@testabc/shared";
import { db, maybe, must } from "../../../core/db/db";
import { AppError } from "../../../core/errors/errors";
import { giveRewards } from "../rewards/rewards";

export interface Referrer { id: string; phone: string; business_id: string | null; campaign_id: string | null }

/** Checked before anything is saved, so that a wrong code can still be corrected. */
export async function findReferrer(code: string | null, self: { phone: string | null; businessId: string }): Promise<Referrer | null> {
  if (!code) return null;
  const referrer = await maybe(db().from("members").select("id, phone, business_id, campaign_id")
    .eq("referral_code", code).is("opted_out_at", null).maybeSingle()) as Referrer | null;
  if (!referrer) throw new AppError(400, "BAD_REFERRAL", "This referral code was not found.");
  if (referrer.phone === self.phone || referrer.business_id === self.businessId) throw new AppError(400, "SELF_REFERRAL", "You cannot refer yourself.");
  return referrer;
}

/** Points for the one who referred, and the bonus if the campaign they came from has one. Only the first time. */
export async function thankReferrer(referrer: Referrer, memberId: string): Promise<void> {
  const first = await maybe(db().from("members").update({ referred_by: referrer.id }).eq("id", memberId).is("referred_by", null).select("id").maybeSingle());
  if (!first) return;
  await maybe(db().from("point_events").insert({ member_id: referrer.id, reason: "referral joined", points: POINTS.referralJoins }));
  if (!referrer.campaign_id) return;
  const campaign = await must(db().from("campaigns").select("rewards").eq("id", referrer.campaign_id).single());
  await giveRewards(referrer.id, referrer.campaign_id, (campaign.rewards as Reward[]).filter(({ kind }) => kind === "referral_bonus"));
}
