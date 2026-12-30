import { goalSourcesSchema, hasSources, kitCost, newGoalSchema, planSchema } from "@testabc/shared";
import { Router } from "express";
import { callAi } from "../../../core/aiClient/aiClient";
import { db, maybe, must } from "../../../core/db/db";
import { AppError } from "../../../core/errors/errors";
import { idParam } from "../../../core/params/params";
import { remainingBudget } from "../../campaigns/budget/budget";
import { readKit } from "../../kit/service/kit.service";
import { getRun, startRun, updateRun } from "../../runs/service/runs.service";
import { previewAudience } from "../audience/audience";
import { behindGoal, behindPreview } from "../behindNumbers/behindNumbers";
import { goalSources } from "../sources/sources";
import { goalSuggestions } from "../suggestions/suggestions";
import { useCurrentData } from "../useCurrent/useCurrent";

export const goalRoutes = Router();

goalRoutes.get("/goal-sources", async (_req, res) => {
  res.json(await goalSources());
});

goalRoutes.get("/goal-suggestions", async (_req, res) => {
  res.json(await goalSuggestions());
});

/** POST, because the choice can be long. It saves nothing. */
goalRoutes.post("/goal-audience/companies", async (req, res) => {
  res.json(await behindPreview(goalSourcesSchema.parse(req.body)));
});

goalRoutes.get("/runs/:id/companies", async (req, res) => {
  res.json(await behindGoal(idParam(req)));
});

goalRoutes.post("/goal-audience", async (req, res) => {
  const sources = goalSourcesSchema.parse(req.body);
  if (!hasSources(sources)) throw new AppError(400, "NO_SOURCES", "Choose a list or a map extraction first.");
  res.json(await previewAudience(sources));
});

goalRoutes.post("/runs", async (req, res) => {
  const { goal, ...sources } = newGoalSchema.parse(req.body);
  const run = await must(db().from("runs").insert({ goal, created_by: req.userId, ...(hasSources(sources) && { sources }) }).select("id").single());
  // The AI replies as soon as it has accepted the goal; the work continues in the background.
  await startRun(run.id, goal);
  res.status(201).json({ runId: run.id });
});

/** "Continue with the current data" on a failed goal. */
goalRoutes.post("/runs/:id/use-current", async (req, res) => {
  await useCurrentData(idParam(req));
  res.json({ ok: true });
});

/** Writes a campaign for a goal that only asked for companies. */
goalRoutes.post("/runs/:id/campaign", async (req, res) => {
  const id = idParam(req);
  const run = await getRun(id);
  if (!planSchema.safeParse(run.plan).success) throw new AppError(409, "NOT_A_GOAL", "Only a goal can have a campaign.");
  const known = await must(db().from("campaigns").select("id").eq("run_id", id).limit(1));
  if (known.length > 0) throw new AppError(409, "HAS_CAMPAIGN", "This goal has a campaign already.");
  // Said before the start, so that a finished goal does not become a failed one again.
  const [left, kit] = await Promise.all([remainingBudget(), readKit()]);
  const cost = kit.items.length > 0 ? kitCost(kit) : 0;
  if (left < cost) {
    throw new AppError(409, "OVER_TOTAL_BUDGET", `A campaign cannot be made now: Rs ${left.toLocaleString("en-IN")} of Rs 1,00,000 is left, and one engineer costs Rs ${cost.toLocaleString("en-IN")}. The companies stay saved with this goal.`);
  }
  // The status filter lets only one of two clicks through.
  const mine = await maybe(db().from("runs").update({ status: "queued", error: null, finished_at: null, heartbeat_at: new Date().toISOString() })
    .eq("id", id).eq("status", "completed").select("id").maybeSingle());
  if (!mine) throw new AppError(409, "NOT_FINISHED", "Wait until this goal has finished.");
  try {
    await callAi("/runs/campaign", { runId: id });
  } catch (error) {
    // The companies are found, so the goal itself stays finished.
    await updateRun(id, { status: "completed" });
    throw error;
  }
  res.status(202).json({ ok: true });
});
