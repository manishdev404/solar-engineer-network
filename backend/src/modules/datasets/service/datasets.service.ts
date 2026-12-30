import type { Continuation, Dataset, DatasetFilter, DatasetJob, newDatasetSchema, testDatasetSchema } from "@testabc/shared";
import type { z } from "zod";
import { callAi } from "../../../core/aiClient/aiClient";
import { audit, db, DbError, maybe, must } from "../../../core/db/db";
import { AppError } from "../../../core/errors/errors";
import { continuationOf } from "../../runs/continuation/continuation";
import { startAlone } from "../../runs/oneAtATime/oneAtATime";
import { asEnded, endIfDead, startRun } from "../../runs/service/runs.service";
import { markOf } from "../../runs/sourceChange/sourceChange";

const TEST_TIMEOUT_MS = 180_000;
const RUN_FIELDS = "id, status, error, created_at, heartbeat_at, plan";

/** Every list with its last run and what can be continued in it, and how many entries and companies it gave in each state. The newest is first. */
export async function listDatasets() {
  const [datasets, numbers, runs] = await Promise.all([
    must(db().from("data_sources").select("*").order("created_at", { ascending: false })),
    must(db().from("dataset_numbers").select("*").order("entries", { ascending: false })),
    must(db().from("runs").select(RUN_FIELDS).not("plan->>datasetId", "is", null).order("created_at", { ascending: false }).limit(300)),
  ]);
  const lastRuns = new Map<string, { id: string; status: string; error: string | null; created_at: string; continuation: Continuation | null }>();
  await Promise.all(datasets.map(async (dataset) => {
    const newest = runs.find((run) => run.plan.datasetId === dataset.id);
    if (!newest) return;
    const run = asEnded(await endIfDead(newest));
    lastRuns.set(dataset.id, { id: run.id, status: run.status, error: run.error, created_at: run.created_at, continuation: await continuationOf(run, dataset) });
  }));
  return datasets.map((dataset) => ({
    ...dataset,
    numbers: numbers.filter((one) => one.data_source_id === dataset.id).map(({ data_source_id: _id, ...rest }) => rest),
    last_run: lastRuns.get(dataset.id) ?? null,
  }));
}

export async function getDataset(id: string): Promise<Dataset> {
  const row = await maybe(db().from("data_sources").select("*").eq("id", id).maybeSingle());
  if (!row) throw new AppError(404, "NOT_FOUND", "Dataset not found.");
  return row as Dataset;
}

/** Without the newest columns no business can be saved, so say it before the work and not after it. */
async function checkColumns(): Promise<void> {
  await Promise.all([
    maybe(db().from("businesses").select("metadata, email_step").limit(1)), maybe(db().from("data_sources").select("file_urls, department").limit(1)),
  ]);
}

export async function addDataset(input: z.infer<typeof newDatasetSchema>, actor: string) {
  await checkColumns();
  try {
    const row = await must(db().from("data_sources").insert({
      name: input.name, url: input.url, kind: input.kind, state: input.state, department: input.department,
      districts: input.districts, hint: input.prompt, is_official: input.isOfficial,
      ...(input.fileUrls.length > 0 && { file_urls: input.fileUrls }),
    }).select("*").single());
    await audit(actor, "add_dataset", "data_source", row.id);
    return row;
  } catch (error) {
    if (error instanceof DbError && error.code === "23505") {
      throw new AppError(409, "DATASET_EXISTS", "This URL is already in the list.");
    }
    throw error;
  }
}

/** Reads 10 to 20 records with the prompt. Nothing is saved as a business. */
export async function testDataset(id: string, input: z.infer<typeof testDatasetSchema>) {
  const dataset = await getDataset(id);
  // Not ready again until a person has seen what the new prompt gives.
  const change = { hint: input.prompt, status: "draft" as const };
  await maybe(db().from("data_sources").update(change).eq("id", id));
  return callAi("/datasets/test", { source: { ...dataset, ...change }, sampleSize: input.sampleSize }, TEST_TIMEOUT_MS);
}

export async function approveDataset(id: string, actor: string): Promise<void> {
  const row = await maybe(db().from("data_sources").update({ status: "ready" })
    .eq("id", id).not("recipe", "is", null).select("id").maybeSingle());
  if (!row) throw new AppError(409, "NOT_TESTED", "Test the dataset first, then check the records.");
  await audit(actor, "approve_dataset", "data_source", id);
}

/** "Extract again": always a new run, which reads everything and saves it as leads. Without a recipe the AI first plans how to read the dataset. */
export async function runDataset(id: string, filter: DatasetFilter | null, userId: string | undefined): Promise<string> {
  const dataset = await getDataset(id);
  await checkColumns();
  const place = filter ? [filter.pincode, filter.district, filter.state].filter(Boolean).join(", ") : "all places";
  const goal = `Run dataset "${dataset.name}" for ${place}`;
  // The mark shows later if this run still belongs to the list as it is then.
  const job: DatasetJob = { datasetId: id, filter, source: markOf(dataset) };
  return startAlone(id, async () => {
    const run = await must(db().from("runs").insert({ goal, plan: job, created_by: userId }).select("id").single());
    await startRun(run.id, goal, job);
    return run.id;
  });
}
