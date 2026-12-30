import type { MapJob, SaveFromMap } from "@testabc/shared";
import { db, must } from "../../../core/db/db";
import { startRun } from "../../runs/service/runs.service";

/** Starts the run that saves the chosen companies, looks for what they miss, and scores them. */
export async function saveFromMap(chosen: SaveFromMap, userId: string | undefined): Promise<string> {
  const count = chosen.placeIds.length;
  const where = [chosen.pincode, chosen.district, chosen.state].filter(Boolean).join(", ");
  const goal = `Save ${count} solar ${count === 1 ? "company" : "companies"} from the map, ${where}`;
  const job: MapJob = { mapPlaces: chosen };
  const run = await must(db().from("runs").insert({ goal, plan: job, created_by: userId, heartbeat_at: new Date().toISOString() }).select("id").single());
  await startRun(run.id, goal, job);
  return run.id;
}
