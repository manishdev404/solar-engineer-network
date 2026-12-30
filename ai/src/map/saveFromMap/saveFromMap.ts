import { failedAt, type SaveFromMap, type StepProblem } from "@testabc/shared";
import { logger } from "../../core/log/log";
import type { Progress } from "../../core/progress/progress";
import { atStep, companies, doneKey } from "../../core/steps/steps";
import { saveList } from "../../datasets/saveList/saveList";
import type { Fetcher } from "../../tools/safeFetch/safeFetch";
import { completeLeads } from "../../websites/completeLeads/completeLeads";
import { firmsOnMap } from "../searchMap/searchMap";

/** The same steps as for a list. Here the map is the list. */
const READ = 1;
const SAVE = 2;

/**
 * Saves the companies that a person chose on the map, then completes and scores them like the companies of a list.
 * Only the ids come from the screen. The details are read from the map again, so nobody can send invented ones.
 */
export async function saveFromMap(runId: string, { placeIds, ...search }: SaveFromMap, fetcher: Fetcher, progress: Progress): Promise<string | null> {
  const log = logger(runId, "dataset");
  const chosen = await atStep(READ, [], () => progress.remember("chosen", async () => {
    await log("started", `Reading ${companies(placeIds.length)} from the open map`, { tool: "overture" });
    const wanted = new Set(placeIds);
    const firms = (await firmsOnMap(search)).filter((firm) => wanted.has(firm.placeId));
    // Thrown and not returned, so that nothing is kept and the next start looks again.
    if (firms.length === 0) throw new Error("None of these companies is on the map in this place");
    const gone = wanted.size - firms.length;
    if (gone > 0) await log("skipped", `${companies(gone)} of these are no longer on the map in this place`, { tool: "overture" });
    return firms.map((firm) => firm.business);
  }));

  const problems: StepProblem[] = [];
  if (!progress.recall(doneKey(SAVE))) {
    const reason = await atStep(SAVE, [], () => saveList(chosen, { runId, dataSourceId: null, log, progress }));
    if (reason) problems.push({ step: SAVE, reason });
    else await progress.keep(doneKey(SAVE), true);
  }
  // A company that we knew already and that misses nothing is left alone, because looking again costs AI credit.
  return failedAt([...problems, ...await completeLeads(runId, fetcher, progress, { onlyMissing: true, before: problems })]) || null;
}
