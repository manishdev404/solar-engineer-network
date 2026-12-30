import { amountsToName, type EditCampaign, regionalOf, type SegmentDraft, type Template, templateProblems } from "@testabc/shared";
import { audit, db, maybe, must } from "../../../core/db/db";
import { AppError } from "../../../core/errors/errors";
import { remainingBudget } from "../budget/budget";
import { offerWith } from "../offer/offer";

export async function getCampaign(id: string) {
  const campaign = await maybe(db().from("campaigns").select("*").eq("id", id).maybeSingle());
  if (!campaign) throw new AppError(404, "NOT_FOUND", "Campaign not found.");
  return campaign;
}

export async function getDraft(id: string) {
  const campaign = await getCampaign(id);
  if (campaign.status !== "draft") throw new AppError(409, "NOT_A_DRAFT", "Only a draft can be changed. Move it back to draft first.");
  return campaign;
}

/** Older campaigns still have a follow-up that was written in advance. It is not used any more. */
export async function getTemplates(id: string): Promise<Template[]> {
  return must(db().from("campaign_templates").select("language, kind, subject, body")
    .eq("campaign_id", id).eq("kind", "first").order("language"));
}

export const languagesOf = (campaign: { language: string | null }) => ["en", campaign.language ?? "hi"] as Template["language"][];

/** Saves all segments of a goal, or none of them. */
export async function saveSegments(runId: string, drafts: SegmentDraft[]): Promise<{ ids: string[] }> {
  const ids: string[] = [];
  try {
    // One after the other, because each one lowers what is left for the next.
    for (const draft of drafts) ids.push(await saveSegment(runId, draft));
  } catch (error) {
    if (ids.length > 0) await maybe(db().from("campaigns").delete().in("id", ids).eq("status", "draft"));
    throw error;
  }
  return { ids };
}

/** Code adds the kit, counts the companies and picks the second language. */
async function saveSegment(runId: string, draft: SegmentDraft): Promise<string> {
  const [rewards, companies, drafts, budget] = await Promise.all([
    offerWith(draft.extras),
    must(db().from("businesses").select("state").in("id", draft.businessIds)),
    must(db().from("campaigns").select("total_cost").eq("run_id", runId).eq("status", "draft")),
    remainingBudget(),
  ]);
  const count = draft.businessIds.length;
  // The insert comes first, so an offer that is invalid by itself gets the error of the database.
  const campaign = await must(db().from("campaigns").insert({
    run_id: runId, segment_name: draft.segmentName, segment_reason: draft.segmentReason, offer_reason: draft.offerReason,
    angle: draft.versions[0]!.angle, rewards, engineer_count: count, language: regionalOf(companies.map(({ state }) => state)),
  }).select("id, total_cost").single());
  try {
    const left = budget - drafts.reduce((sum, row) => sum + row.total_cost, 0);
    if (campaign.total_cost > left) {
      throw new AppError(409, "OVER_TOTAL_BUDGET", `This segment costs Rs ${campaign.total_cost}, but only Rs ${left} is left after approved campaigns and the other segments of this goal.`);
    }
    await maybe(db().from("campaign_versions").insert(draft.versions.map((version, i) => ({ campaign_id: campaign.id, number: i + 1, ...version }))));
    await maybe(db().from("campaign_members").insert(draft.businessIds.map((business_id) => ({ campaign_id: campaign.id, business_id }))));
  } catch (error) {
    await maybe(db().from("campaigns").delete().eq("id", campaign.id));
    throw error;
  }
  await audit("ai", "create_draft", "campaign", campaign.id, { runId, versions: draft.versions.length });
  return campaign.id;
}

/** Testers do not count: the offer is made for the real companies of the segment. */
async function realMembers(id: string): Promise<string[]> {
  const rows = await must(db().from("campaign_members").select("business_id, businesses!inner(is_test)").eq("campaign_id", id)) as unknown as
    { business_id: string; businesses: { is_test: boolean } }[];
  return rows.filter((row) => !row.businesses.is_test).map((row) => row.business_id);
}

export async function editDraft(id: string, edit: EditCampaign, actor: string): Promise<void> {
  const before = await getDraft(id);
  const oldTemplates = await getTemplates(id);
  const rewards = edit.extras ? await offerWith(edit.extras) : before.rewards;
  if (edit.templates) {
    const problems = templateProblems(edit.templates, languagesOf(before), amountsToName(rewards));
    if (problems.length > 0) throw new AppError(400, "BAD_TEMPLATE", problems.join("; "));
  }
  const removed = new Set(edit.removeBusinessIds ?? []);
  const kept = removed.size > 0 ? (await realMembers(id)).filter((one) => !removed.has(one)) : null;
  if (kept?.length === 0) throw new AppError(409, "LAST_COMPANY", "A segment needs at least one company. Reject it if you do not want it.");
  if (edit.extras || kept) {
    // First, because the limits are the most likely thing to be refused.
    await maybe(db().from("campaigns").update({ rewards, ...(kept && { engineer_count: kept.length }) }).eq("id", id));
  }
  if (edit.templates) {
    await maybe(db().from("campaign_templates").upsert(edit.templates.map((one) => ({ campaign_id: id, ...one })), { onConflict: "campaign_id,language,kind" }));
  }
  if (removed.size > 0) await maybe(db().from("campaign_members").delete().eq("campaign_id", id).in("business_id", [...removed]));
  await audit(actor, "edit", "campaign", id, {
    before: { rewards: before.rewards, ...(edit.templates && { templates: oldTemplates }) },
    after: { rewards, ...(edit.templates && { templates: edit.templates }) }, removed: [...removed],
  });
}

/** Changes status only when the campaign is still in one of the expected states. */
export async function moveCampaign(
  id: string, from: string[], change: Record<string, unknown> & { status: string }, actor: string,
): Promise<void> {
  const before = await getCampaign(id);
  const moved = await maybe(db().from("campaigns").update(change).eq("id", id).in("status", from)
    .select("status").maybeSingle());
  if (!moved) {
    throw new AppError(409, "WRONG_STATUS", `This campaign is "${before.status}", so it cannot become "${change.status}".`);
  }
  await audit(actor, change.status, "campaign", id, { before: { status: before.status }, after: change });
}

/** Its companies are free for the next campaign from now on. The results stay. */
export async function endCampaign(id: string, actor: string): Promise<void> {
  const ended = await maybe(db().from("campaigns").update({ ended_at: new Date().toISOString() }).eq("id", id).eq("status", "sent")
    .is("ended_at", null).select("id").maybeSingle());
  if (!ended) throw new AppError(409, "WRONG_STATUS", "Only a campaign that was sent and has not ended can be ended.");
  await audit(actor, "end", "campaign", id);
}
