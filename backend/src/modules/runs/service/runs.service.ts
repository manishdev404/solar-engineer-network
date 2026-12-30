import { type CompleteJob, completeJobSchema, type DatasetJob, datasetJobSchema, goalSourcesSchema, hasSources, type MapJob, mapJobSchema, type RunStep, type RunUpdate, wasPartial } from "@testabc/shared";
import { z } from "zod";
import { db, maybe, must } from "../../../core/db/db";
import { AppError, describeError } from "../../../core/errors/errors";
import { callAi } from "../../../core/aiClient/aiClient";
import { sourceNames } from "../../goals/sources/sources";
import { CONTINUE_NODE } from "../listLog/listLog";

/** Until then a lost run is continued by itself, see `continueRuns`. An older one is not worth it any more. */
export const GIVE_UP_AFTER_MS = 24 * 60 * 60_000;
export const AI_STOPPED = "The AI service stopped";
const PAGE = 1000;

export async function getRun(id: string) {
  const run = await maybe(db().from("runs").select("*").eq("id", id).maybeSingle());
  if (!run) throw new AppError(404, "NOT_FOUND", "Run not found.");
  return asEnded(await endIfDead(run));
}

interface RunState { id: string; status: string; heartbeat_at: string | null; created_at: string }

export const lastSignOf = (run: Pick<RunState, "heartbeat_at" | "created_at">) => Date.parse(run.heartbeat_at ?? run.created_at);

export type Job = DatasetJob | CompleteJob | MapJob;
/** What a run was started for: one dataset, one batch of leads or companies from the map. Undefined for a goal. */
export const jobOf = (plan: unknown): Job | undefined => z.union([datasetJobSchema, completeJobSchema, mapJobSchema]).safeParse(plan).data;

/** Ends a run that nobody continued for a day. Without this it would look as if it runs forever. */
export async function endIfDead<T extends RunState>(run: T): Promise<T> {
  if (["running", "queued"].includes(run.status) && Date.now() - lastSignOf(run) > GIVE_UP_AFTER_MS) {
    const change = { status: "failed", error: AI_STOPPED, finished_at: new Date().toISOString() };
    await maybe(db().from("runs").update(change).eq("id", run.id).eq("status", run.status));
    return { ...run, ...change };
  }
  return run;
}

/** An older run that went to its end was saved as failed when some companies were left. It is a success too. */
export const asEnded = <T extends { status: string; error: string | null }>(run: T): T =>
  (run.status === "failed" && wasPartial(run.error) ? { ...run, status: "completed" } : run);

/** `afterStep` counts only the newer lines of the log. */
export async function runTotals(id: string, afterStep = 0) {
  const totals = { costUsd: 0, tokensIn: 0, tokensOut: 0 };
  // Supabase returns at most 1,000 rows at a time.
  for (let from = 0; ; from += PAGE) {
    const rows = await must(db().from("run_steps").select("cost_usd, tokens_in, tokens_out")
      .eq("run_id", id).gt("id", afterStep).order("id").range(from, from + PAGE - 1));
    for (const row of rows) {
      totals.costUsd += Number(row.cost_usd);
      totals.tokensIn += row.tokens_in;
      totals.tokensOut += row.tokens_out;
    }
    if (rows.length < PAGE) return totals;
  }
}

/**
 * What counts for the cost limit of a run. A person who presses "Continue from failure" allows the same amount once more,
 * or a list that reached its limit could never go on. When the server continues a run by itself, the limit does not start again.
 */
export async function countedCost(id: string): Promise<number> {
  const [last] = await must(db().from("run_steps").select("id").eq("run_id", id).eq("node", CONTINUE_NODE).order("id", { ascending: false }).limit(1));
  return (await runTotals(id, last?.id ?? 0)).costUsd;
}

/** Starts a goal, or with a `job` one whole dataset, one batch of leads or companies from the map. All use the same run page and log. */
export async function startRun(id: string, goal: string, job?: Job): Promise<void> {
  try {
    if (job && "completeLeads" in job) {
      await callAi("/leads/complete", { runId: id });
    } else if (job && "mapPlaces" in job) {
      await callAi("/map/save", { runId: id, ...job.mapPlaces });
    } else if (job) {
      const source = await must(db().from("data_sources").select("*").eq("id", job.datasetId).single());
      await callAi("/datasets/run", { runId: id, source, filter: job.filter, part: job.part, saved: job.saved, missing: job.missing });
    } else {
      const { sources } = await must(db().from("runs").select("sources").eq("id", id).single());
      const chosen = goalSourcesSchema.parse(sources ?? {});
      await callAi("/runs", { runId: id, goal, chosen: hasSources(chosen) ? await sourceNames(chosen) : null });
    }
  } catch (error) {
    const message = String(describeError(error).body.message);
    await updateRun(id, { status: "failed", error: message });
  }
}

export async function updateRun(id: string, update: RunUpdate): Promise<void> {
  const now = new Date().toISOString();
  const finished = update.status === "completed" || update.status === "failed";
  await maybe(db().from("runs").update({
    ...update, heartbeat_at: now, ...(finished ? { finished_at: now } : {}),
  }).eq("id", id));
}

export async function addStep(runId: string, step: RunStep): Promise<void> {
  await maybe(db().from("run_steps").insert({
    run_id: runId, node: step.node, tool: step.tool, status: step.status, summary: step.summary,
    detail: step.detail, model: step.model, tokens_in: step.tokensIn, tokens_out: step.tokensOut,
    cost_usd: step.costUsd, duration_ms: step.durationMs,
  }));
  await maybe(db().from("runs").update({ heartbeat_at: new Date().toISOString() }).eq("id", runId));
}
