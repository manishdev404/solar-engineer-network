import type { Plan } from "@testabc/shared";
import { Annotation } from "@langchain/langgraph";

/** Small on purpose: businesses live in the database, not in the checkpoint. */
export const RunState = Annotation.Root({
  runId: Annotation<string>,
  goal: Annotation<string>,
  /** The names of the lists and maps that a person chose. Null: search everywhere. */
  chosen: Annotation<string | null>,
  currentPlan: Annotation<Plan | null>,
  /** Companies that were ready before this goal, so nothing is looked up or paid for again. */
  settled: Annotation<string[]>,
  /** Nothing has to be fetched. */
  enough: Annotation<boolean>,
  /** Set when the goal cannot be done. The run ends with this message. */
  stopReason: Annotation<string | null>,
});
export type State = typeof RunState.State;
export type Update = Partial<State>;
