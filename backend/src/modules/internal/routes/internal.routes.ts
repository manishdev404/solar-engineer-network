import {
  checkInputSchema, kitCost, leadDetailsSchema, runStepSchema, runUpdateSchema, saveCampaignSchema,
  saveLeadSchema, sourceRecipeSchema,
} from "@testabc/shared";
import { Router } from "express";
import { z } from "zod";
import { audit, db, maybe, must } from "../../../core/db/db";
import { filePath, idParam } from "../../../core/params/params";
import { remainingBudget } from "../../campaigns/budget/budget";
import { findKnown, pickBest } from "../../goals/audience/audience";
import { readKit } from "../../kit/service/kit.service";
import { saveSegments } from "../../campaigns/service/campaigns.service";
import { readFile } from "../../datasets/files/files.service";
import { addDetails, saveLead } from "../../leads/service/leads.service";
import { addStep, countedCost, getRun, updateRun } from "../../runs/service/runs.service";
import { rescore } from "../../leads/scoring/scoring";

/** Used only by the ai service. */
export const internalRoutes = Router();
const PAGE = 1000;

internalRoutes.post("/runs/:id/steps", async (req, res) => {
  await addStep(idParam(req), runStepSchema.parse(req.body));
  res.status(201).json({ ok: true });
});

internalRoutes.patch("/runs/:id", async (req, res) => {
  await updateRun(idParam(req), runUpdateSchema.parse(req.body));
  res.json({ ok: true });
});

/** What the campaign writer and the cost limit need to know about a run. */
internalRoutes.get("/runs/:id/context", async (req, res) => {
  const id = idParam(req);
  await getRun(id);
  const [costUsd, remaining, campaigns, learnings, kit] = await Promise.all([
    countedCost(id),
    remainingBudget(),
    must(db().from("campaigns").select("id").eq("run_id", id)),
    must(db().from("learnings").select("suggestions").order("created_at", { ascending: false }).limit(3)),
    readKit(),
  ]);
  res.json({
    costUsd, remainingBudget: remaining, campaignCount: campaigns.length,
    kit: { items: kit.items.map(({ name }) => name), cost: kit.items.length > 0 ? kitCost(kit) : 0 },
    learnings: learnings.flatMap((row) => row.suggestions),
  });
});

internalRoutes.get("/runs/:id/leads", async (req, res) => {
  const id = idParam(req);
  const { only } = z.object({ only: z.uuid().optional() }).parse(req.query);
  const companies: unknown[] = [];
  // Supabase returns at most 1,000 rows at a time. Without the rest, a long list would end as completed too early.
  for (let from = 0; ; from += PAGE) {
    const query = db().from("run_leads")
      .select(`rank, businesses!inner(*, business_sources(source_url, extracted, data_sources(name, is_official)),
        contracts(source_url, given_on, data_sources(name, is_official)))`)
      .eq("run_id", id).eq("businesses.is_test", false).is("businesses.merged_into", null);
    const rows = await must((only ? query.eq("business_id", only) : query).order("business_id").range(from, from + PAGE - 1));
    companies.push(...rows.map(({ rank, businesses }) => ({ ...businesses as unknown as object, rank })));
    if (rows.length < PAGE) break;
  }
  res.json(companies);
});

/** What our own database has for a goal, and later the best of everything that was found. */
internalRoutes.post("/runs/:id/known", async (req, res) => {
  res.json(await findKnown(idParam(req)));
});
internalRoutes.post("/runs/:id/pick", async (req, res) => {
  res.json(await pickBest(idParam(req)));
});

/** The lessons that the prompts use now. */
internalRoutes.get("/lessons", async (_req, res) => {
  res.json(await must(db().from("lessons").select("area, instruction").eq("status", "active").order("created_at")));
});

internalRoutes.get("/datasets", async (_req, res) => {
  res.json(await must(db().from("data_sources").select("*").eq("status", "ready")));
});

internalRoutes.get("/dataset-files/:id/:name", async (req, res) => {
  res.type("application/octet-stream").send(await readFile(filePath(req.params)));
});

internalRoutes.patch("/datasets/:id", async (req, res) => {
  // The AI can save a recipe or report a broken page. Only a person can mark a source ready.
  const update = z.object({
    recipe: sourceRecipeSchema.optional(), status: z.enum(["draft", "broken"]).optional(),
  }).parse(req.body);
  await maybe(db().from("data_sources").update(update).eq("id", idParam(req)));
  res.json({ ok: true });
});

internalRoutes.post("/leads", async (req, res) => {
  res.status(201).json(await saveLead(saveLeadSchema.parse(req.body)));
});

internalRoutes.post("/leads/:id/details", async (req, res) => {
  res.status(201).json({ businessId: await addDetails(idParam(req), leadDetailsSchema.parse(req.body)) });
});

internalRoutes.post("/leads/:id/checks", async (req, res) => {
  const id = idParam(req);
  const { checks, googlePlaceId } = z.object({
    checks: z.array(checkInputSchema).min(1), googlePlaceId: z.string().nullable(),
  }).parse(req.body);
  await maybe(db().from("checks").insert(checks.map((check) => ({
    business_id: id, check_name: check.checkName, result: check.result, detail: check.detail,
    source_url: check.sourceUrl, checked_by: "ai",
  }))));
  if (googlePlaceId) {
    await maybe(db().from("businesses").update({ google_place_id: googlePlaceId }).eq("id", id).is("google_place_id", null));
  }
  res.status(201).json({ ok: true });
});

internalRoutes.post("/leads/:id/score", async (req, res) => {
  res.json(await rescore(idParam(req)));
});

internalRoutes.post("/campaigns", async (req, res) => {
  const { runId, drafts } = saveCampaignSchema.parse(req.body);
  res.status(201).json(await saveSegments(runId, drafts));
});
