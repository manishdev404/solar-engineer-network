import { editCampaignSchema, emailTextSchema, memberAnswerSchema, regenerateSchema, registrationEmailSchema, suggestionSchema, versionTextSchema } from "@testabc/shared";
import { Router } from "express";
import { z } from "zod";
import { callAi } from "../../../core/aiClient/aiClient";
import { audit, db, maybe, must } from "../../../core/db/db";
import { AppError } from "../../../core/errors/errors";
import { idParam } from "../../../core/params/params";
import { recordAnswer } from "../answer/answer";
import { approve } from "../approval/approval";
import { remainingBudget } from "../budget/budget";
import { withEmails } from "../conversation/conversation";
import { sendFollowUp, writeFollowUp } from "../followUp/followUp";
import { testInbox } from "../mailer/mailer";
import { campaignMembers } from "../members/members";
import { campaignMetrics } from "../metrics/metrics";
import { kitNames } from "../../kit/service/kit.service";
import { allCampaigns, oneCampaign, stageOfSegment } from "../overview/overview";
import { sendSegment } from "../send/send";
import { editDraft, endCampaign, getCampaign, getTemplates, moveCampaign } from "../service/campaigns.service";
import { chooseVersion, editVersion, listVersions, regenerate, unchooseVersion, writeRest } from "../versions/versions.service";

export const campaignRoutes = Router();
const actorOf = (req: { userId?: string }) => req.userId ?? "system";
const versionBody = z.object({ versionId: z.uuid() });

campaignRoutes.get("/campaigns", async (_req, res) => {
  res.json(await allCampaigns());
});

/** All segments of one goal. The id is the one of the goal. */
campaignRoutes.get("/campaigns/of/:id", async (req, res) => {
  res.json(await oneCampaign(idParam(req)));
});

campaignRoutes.get("/campaigns/:id", async (req, res) => {
  const id = idParam(req);
  const campaign = await getCampaign(id);
  const [versions, templates, members, history, learnings, remaining, metrics, kitItems] = await Promise.all([
    listVersions(id), getTemplates(id), campaignMembers(campaign),
    must(db().from("audit_log").select("*").eq("entity", "campaign").eq("entity_id", id).order("id", { ascending: false })),
    must(db().from("learnings").select("*").eq("campaign_id", id).order("created_at", { ascending: false }).limit(1)),
    remainingBudget(id), campaignMetrics(id), kitNames(),
  ]);
  const stage = stageOfSegment({ ...campaign, texts: templates.length });
  res.json({ campaign: { ...campaign, stage }, versions, templates, members: await withEmails(campaign, members), history, learning: learnings[0] ?? null, remaining, metrics, kitItems, sendTo: testInbox() });
});

campaignRoutes.patch("/campaigns/:id", async (req, res) => {
  await editDraft(idParam(req), editCampaignSchema.parse(req.body), actorOf(req));
  res.json({ ok: true });
});

campaignRoutes.post("/campaigns/:id/versions", async (req, res) => {
  res.status(201).json(await regenerate(idParam(req), regenerateSchema.parse(req.body), actorOf(req)));
});

campaignRoutes.post("/campaigns/:id/versions/edit", async (req, res) => {
  const { versionId, ...text } = versionBody.extend(versionTextSchema.shape).parse(req.body);
  res.status(201).json(await editVersion(idParam(req), versionId, text, actorOf(req)));
});

campaignRoutes.post("/campaigns/:id/choose", async (req, res) => {
  await chooseVersion(idParam(req), versionBody.parse(req.body).versionId, actorOf(req));
  res.json({ ok: true });
});

campaignRoutes.post("/campaigns/:id/unchoose", async (req, res) => {
  await unchooseVersion(idParam(req), actorOf(req));
  res.json({ ok: true });
});

campaignRoutes.post("/campaigns/:id/rest", async (req, res) => {
  await writeRest(idParam(req));
  res.json({ ok: true });
});

