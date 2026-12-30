import { type CompleteJob, type completeBatchSchema, FAILURE_STAGES, provenPlace } from "@testabc/shared";
import type { z } from "zod";
import { db, maybe, must } from "../../../core/db/db";
import { AppError } from "../../../core/errors/errors";
import { startRun } from "../../runs/service/runs.service";
import { listLeads } from "../list/list";

const STALE_AFTER_MS = 10 * 60_000;

/** Two batches at once would pay twice for the same leads. A batch without a sign of life does not count. */
async function checkNoneRunning(): Promise<void> {
  const since = new Date(Date.now() - STALE_AFTER_MS).toISOString();
  const running = await must(db().from("runs").select("id").eq("plan->>completeLeads", "true")
    .in("status", ["queued", "running"]).gt("heartbeat_at", since).limit(1));
  if (running.length > 0) throw new AppError(409, "BATCH_RUNNING", "Another batch is still running. Wait until it has finished.");
}

/** Starts one batch: the leads that waited longest, in the chosen place. */
export async function startBatch({ size, datasetId, runId, search, ...place }: z.infer<typeof completeBatchSchema>, userId: string | undefined): Promise<string> {
  await checkNoneRunning();
  const leads = await listLeads({ place, datasetId, runId, search, stages: FAILURE_STAGES, oldestFirst: true, limit: size });
  if (leads.length === 0) throw new AppError(409, "NOTHING_TO_COMPLETE", "No company with these filters is on the failure list.");

  // The India Post list gives the state and district for free, so the AI does not have to look for them.
  for (const lead of leads) {
    const filled = provenPlace(lead);
    if (filled.state !== lead.state || filled.district !== lead.district) await maybe(db().from("businesses").update({ state: filled.state, district: filled.district }).eq("id", lead.id));
  }

  const where = [place.pincode, place.district, place.state].filter(Boolean).join(", ") || "all places";
  const goal = `Look again for ${leads.length} companies of the failure list, ${where}`;
  const job: CompleteJob = { completeLeads: true };
  const run = await must(db().from("runs").insert({ goal, plan: job, created_by: userId, heartbeat_at: new Date().toISOString() }).select("id").single());
  await maybe(db().from("run_leads").insert(leads.map((lead) => ({ run_id: run.id, business_id: lead.id }))));
  await startRun(run.id, goal, job);
  return run.id;
}
