import { amountsToName, templateProblems } from "@testabc/shared";
import { db, maybe } from "../../../core/db/db";
import { AppError } from "../../../core/errors/errors";
import { busyCompanies } from "../../goals/companies/companies";
import { campaignMembers } from "../members/members";
import { extrasOf, offerWith } from "../offer/offer";
import { getDraft, getTemplates, languagesOf, moveCampaign } from "../service/campaigns.service";

/** Everything that must be true before a person can approve. The database checks the limits again. */
export async function approve(id: string, userId: string | undefined): Promise<void> {
  const campaign = await getDraft(id);
  const [templates, members, busy, rewards] = await Promise.all([getTemplates(id), campaignMembers(campaign), busyCompanies(id), offerWith(extrasOf(campaign.rewards))]);
  const real = members.filter(({ business }) => !business.is_test);
  const problems: string[] = [];
  if (!campaign.version_id) problems.push("choose an email for this segment first");
  else if (templates.length === 0) problems.push("the email is not translated yet");
  else problems.push(...templateProblems(templates, languagesOf(campaign), amountsToName(rewards)));
  if (real.length === 0) problems.push("the segment has no company");
  const taken = real.filter(({ business }) => busy.has(business.id));
  if (taken.length > 0) problems.push(`these companies are in another running campaign: ${taken.map(({ business }) => business.name).join(", ")}. Remove them, or end the other campaign`);
  const gone = real.filter(({ business }) => business.opted_out_at || business.closed_as);
  if (gone.length > 0) problems.push(`these companies have joined or said no since then: ${gone.map(({ business }) => business.name).join(", ")}. Remove them`);
  if (problems.length > 0) throw new AppError(409, "NOT_READY", `This cannot be approved yet: ${problems.join("; ")}.`);

  // The kit can have another price since the draft was written, and companies can have been removed.
  await maybe(db().from("campaigns").update({ rewards, engineer_count: real.length }).eq("id", id).eq("status", "draft"));
  await moveCampaign(id, ["draft"], { status: "approved", approved_by: userId }, userId ?? "system");
}
