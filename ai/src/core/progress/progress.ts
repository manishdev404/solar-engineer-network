import { createHash } from "node:crypto";
import { type BaseCheckpointSaver, emptyCheckpoint } from "@langchain/langgraph";
import { getSaver } from "../checkpoints/checkpoints";
import { messageOf } from "../util/util";

/** What a run has finished already, so that it continues there after the server was stopped. */
export interface Progress {
  /** True when an earlier start of this run got somewhere. */
  readonly resumed: boolean;
  /** The saved result of a piece of work, or undefined when it was not finished. Only our own code writes them. */
  recall<T>(key: string): T | undefined;
  keep(key: string, value: unknown): Promise<void>;
  /** The saved result, or the work is done now and its result is kept. */
  remember<T>(key: string, work: () => Promise<T>): Promise<T>;
  /** Removes everything that was kept. */
  forget(): Promise<void>;
}

const CHANNEL = "result";

export const keyOf = (...parts: unknown[]) => createHash("sha256").update(JSON.stringify(parts)).digest("hex").slice(0, 32);

/** Keeps the results only while the service runs. For work that nobody continues, and for tests. */
export function memoryProgress(known = new Map<string, unknown>(), store?: { save(key: string, value: unknown): Promise<void>; clear(): Promise<void> }): Progress {
  const progress: Progress = {
    resumed: known.size > 0,
    recall: <T>(key: string) => known.get(key) as T | undefined,
    async keep(key, value) {
      known.set(key, value);
      await store?.save(key, value);
    },
    async remember(key, work) {
      const before = progress.recall<Awaited<ReturnType<typeof work>>>(key);
      if (before !== undefined) return before;
      const value = await work();
      await progress.keep(key, value);
      return value;
    },
    async forget() {
      known.clear();
      await store?.clear();
    },
  };
  return progress;
}

/**
 * Opens what was kept under this name. Every result is one small row beside a LangGraph checkpoint, so a long list
 * does not write its whole state again after each step. If the store cannot be used, the run still works,
 * but it starts from the beginning after a stop.
 */
export async function openProgress(name: string, load: () => Promise<BaseCheckpointSaver> = getSaver): Promise<Progress> {
  const complain = (error: unknown) => console.error(`the progress of ${name} is not kept:`, messageOf(error));
  try {
    const saver = await load();
    const thread = { configurable: { thread_id: name, checkpoint_ns: "" } };
    const found = await saver.getTuple(thread);
    const config = found?.config ?? await saver.put(thread, emptyCheckpoint(), { source: "input", step: -1, parents: {} }, {});
    const at = { configurable: { ...thread.configurable, checkpoint_id: String(config.configurable?.checkpoint_id) } };
    const known = new Map((found?.pendingWrites ?? []).filter(([, channel]) => channel === CHANNEL).map(([key, , value]) => [key, value]));
    return memoryProgress(known, {
      save: (key, value) => saver.putWrites(at, [[CHANNEL, value]], key).catch(complain),
      clear: () => saver.deleteThread(name).catch(complain),
    });
  } catch (error) {
    complain(error);
    return memoryProgress();
  }
}

/** Does work that can continue after a stop. What was kept is removed when the work is done, but stays for a retry after a problem. */
export async function withProgress(
  name: string, work: (progress: Progress) => Promise<string | null>, load?: () => Promise<BaseCheckpointSaver>,
): Promise<string | null> {
  const progress = await openProgress(name, load);
  const problem = await work(progress);
  if (problem === null) await progress.forget();
  return problem;
}
