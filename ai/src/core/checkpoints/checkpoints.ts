import { PostgresSaver } from "@langchain/langgraph-checkpoint-postgres";
import { loadEnv } from "../env/env";
import { messageOf } from "../util/util";

let saver: Promise<PostgresSaver> | undefined;

/** The one store of LangGraph checkpoints, in the schema `langgraph`. It is the only database this service writes to. */
export function getSaver(): Promise<PostgresSaver> {
  saver ??= (async () => {
    const created = PostgresSaver.fromConnString(loadEnv().DATABASE_URL, { schema: "langgraph" });
    // Without a listener, one lost idle connection would stop the whole service. The library offers no way to add it.
    const { pool } = created as unknown as { pool: { on(event: "error", listener: (error: Error) => void): void } };
    pool.on("error", (error) => console.error("checkpoint connection lost", messageOf(error)));
    await created.setup();
    return created;
  })().catch((error: unknown) => {
    saver = undefined; // so the next run tries to connect again
    throw error;
  });
  return saver;
}
