import { isPartial } from "@testabc/shared";
import { backend } from "../backendClient/backendClient";
import { forgetSpent, setSpent } from "../model/model";
import { messageOf } from "../util/util";

const running = new Set<string>();
/** The backend refuses a longer one, and then the run would not end. */
const MAX_REASON = 2000;

/** The runs that this service is working on. A run that says "running" and is not here was lost when a server stopped. */
export const activeRuns = () => [...running];

/**
 * Runs work in the background and always reports how it ended.
 * The work returns a reason if it could not do what was asked, or null if it finished. When only some companies are left,
 * the run has still completed, and the reason is kept with it.
 */
export async function trackRun(runId: string, work: () => Promise<string | null>): Promise<void> {
  if (running.has(runId)) return;
  running.add(runId);
  try {
    await backend.updateRun(runId, { status: "running", error: null });
    setSpent(runId, (await backend.context(runId)).costUsd);
    const problem = (await work())?.slice(0, MAX_REASON);
    await backend.updateRun(runId, problem ? { status: isPartial(problem) ? "completed" : "failed", error: problem } : { status: "completed" });
  } catch (error) {
    console.error(`run ${runId} failed`, error);
    await backend.updateRun(runId, { status: "failed", error: messageOf(error).slice(0, MAX_REASON) })
      // If the backend is down too, it finds this run when it is back, and continues it.
      .catch((second: unknown) => console.error("could not report the failure", messageOf(second)));
  } finally {
    forgetSpent(runId);
    running.delete(runId);
  }
}
