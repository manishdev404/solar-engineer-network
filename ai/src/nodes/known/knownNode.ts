import { backend } from "../../core/backendClient/backendClient";
import { logger } from "../../core/log/log";
import { companies } from "../../core/steps/steps";
import type { State, Update } from "../../graph/state/state";

/** Code searches our own database, so a goal that we can answer already costs nothing more. */
export async function knownNode({ runId, currentPlan }: State): Promise<Update> {
  if (!currentPlan) throw new Error("There is no plan");
  const { ready, asked, readyIds, place } = await backend.known(runId);
  const enough = currentPlan.fromChosen || ready >= asked;
  const log = logger(runId, "known");
  if (currentPlan.fromChosen) await log("ok", `${companies(ready)} ready in ${place}. Only the chosen lists are used, so nothing is fetched`);
  else if (enough) await log("ok", `Our database has all ${asked} for ${place}, so nothing is fetched`);
  else if (ready > 0) await log("ok", `We have ${ready} of ${asked} for ${place}. Fetching more now`);
  else await log("ok", `We do not have results for ${place} yet. Fetching them now`);
  return { settled: readyIds, enough };
}
