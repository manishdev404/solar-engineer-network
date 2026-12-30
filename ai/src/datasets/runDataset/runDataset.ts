import { type Dataset, type DatasetFilter, failedAt, LIST_STEPS, missingFields, type StepProblem } from "@testabc/shared";
import { backend } from "../../core/backendClient/backendClient";
import { logger } from "../../core/log/log";
import { memoryProgress, type Progress } from "../../core/progress/progress";
import { atStep, doneKey } from "../../core/steps/steps";
import type { Fetcher } from "../../tools/safeFetch/safeFetch";
import { completeLeads } from "../../websites/completeLeads/completeLeads";
import { readList } from "../readList/readList";
import { saveList } from "../saveList/saveList";

/** Kept when all of the list is read and every company of it is saved. Then steps 1 and 2 are never done again. */
const SAVED = "saved";

export interface StartAt {
  /** The log of an older run proves that its companies are saved, although nothing else was kept. */
  saved?: boolean;
  /** Only steps 3 to 5, for the companies of this run that still miss something. */
  missing?: boolean;
}

function firstStep(progress: Progress, hasCompanies: boolean): number {
  if (!hasCompanies) return progress.recall("records") ? 2 : 1;
  return [3, 4].find((step) => !progress.recall(doneKey(step))) ?? 5;
}

/**
 * Reads the whole dataset (all, or the chosen place). Every entry is a contract: a company we know gets it attached,
 * and a company we do not know is looked up on the map, its website and the web. Complete ones become leads with a score,
 * the others go to the failure list with what we have. A detail that no source has is not a problem of the run.
 * Returns the step that is not finished and what is left there, or null. The next start does only what `progress` does not have.
 */
export async function runDataset(
  runId: string, source: Dataset, filter: DatasetFilter | null, fetcher: Fetcher, progress: Progress = memoryProgress(), { saved = false, missing = false }: StartAt = {},
): Promise<string | null> {
  const log = logger(runId, "dataset");
  const problems: StepProblem[] = [];
  const hasCompanies = missing || progress.recall<boolean>(SAVED) === true || (saved && !progress.resumed);
  const startsAt = firstStep(progress, hasCompanies);
  const isNew = !progress.resumed && !hasCompanies;
  await log("started", isNew ? `Reading all of ${source.name}`
    : missing && !progress.resumed ? `Looking again for the companies of ${source.name} that miss something`
      : `Continuing ${source.name} where it stopped, at step ${startsAt} (${LIST_STEPS[startsAt - 1]})`, { detail: { startsAt } });

  if (hasCompanies) {
    if (!missing) await progress.keep(SAVED, true);
  } else {
    const { chosen, problem } = await atStep(1, problems, () => readList(source, filter, { fetcher, runId, log, progress }));
    if (problem) problems.push({ step: 1, reason: problem });
    if (chosen.length === 0) return failedAt(problems);
    const unsaved = await atStep(2, problems, () => saveList(chosen, { runId, dataSourceId: source.id, log, progress }));
    if (unsaved) problems.push({ step: 2, reason: unsaved });
    if (problems.length === 0) await progress.keep(SAVED, true);
  }

  // The companies that are saved go through the other steps, even when some are still missing.
  problems.push(...await completeLeads(runId, fetcher, progress, { onlyMissing: missing, before: problems }));
  if (problems.length > 0) return failedAt(problems);
  const incomplete = (await backend.leads(runId)).filter((lead) => missingFields(lead).length > 0).length;
  await log("ok", `Done: ${incomplete} companies still miss something and are on the failure list. The others are on the Leads page`);
  return null;
}
