import { db, must } from "../../../core/db/db";
import { AppError } from "../../../core/errors/errors";
import { endIfDead } from "../service/runs.service";

const isRunning = () => new AppError(409, "ALREADY_RUNNING", "This list is being extracted now. Wait until it has finished.");
const starting = new Set<string>();

/**
 * Two runs of one list would read and pay for everything twice. The screen blocks it too, but another tab may not know yet.
 * Two clicks can both find that nothing is running, so while one of them starts the list, the other one is refused.
 */
export async function startAlone<T>(datasetId: string, start: () => Promise<T>): Promise<T> {
  if (starting.has(datasetId)) throw isRunning();
  starting.add(datasetId);
  try {
    const runs = await must(db().from("runs").select("id, status, created_at, heartbeat_at").eq("plan->>datasetId", datasetId).in("status", ["queued", "running"]));
    for (const run of runs) if (["queued", "running"].includes((await endIfDead(run)).status)) throw isRunning();
    return await start();
  } finally {
    starting.delete(datasetId);
  }
}
