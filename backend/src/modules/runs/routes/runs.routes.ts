import { Router } from "express";
import { z } from "zod";
import { db, must } from "../../../core/db/db";
import { idParam } from "../../../core/params/params";
import { continuationOfRun, continueFromFailure } from "../continuation/continuation";
import { countFailures } from "../../leads/list/list";
import { asEnded, getRun, jobOf, runTotals } from "../service/runs.service";

export const runRoutes = Router();

runRoutes.get("/runs", async (_req, res) => {
  const runs = await must(db().from("runs").select("id, goal, status, error, created_at").order("created_at", { ascending: false }).limit(20));
  res.json(runs.map(asEnded));
});

runRoutes.get("/runs/:id", async (req, res) => {
  const id = idParam(req);
  const { afterStep } = z.object({ afterStep: z.coerce.number().int().min(0).default(0) }).parse(req.query);
  // Read the run first: if it has ended, every step is already saved and none can be missed.
  const run = await getRun(id);
  const [steps, totals, leads, campaigns, continuation, failures] = await Promise.all([
    must(db().from("run_steps").select("*").eq("run_id", id).gt("id", afterStep).order("id").limit(500)),
    runTotals(id),
    must(db().from("run_leads").select("rank, businesses(id, name, district, state, website, trust_score, latest_verdict, created_at)").eq("run_id", id).order("rank", { nullsFirst: false })),
    must(db().from("campaigns").select("id, segment_name, status, total_cost").eq("run_id", id).order("created_at")),
    continuationOfRun(run),
    // A goal has no failure list of its own: it only takes the companies that are good enough.
    run.status === "completed" && jobOf(run.plan) ? countFailures(id) : 0,
  ]);
  res.json({ run, steps, totals, leads: leads.map(({ rank, businesses }) => ({ ...businesses as unknown as object, rank })), campaigns, continuation, failures });
});

/** "Continue from failure" on every screen. */
runRoutes.post("/runs/:id/retry", async (req, res) => {
  await continueFromFailure(idParam(req));
  res.json({ ok: true });
});
