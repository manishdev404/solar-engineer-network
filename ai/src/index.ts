import { createHash, timingSafeEqual } from "node:crypto";
import { campaignMetricsSchema, datasetSchema, emailContextSchema, failedAt, learningInputSchema, mapSearchSchema, ratingQuestionSchema, restRequestSchema, saveFromMapSchema, startDatasetSchema, versionRequestSchema } from "@testabc/shared";
import express, { type ErrorRequestHandler, type RequestHandler } from "express";
import { z, ZodError } from "zod";
import { loadEnv } from "./core/env/env";
import { runGoal, wantCampaign } from "./graph/graph";
import { writeRest } from "./campaigns/rest/writeRest";
import { writeVersion } from "./campaigns/version/writeVersion";
import { learn } from "./nodes/learn/learnNode";
import { learnLessons } from "./nodes/lessons/lessonsNode";
import { withProgress } from "./core/progress/progress";
import { activeRuns, trackRun } from "./core/trackRun/trackRun";
import { startDataset } from "./datasets/startDataset/startDataset";
import { learnRecipe } from "./datasets/learnRecipe/learnRecipe";
import { saveFromMap } from "./map/saveFromMap/saveFromMap";
import { searchMap } from "./map/searchMap/searchMap";
import { completeLeads } from "./websites/completeLeads/completeLeads";
import { draftEmail } from "./emails/draftEmail/draftEmail";
import { readReply } from "./emails/readReply/readReply";
import { findRating } from "./tools/rating/rating";
import { createFetcher } from "./tools/safeFetch/safeFetch";
import { messageOf } from "./core/util/util";

const env = loadEnv();
const app = express();
const TEST_PAGES = 3;
/** Every business needs a few pages of its own, so looking them up gets more pages than reading the list. */
const SITE_PAGES = 4;

const digest = (value: string) => createHash("sha256").update(value).digest();
const requireKey: RequestHandler = (req, res, next) => {
  if (timingSafeEqual(digest(req.header("x-internal-key") ?? ""), digest(env.INTERNAL_API_KEY))) return next();
  res.status(401).json({ message: "Unauthorized." });
};

app.get("/health", (_req, res) => {
  res.json({ ok: true, service: "ai" });
});

app.use(requireKey, express.json({ limit: "1mb" }));

/** The backend asks this to find runs that were lost when a server stopped. */
app.post("/runs/active", (_req, res) => {
  res.json({ runIds: activeRuns() });
});

app.post("/runs", (req, res) => {
  const { runId, goal, chosen } = z.object({ runId: z.uuid(), goal: z.string().min(1), chosen: z.string().nullable().default(null) }).parse(req.body);
  res.status(202).json({ accepted: true });
  void trackRun(runId, () => runGoal(runId, goal, chosen));
});

/** Writes a campaign for a goal that is finished and only asked for companies. */
app.post("/runs/campaign", async (req, res) => {
  const { runId } = z.object({ runId: z.uuid() }).parse(req.body);
  const goal = await wantCampaign(runId);
  res.status(202).json({ accepted: true });
  void trackRun(runId, () => runGoal(runId, goal, null));
});

app.post("/campaigns/version", async (req, res) => {
  res.json(await writeVersion(versionRequestSchema.parse(req.body)));
});

app.post("/campaigns/rest", async (req, res) => {
  res.json({ templates: await writeRest(restRequestSchema.parse(req.body)) });
});

app.post("/datasets/test", async (req, res) => {
  const { source, sampleSize } = z.object({ source: datasetSchema, sampleSize: z.number().int().min(10).max(20) }).parse(req.body);
  res.json(await learnRecipe(source, createFetcher({ maxPages: TEST_PAGES }), sampleSize));
});

app.post("/datasets/run", (req, res) => {
  const start = startDatasetSchema.parse(req.body);
  res.status(202).json({ accepted: true });
  void trackRun(start.runId, () => startDataset(start, createFetcher({ maxPages: env.MAX_PAGES_PER_RUN * SITE_PAGES })));
});

app.post("/leads/complete", (req, res) => {
  const { runId } = z.object({ runId: z.uuid() }).parse(req.body);
  res.status(202).json({ accepted: true });
  void trackRun(runId, () => withProgress(`leads:${runId}`, async (progress) =>
    failedAt(await completeLeads(runId, createFetcher({ maxPages: env.MAX_PAGES_PER_RUN * SITE_PAGES }), progress)) || null));
});

app.post("/map/search", async (req, res) => {
  res.json(await searchMap(mapSearchSchema.parse(req.body)));
});

app.post("/map/save", (req, res) => {
  const { runId, ...chosen } = saveFromMapSchema.extend({ runId: z.uuid() }).parse(req.body);
  res.status(202).json({ accepted: true });
  void trackRun(runId, () => withProgress(`map:${runId}`, (progress) =>
    saveFromMap(runId, chosen, createFetcher({ maxPages: env.MAX_PAGES_PER_RUN * SITE_PAGES }), progress)));
});

app.post("/learn", async (req, res) => {
  const { runId, metrics } = z.object({ runId: z.uuid().nullable(), metrics: campaignMetricsSchema }).parse(req.body);
  res.json({ suggestions: await learn(metrics, runId) });
});

app.post("/lessons", async (req, res) => {
  res.json(await learnLessons(learningInputSchema.parse(req.body)));
});

app.post("/places/rating", async (req, res) => {
  res.json(await findRating(ratingQuestionSchema.parse(req.body)));
});

app.post("/emails/draft", async (req, res) => {
  res.json(await draftEmail(emailContextSchema.parse(req.body)));
});

app.post("/emails/read", async (req, res) => {
  res.json(await readReply(z.object({ text: z.string().min(1) }).parse(req.body).text));
});

const onError: ErrorRequestHandler = (error, _req, res, _next) => {
  console.error(error);
  // Only the backend can call this service, so the message is for staff.
  res.status(error instanceof ZodError ? 400 : 500).json({ message: messageOf(error).slice(0, 500) });
};
app.use(onError);

app.listen(env.PORT, (error) => {
  if (error) throw error;
  console.log(`ai listening on http://localhost:${env.PORT}`);
});
