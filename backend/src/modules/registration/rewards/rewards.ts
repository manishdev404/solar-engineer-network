import type { Reward } from "@testabc/shared";
import { audit, db, maybe } from "../../../core/db/db";
import { describeError } from "../../../core/errors/errors";

/** The paid extras of an offer. The kit is given on its own. A refused reward must never stop someone from joining. */
export async function giveRewards(memberId: string, campaignId: string, rewards: Reward[]): Promise<void> {
  for (const { kind, amount } of rewards.filter((one) => one.amount > 0 && one.kind !== "joining_kit")) {
    try {
      await maybe(db().from("rewards_issued").insert({ member_id: memberId, campaign_id: campaignId, kind, amount }));
    } catch (error) {
      await audit("system", "reward_refused", "member", memberId, {
        campaignId, reward: { kind, amount }, reason: String(describeError(error).body.message),
      });
    }
  }
}
