import {
  checkInputSchema, completeBatchSchema, FAILURE_STAGES, handCheckSchema, LEAD_STAGES, leadEditSchema, missingFields, moveLeadSchema, pageSchema, placeFilterSchema, RESPONSE_FILTERS, stageOf,
} from "@testabc/shared";
import { Router } from "express";
import { z } from "zod";
import { audit, db, maybe, must } from "../../../core/db/db";
import { AppError } from "../../../core/errors/errors";
import { idParam } from "../../../core/params/params";
import { resolveDuplicate } from "../service/leads.service";
import { startBatch } from "../completion/completion";
import { contractSummary } from "../contracts/contracts";
import { editLead, editsOf } from "../edit/edit";
import { listHandChecks, saveHandCheck } from "../handChecks/handChecks";
import { countStages, pageOfLeads } from "../list/list";
import { readRating } from "../rating/rating";
import { moveLead } from "../stage/stage";
import { rescore } from "../scoring/scoring";
import { talkOf, withTalk } from "../talk/talk";

export const leadRoutes = Router();

const verdictSchema = z.enum(["strong", "moderate", "needs_review", "not_enough_evidence"]);
const filterSchema = placeFilterSchema.extend({
  verdict: verdictSchema.optional(), response: z.enum(RESPONSE_FILTERS).optional(), runId: z.uuid().optional(), datasetId: z.uuid().optional(),
  search: z.string().max(100).optional(), phone: z.string().max(20).optional(), address: z.string().max(100).optional(),
});
const failureSchema = filterSchema.extend(pageSchema.shape);
const listSchema = failureSchema.extend({ stage: z.enum(LEAD_STAGES).optional() });
const toFilter = <T extends z.infer<typeof filterSchema>>({ state, district, pincode, ...rest }: T) => ({ place: { state, district, pincode }, ...rest });

leadRoutes.get("/leads", async (req, res) => {
  const { stage, ...filter } = listSchema.parse(req.query);
  res.json(await pageOfLeads({ ...toFilter(filter), stages: stage ? [stage] : LEAD_STAGES }));
});

leadRoutes.get("/leads/counts", async (req, res) => {
  res.json(await countStages(toFilter(filterSchema.parse(req.query))));
});

leadRoutes.post("/leads/:id/stage", async (req, res) => {
  await moveLead(idParam(req), moveLeadSchema.parse(req.body).to, req.userId ?? "system");
  res.json({ ok: true });
});

/** The failure list: what we have of the companies that are still incomplete after every step. */
leadRoutes.get("/failures", async (req, res) => {
  res.json(await pageOfLeads({ ...toFilter(failureSchema.parse(req.query)), stages: FAILURE_STAGES, oldestFirst: true }));
});

leadRoutes.post("/failures/run", async (req, res) => {
  res.status(201).json({ runId: await startBatch(completeBatchSchema.parse(req.body), req.userId) });
});

/** The link of a test copy opens the company it stands in for. Both have one page: the data of the company, with the conversation of the copy. */
leadRoutes.get("/leads/:id", async (req, res) => {
  const asked = await maybe(db().from("businesses").select("id, copy_of").eq("id", idParam(req)).maybeSingle());
  if (!asked) throw new AppError(404, "NOT_FOUND", "Business not found.");
  const id: string = asked.copy_of ?? asked.id;
  const [company, talk] = await Promise.all([must(db().from("businesses").select("*").eq("id", id).single()), talkOf(id)]);
  const lead = withTalk(company, talk);
  const side = "id, name, gstin, phone, address, district, pincode, website";
  const [sources, checks, scores, duplicates, contracts, edits] = await Promise.all([
    must(db().from("business_sources").select("*, data_sources(name, is_official)").eq("business_id", id).order("fetched_at")),
    must(db().from("checks").select("*").eq("business_id", id).order("checked_at", { ascending: false })),
    must(db().from("score_history").select("*").eq("business_id", id).order("created_at", { ascending: false }).limit(10)),
    must(db().from("duplicate_candidates").select(`*, a:businesses!business_a(${side}), b:businesses!business_b(${side})`)
      .eq("status", "open").or(`business_a.eq.${id},business_b.eq.${id}`)),
    must(db().from("contracts").select("*, data_sources(name, is_official)").eq("business_id", id)
      .order("given_on", { ascending: false, nullsFirst: false }).order("created_at", { ascending: false })),
    editsOf(id),
  ]);
  const shown = { ...lead, stage: stageOf(lead), missing: missingFields(lead), ...contractSummary(contracts, lead) };
  res.json({ lead: shown, sources, checks, scores, duplicates, contracts, edits });
});

leadRoutes.patch("/leads/:id", async (req, res) => {
  await editLead(idParam(req), leadEditSchema.parse(req.body), req.userId ?? "system");
  res.json({ ok: true });
});

/** POST and not GET, because every question to Google can cost money. */
leadRoutes.post("/leads/:id/rating", async (req, res) => {
  res.json(await readRating(idParam(req)));
});

leadRoutes.post("/leads/:id/checks", async (req, res) => {
  const id = idParam(req);
  const check = checkInputSchema.parse(req.body);
  await maybe(db().from("checks").insert({
    business_id: id, check_name: check.checkName, result: check.result, detail: check.detail,
    source_url: check.sourceUrl, checked_by: "human",
  }));
  await audit(req.userId ?? "system", "human_check", "business", id, check);
  res.status(201).json(await rescore(id));
});

leadRoutes.post("/duplicates/:id", async (req, res) => {
  const { answer } = z.object({ answer: z.enum(["merge", "different"]) }).parse(req.body);
  res.json(await resolveDuplicate(idParam(req), answer === "merge" ? "same" : "different", req.userId ?? "system"));
});

leadRoutes.get("/hand-checks", async (_req, res) => {
  res.json(await listHandChecks());
});

leadRoutes.post("/hand-checks", async (req, res) => {
  await saveHandCheck(handCheckSchema.parse(req.body));
  res.status(201).json({ ok: true });
});