campaignRoutes.post("/campaigns/:id/approve", async (req, res) => {
  await approve(idParam(req), req.userId);
  res.json({ ok: true });
});

campaignRoutes.post("/campaigns/:id/reject", async (req, res) => {
  const { reason } = z.object({ reason: z.string().trim().min(3).max(500) }).parse(req.body);
  await moveCampaign(idParam(req), ["draft"], { status: "rejected", reject_reason: reason }, actorOf(req));
  res.json({ ok: true });
});

campaignRoutes.post("/campaigns/:id/draft", async (req, res) => {
  await moveCampaign(idParam(req), ["approved", "rejected"], { status: "draft", reject_reason: null }, actorOf(req));
  res.json({ ok: true });
});

/** Records the first message for the test entries. With a test inbox, it also puts the emails there. */
campaignRoutes.post("/campaigns/:id/send", async (req, res) => {
  res.json(await sendSegment(idParam(req), actorOf(req)));
});

/** The next email to one company, written from its conversation. It waits for a person. */
campaignRoutes.post("/campaigns/:id/members/:memberId/follow-up", async (req, res) => {
  const memberId = z.uuid().parse(req.params.memberId);
  res.status(201).json(await writeFollowUp(idParam(req), memberId, registrationEmailSchema.parse(req.body ?? {}), actorOf(req)));
});

campaignRoutes.post("/campaigns/:id/members/:memberId/follow-up/send", async (req, res) => {
  const memberId = z.uuid().parse(req.params.memberId);
  await sendFollowUp(idParam(req), memberId, emailTextSchema.extend({ draftId: z.uuid() }).parse(req.body), actorOf(req));
  res.json({ ok: true });
});

campaignRoutes.post("/campaigns/:id/members/:memberId/answer", async (req, res) => {
  const memberId = z.uuid().parse(req.params.memberId);
  res.json(await recordAnswer(idParam(req), memberId, memberAnswerSchema.parse(req.body), actorOf(req)));
});

campaignRoutes.post("/campaigns/:id/end", async (req, res) => {
  await endCampaign(idParam(req), actorOf(req));
  res.json({ ok: true });
});

campaignRoutes.post("/campaigns/:id/learn", async (req, res) => {
  const id = idParam(req);
  const campaign = await getCampaign(id);
  const metrics = await campaignMetrics(id);
  if (metrics.total.sent === 0) throw new AppError(409, "NO_RESULTS", "Send the message to a test entry first.");
  const answer = z.object({ suggestions: z.array(suggestionSchema).max(3) })
    .parse(await callAi("/learn", { runId: campaign.run_id, metrics }, 120_000));
  res.status(201).json(await must(db().from("learnings")
    .insert({ campaign_id: id, metrics, suggestions: answer.suggestions }).select("*").single()));
});

/** A test entry gets the message that was approved, so it can also come later. */
campaignRoutes.post("/campaigns/:id/testers", async (req, res) => {
  const id = idParam(req);
  const { businessId } = z.object({ businessId: z.uuid() }).parse(req.body);
  const campaign = await getCampaign(id);
  if (campaign.status === "rejected" || campaign.ended_at) throw new AppError(409, "CLOSED", "Test entries cannot be added to a rejected or ended campaign.");
  const tester = await maybe(db().from("businesses").select("id").eq("id", businessId).eq("is_test", true)
    .is("opted_out_at", null).is("closed_as", null).maybeSingle());
  if (!tester) throw new AppError(404, "NOT_FOUND", "This test entry was not found, has joined already or has opted out.");
  await maybe(db().from("campaign_members").upsert({ campaign_id: id, business_id: businessId },
    { onConflict: "campaign_id,business_id", ignoreDuplicates: true }));
  await audit(actorOf(req), "add_tester", "campaign", id, { businessId });
  res.status(201).json({ ok: true });
});
