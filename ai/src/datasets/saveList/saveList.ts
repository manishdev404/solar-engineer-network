import type { ExtractedBusiness } from "@testabc/shared";
import { atOnce } from "../../core/atOnce/atOnce";
import type { Log } from "../../core/log/log";
import { keyOf, type Progress } from "../../core/progress/progress";
import { companies } from "../../core/steps/steps";
import { forEachLimited, messageOf } from "../../core/util/util";
import { describeCounts, emptyCounts, type SaveCounts, saveRecord } from "../saveRecord/saveRecord";

const PROGRESS_EVERY = 25;

/**
 * Step 2. Saves every entry that is not saved yet, some at the same time. The backend lets entries wait for each other that
 * can be the same company. One that fails does not stop the others. Returns what is left, or null.
 */
export async function saveList(
  records: ExtractedBusiness[], { runId, dataSourceId, log, progress }: { runId: string; dataSourceId: string | null; log: Log; progress: Progress },
): Promise<string | null> {
  const counts = emptyCounts();
  let failed = 0;
  let done = 0;
  const same = new Map<string, number>();
  const entries = records.map((record) => {
    // The same entry can stand in a list twice, so each one has its own number.
    const content = keyOf("saved", record);
    const number = (same.get(content) ?? 0) + 1;
    same.set(content, number);
    return { record, key: `${content}:${number}` };
  });
  await forEachLimited(entries, atOnce().SAVES_AT_ONCE, async ({ record, key }) => {
    const saved = progress.recall<keyof SaveCounts>(key);
    if (saved) {
      counts[saved]++;
      done++;
      return;
    }
    try {
      await progress.keep(key, await saveRecord({ runId, record, dataSourceId, googlePlaceId: null, counts, log }));
    } catch (error) {
      failed++;
      await log("failed", `Could not save "${record.name}"`, { detail: { error: messageOf(error) } });
    }
    // Also keeps the heartbeat alive on a long list.
    if (++done % PROGRESS_EVERY === 0) await log("ok", `Saved ${done - failed} of ${records.length}`);
  });
  // The backend reads "Finished" and "not saved" to know if an older run saved everything.
  await log(failed ? "failed" : "ok", `Finished: ${describeCounts(counts)}${failed ? `, ${failed} not saved` : ""}`);
  return failed ? `${companies(failed)} of ${records.length} could not be saved` : null;
}
