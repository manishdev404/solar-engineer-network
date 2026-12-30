import { Worker } from "node:worker_threads";
import type { OpenScan } from "../scanReader/scanReader";

export type Answer = { text: string } | { error: string };

/**
 * A scan reader in a thread of its own. Reading a picture is real computing: in the main thread it would stop every
 * other run of this service for as long as it takes.
 */
export const scanThread: OpenScan = async (body) => {
  // Our keys are in the environment. The thread needs none of them.
  const thread = new Worker(new URL("./start.mjs", import.meta.url), { workerData: body, execArgv: [], env: { PATH: process.env.PATH, HOME: process.env.HOME } });
  let gone: Error | null = null;
  let settle: ((answer: Answer) => void) | null = null;
  const end = (error: Error) => { gone ??= error; settle?.({ error: gone.message }); };
  thread.on("message", (answer: Answer) => settle?.(answer));
  thread.on("error", end);
  thread.on("exit", () => end(new Error("The scan reader stopped")));
  const answer = async (): Promise<string> => {
    const result = await new Promise<Answer>((done) => {
      settle = done;
      if (gone) done({ error: gone.message });
    });
    settle = null;
    if ("error" in result) throw new Error(result.error);
    return result.text;
  };
  const ask = (page: number | null) => {
    thread.postMessage(page);
    return answer();
  };
  try {
    await answer();
  } catch (error) {
    await thread.terminate();
    throw error;
  }
  return {
    read: ask,
    isBroken: () => gone !== null,
    async close() {
      await ask(null).catch(() => {});
      await thread.terminate();
    },
  };
};
