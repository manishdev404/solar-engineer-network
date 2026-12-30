import { type Continuation, type Dataset, type DatasetFilter, type DatasetJob, readFailure } from "@testabc/shared";
import { db, DbError, maybe, must } from "../../../core/db/db";
import { AppError } from "../../../core/errors/errors";
import { CONTINUE_NODE, savedInLog, stepInLog } from "../listLog/listLog";
import { startAlone } from "../oneAtATime/oneAtATime";
import { addStep, getRun, jobOf, startRun } from "../service/runs.service";
import { changeOf, markOf } from "../sourceChange/sourceChange";

export interface ListRun { id: string; status: string; error: string | null; plan: unknown; created_at: string }

const listJob = (plan: unknown): DatasetJob | null => {
  const job = jobOf(plan);
  return job && "datasetId" in job ? job : null;
};
const datasetOf = async (job: DatasetJob): Promise<Dataset> => await must(db().from("data_sources").select("*").eq("id", job.datasetId).single()) as Dataset;

async function countSaved(runId: string): Promise<number> {
  const { count, error } = await db().from("run_leads").select("business_id", { count: "exact", head: true }).eq("run_id", runId);
  if (error) throw new DbError(error.message, error.code);
  return count ?? 0;
}

/** What "Continue from failure" would do for this run of a list. */
export async function continuationOf(run: ListRun, dataset: Dataset): Promise<Continuation | null> {
  if (run.status !== "failed") return null;
  const [saved, failure] = await Promise.all([
    countSaved(run.id), readFailure(run.error) ?? stepInLog(run.id).then((step) => ({ step, reason: run.error ?? "it stopped" })),
  ]);
  return { ...failure, saved, restart: changeOf(listJob(run.plan)?.source, dataset) };
}

const covers = (newer: DatasetFilter | null, older: DatasetFilter | null) => newer === null
  || (older !== null && newer.state === older.state && newer.district === older.district && newer.pincode === older.pincode);

/** A newer run has done the same work, or can continue it. Going on with the older one would pay twice. */
async function isReplaced(run: ListRun, job: DatasetJob): Promise<boolean> {
  const newer = await must(db().from("runs").select("id, plan").eq("plan->>datasetId", job.datasetId).gt("created_at", run.created_at));
  return newer.some((one) => { const other = listJob(one.plan); return other !== null && covers(other.filter, job.filter); });
}

/** For the page of one run. A goal and a batch of the failure list can be continued too, when they failed. */
export async function continuationOfRun(run: ListRun): Promise<Continuation | null> {
  if (run.status !== "failed") return null;
  const job = listJob(run.plan);
  if (!job) return { step: null, saved: 0, reason: run.error ?? "", restart: null };
  return await isReplaced(run, job) ? null : continuationOf(run, await datasetOf(job));
}

/** How the run must start now. It is kept with the run, so that it is still true after a stop of the server. */
export async function nextJob(run: ListRun, dataset: Dataset, job: DatasetJob): Promise<{ job: DatasetJob; change: string | null }> {
  const change = changeOf(job.source, dataset);
  const base = { datasetId: job.datasetId, filter: job.filter, source: markOf(dataset) };
  const part = job.part ?? 0;
  if (change) return { change, job: { ...base, part: part + 1 } };
  return { change, job: { ...base, part, missing: job.missing ?? false, saved: job.saved === true || await savedInLog(run) } };
}

const QUEUED = { status: "queued", error: null, finished_at: null };
/** The status filter lets only one of two clicks through. */
async function claim(run: ListRun, change: Record<string, unknown>): Promise<void> {
  const mine = await maybe(db().from("runs").update({ ...QUEUED, heartbeat_at: new Date().toISOString(), ...change })
    .eq("id", run.id).eq("status", run.status).select("id").maybeSingle());
  if (!mine) throw new AppError(409, "ALREADY_RUNNING", "This run was started again a moment ago.");
}

function noteOf(next: Continuation): { summary: string; startsAt: number | null } {
  if (next.restart) return { summary: `Continue from failure: ${next.restart}, so this starts again at step 1`, startsAt: 1 };
  return { startsAt: null, summary: `Continue from failure: going on at step ${next.step}. What is finished is not done again` };
}

async function continueList(id: string): Promise<void> {
  const run: ListRun & { goal: string } = await getRun(id);
  const job = listJob(run.plan);
  const next = await continuationOfRun(run);
  if (!job || !next) throw new AppError(409, "NOTHING_LEFT", "Nothing is left to continue in this run, or a newer run of this list has replaced it.");
  const { job: started } = await nextJob(run, await datasetOf(job), job);
  await claim(run, { plan: started });
  const { summary, startsAt } = noteOf(next);
  await addStep(id, {
    node: CONTINUE_NODE, tool: null, status: "started", summary, detail: startsAt ? { startsAt } : {}, model: null, tokensIn: 0, tokensOut: 0, costUsd: 0, durationMs: null,
  });
  await startRun(id, run.goal, started);
}

/** "Continue from failure": the same run, the same log and the same companies. */
export async function continueFromFailure(id: string): Promise<void> {
  const run: ListRun & { goal: string } = await getRun(id);
  const job = listJob(run.plan);
  if (job) return startAlone(job.datasetId, () => continueList(id));
  if (run.status !== "failed") throw new AppError(409, "NOT_FAILED", "Only a failed run can be continued.");
  await claim(run, {});
  await startRun(id, run.goal, jobOf(run.plan));
}
