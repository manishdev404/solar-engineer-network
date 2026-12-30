import { amountsToName, MAX_VERSIONS, type SegmentBrief, templateProblems, templateSchema, type VersionText, versionProblems, versionTextSchema } from "@testabc/shared";
import { z } from "zod";
import { callAi } from "../../../core/aiClient/aiClient";
import { audit, db, DbError, maybe, must } from "../../../core/db/db";
import { AppError } from "../../../core/errors/errors";
import { kitNames } from "../../kit/service/kit.service";
import { getDraft, languagesOf } from "../service/campaigns.service";

const WRITE_MS = 240_000;
type Campaign = Awaited<ReturnType<typeof getDraft>>;
export interface Version extends VersionText { id: string; number: number; prompt: string | null; written_by: "ai" | "person"; created_at: string }

export const listVersions = async (campaignId: string): Promise<Version[]> =>
  must(db().from("campaign_versions").select("id, number, angle, subject, body, prompt, written_by, created_at").eq("campaign_id", campaignId).order("number"));

async function briefOf(campaign: Campaign): Promise<SegmentBrief> {
  const run = campaign.run_id ? await maybe(db().from("runs").select("goal").eq("id", campaign.run_id).maybeSingle()) : null;
  return {
    runId: campaign.run_id, goal: run?.goal ?? "", segmentName: campaign.segment_name, segmentReason: campaign.segment_reason,
    offerReason: campaign.offer_reason, rewards: campaign.rewards, kitItems: await kitNames(),
  };
}

const textOf = ({ angle, subject, body }: VersionText): VersionText => ({ angle, subject, body });

async function findVersion(campaignId: string, versionId: string): Promise<{ version: Version; all: Version[] }> {
  const all = await listVersions(campaignId);
  const version = all.find((one) => one.id === versionId);
  if (!version) throw new AppError(404, "NOT_FOUND", "This version was not found. Reload the page.");
  return { version, all };
}

function checkRoom(all: Version[]): void {
  if (all.length >= MAX_VERSIONS) throw new AppError(409, "TOO_MANY_VERSIONS", `A segment can have ${MAX_VERSIONS} versions. Choose one, or edit it by hand after choosing.`);
}

async function addVersion(campaignId: string, all: Version[], text: VersionText, more: { prompt: string | null; written_by: "ai" | "person" }): Promise<{ id: string }> {
  const number = Math.max(0, ...all.map((one) => one.number)) + 1;
  try {
    return await must(db().from("campaign_versions").insert({ campaign_id: campaignId, number, ...text, ...more }).select("id").single());
  } catch (error) {
    if (error instanceof DbError && error.code === "23505") throw new AppError(409, "TRY_AGAIN", "Another version was added at the same moment. Try again.");
    throw error;
  }
}

/** The AI writes the email again, as a person asked. The old one stays, and nothing is chosen by this. */
export async function regenerate(id: string, { versionId, prompt }: { versionId: string; prompt: string }, actor: string): Promise<{ id: string }> {
  const campaign = await getDraft(id);
  const { version, all } = await findVersion(id, versionId);
  checkRoom(all);
  const text = versionTextSchema.parse(await callAi("/campaigns/version", { ...await briefOf(campaign), base: textOf(version), prompt }, WRITE_MS));
  // The AI took a while, and somebody can have approved in between.
  await getDraft(id);
  const added = await addVersion(id, await listVersions(id), text, { prompt, written_by: "ai" });
  await audit(actor, "regenerate", "campaign", id, { from: version.number, prompt });
  return added;
}

/** What a person writes by hand is a new version too, so nothing is ever lost. */
export async function editVersion(id: string, versionId: string, text: VersionText, actor: string): Promise<{ id: string }> {
  const campaign = await getDraft(id);
  const { version, all } = await findVersion(id, versionId);
  checkRoom(all);
  const problems = versionProblems(text, amountsToName(campaign.rewards));
  if (problems.length > 0) throw new AppError(400, "BAD_TEXT", `Please change the text: ${problems.join("; ")}.`);
  const added = await addVersion(id, all, text, { prompt: null, written_by: "person" });
  await audit(actor, "edit_version", "campaign", id, { from: version.number });
  return added;
}

/** Makes one version the message of the segment. The texts of another one go, and the AI writes the new set. */
export async function chooseVersion(id: string, versionId: string, actor: string): Promise<void> {
  await getDraft(id);
  const { version } = await findVersion(id, versionId);
  await maybe(db().from("campaign_templates").delete().eq("campaign_id", id));
  await maybe(db().from("campaigns").update({ version_id: version.id, angle: version.angle }).eq("id", id).eq("status", "draft"));
  await audit(actor, "choose_version", "campaign", id, { version: version.number });
  await writeRest(id);
}

/** Back to the list of versions, without choosing another one. */
export async function unchooseVersion(id: string, actor: string): Promise<void> {
  await getDraft(id);
  await maybe(db().from("campaign_templates").delete().eq("campaign_id", id));
  await maybe(db().from("campaigns").update({ version_id: null }).eq("id", id).eq("status", "draft"));
  await audit(actor, "unchoose_version", "campaign", id);
}

/** The first email in the second language. If it fails, the choice stays and a person can try again. */
export async function writeRest(id: string): Promise<void> {
  const campaign = await getDraft(id);
  if (!campaign.version_id) throw new AppError(409, "NO_VERSION", "Choose an email first.");
  const { version } = await findVersion(id, campaign.version_id);
  const languages = languagesOf(campaign);
  const { templates } = z.object({ templates: z.array(templateSchema) })
    .parse(await callAi("/campaigns/rest", { runId: campaign.run_id, base: textOf(version), language: languages[1] }, WRITE_MS));
  const problems = templateProblems(templates, languages, amountsToName(campaign.rewards));
  if (problems.length > 0) throw new AppError(502, "AI_FAILED", `The AI's texts could not be used: ${problems.join("; ")}. Try again.`);
  // Somebody can have chosen another one while the AI was writing.
  if ((await getDraft(id)).version_id !== version.id) return;
  await maybe(db().from("campaign_templates").upsert(templates.map((one) => ({ campaign_id: id, ...one })), { onConflict: "campaign_id,language,kind" }));
}
