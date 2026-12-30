import type { StepProblem } from "@testabc/shared";
import { backend } from "../../core/backendClient/backendClient";
import { isOnFailureList, type Lead } from "../../core/lead/lead";
import { openLine, type Place } from "../../core/line/line";
import { memoryProgress, type Progress } from "../../core/progress/progress";
import { atStep, doneKey } from "../../core/steps/steps";
import { completeFromMap } from "../../map/completeFromMap/completeFromMap";
import { checkLeads } from "../../nodes/analyst/analystNode";
import type { Fetcher } from "../../tools/safeFetch/safeFetch";
import { enrichLeads } from "../enrichLeads/enrichLeads";

interface Options {
  /** Leaves every complete company alone. */
  onlyMissing?: boolean;
  /** What went wrong at the steps before these. */
  before?: StepProblem[];
}

/** How a step ended. `whole` is false when it was stopped because another step broke. */
type End = { step: number } & ({ reason: string | null; whole: boolean } | { error: unknown });

/**
 * Steps 3 to 5, after a dataset was read, and for "Look again" on the failure list: the map first, then the company's own website, then the web.
 * Then every company is checked and the backend scores it. What is still missing after this stays on the failure list.
 * The steps work at the same time, like an assembly line: a company goes to the next step as soon as one is finished with it.
 * A company that `progress` knows is finished is left out. Returns the steps that are not finished; what was found is already saved.
 */
export async function completeLeads(
  runId: string, fetcher: Fetcher, progress: Progress = memoryProgress(), { onlyMissing = false, before = [] }: Options = {},
): Promise<StepProblem[]> {
  const all = await atStep(3, before, () => backend.leads(runId));
  // Chosen once: a company that gets its last detail at step 4 must still be checked at step 5.
  const chosen = onlyMissing ? new Set(await progress.remember("companies", async () => all.filter(isOnFailureList).map((lead) => lead.id))) : null;
  const wanted = (lead: Lead) => !chosen || chosen.has(lead.id) || isOnFailureList(lead);

  const steps = [
    { step: 3, work: (place: Place) => completeFromMap(runId, { progress, wanted, place }) },
    { step: 4, work: (place: Place) => enrichLeads(runId, fetcher, { again: true, progress, wanted, place }) },
    { step: 5, work: (place: Place) => checkLeads(runId, fetcher, { progress, wanted, place }) },
  ].filter(({ step }) => !progress.recall(doneKey(step)));

  const abort = new AbortController();
  let line = openLine(all.map((lead) => lead.id));
  line.close();
  const ends = await Promise.all(steps.map(async ({ step, work }): Promise<End> => {
    const ids = line;
    const next = openLine<string>();
    line = next;
    try {
      const reason = await work({ ids, pass: next.push, signal: abort.signal });
      // Nobody is lost when a step ends without taking all of them.
      for await (const id of ids) next.push(id);
      return { step, reason, whole: !abort.signal.aborted };
    } catch (error) {
      abort.abort();
      return { step, error };
    } finally {
      next.close();
    }
  }));

  const problems: StepProblem[] = [];
  for (const end of ends) {
    if ("error" in end) await atStep(end.step, [...before, ...problems], () => Promise.reject(end.error));
    else if (!end.whole) continue;
    else if (end.reason) problems.push({ step: end.step, reason: end.reason });
    // With a problem before it, more companies can still arrive at this step.
    else if (before.length + problems.length === 0) await progress.keep(doneKey(end.step), true);
  }
  return problems;
}
