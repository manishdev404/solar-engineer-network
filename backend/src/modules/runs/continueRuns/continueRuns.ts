import type { Dataset } from "@testabc/shared";
import { z } from "zod";
import { callAi } from "../../../core/aiClient/aiClient";
import { db, maybe, must } from "../../../core/db/db";
import { nextJob } from "../continuation/continuation";
import { addStep, AI_STOPPED, GIVE_UP_AFTER_MS, jobOf, lastSignOf, startRun } from "../service/runs.service";

/** A run that is just starting is not known to the AI service yet. */
const SETTLE_MS = 20_000;
/** When the work itself stops the server, trying again would never end. */
const MAX_PER_HOUR = 5;
const HOUR_MS = 60 * 60_000;
const NODE = "resume";
/** How a run ends when one of the two services was gone. Every other failure has a reason that a restart does not solve. */
const LOST = [AI_STOPPED, "The backend is not reachable"];
const FIELDS = "id, goal, plan, status, error, heartbeat_at, created_at";

interface Run { id: string; goal: string; plan: unknown; status: string; error: string | null; heartbeat_at: string | null; created_at: string }

/** Somebody has started the same work again since, so doing the older one too would pay twice. */
async function isReplaced(run: Run): Promise<boolean> {
  const job = jobOf(run.plan);
  // Two runs from the map have different companies. A company that both have is saved once.
  if (job && "mapPlaces" in job) return false;
  const newer = db().from("runs").select("id").gt("created_at", run.created_at).limit(1);
  const same = !job ? newer.eq("goal", run.goal)
    : "completeLeads" in job ? newer.eq("plan->>completeLeads", "true") : newer.eq("plan->>datasetId", job.datasetId);
  return (await must(same)).length > 0;
}

async function stopsTooOften(run: Run): Promise<boolean> {
  const since = new Date(Date.now() - HOUR_MS).toISOString();
  const tries = await must(db().from("run_steps").select("id").eq("run_id", run.id).eq("node", NODE).gt("created_at", since).limit(MAX_PER_HOUR));
  return tries.length >= MAX_PER_HOUR;
}

/** The status filter leaves a run alone that ended or was retried a moment ago. */
const change = (run: Run, update: Record<string, unknown>) =>
  maybe(db().from("runs").update(update).eq("id", run.id).eq("status", run.status).select("id").maybeSingle());

async function continueRun(run: Run): Promise<void> {
  const now = new Date().toISOString();
  const problem = await isReplaced(run) ? "The server stopped, and a newer run has replaced this one"
    : await stopsTooOften(run) ? `The server stopped ${MAX_PER_HOUR} times in one hour. Press "Continue from failure"` : null;
  if (problem) {
    await change(run, { status: "failed", error: problem, finished_at: now });
    return;
  }
  const job = jobOf(run.plan);
  const next = job && "datasetId" in job
    ? await nextJob(run, await must(db().from("data_sources").select("*").eq("id", job.datasetId).single()) as Dataset, job) : null;
  if (!await change(run, { ...(next && { plan: next.job }), status: "queued", error: null, finished_at: null, heartbeat_at: now })) return;
  await addStep(run.id, {
    node: NODE, tool: null, status: "started", summary: `The server was stopped in the middle. ${next?.change ? `${next.change}, so this starts again at step 1` : "Continuing where it stopped"}`,
    detail: {}, model: null, tokensIn: 0, tokensOut: 0, costUsd: 0, durationMs: null,
  });
  await startRun(run.id, run.goal, next?.job ?? job);
}

/**
 * Finds runs that say they are working while the AI service knows nothing about them, and continues them.
 * That happens when one of the servers was stopped in the middle. The AI service keeps what a run has finished.
 */
export async function continueRuns(): Promise<void> {
  const lost = LOST.map((error) => `"${error}"`).join(",");
  const found: Run[] = await must(db().from("runs").select(FIELDS)
    .or(`status.in.(queued,running),and(status.eq.failed,error.in.(${lost}))`).order("created_at", { ascending: false }).limit(50));
  const runs = found.filter((run) => {
    const quiet = Date.now() - lastSignOf(run);
    return quiet > SETTLE_MS && quiet < GIVE_UP_AFTER_MS;
  });
  if (runs.length === 0) return;
  // Asked after the runs were read, so a run that ends in between is not started again.
  const answer = await callAi("/runs/active", {}).catch(() => null);
  if (!answer) return; // The AI service is not running yet. The next turn asks again.
  const { runIds } = z.object({ runIds: z.array(z.string()) }).parse(answer);
  for (const run of runs) if (!runIds.includes(run.id)) await continueRun(run);
}
