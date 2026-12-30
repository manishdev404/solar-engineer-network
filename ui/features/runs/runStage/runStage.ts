import { LIST_STEPS } from "@testabc/shared";
import type { Step } from "@/lib/types/types";

/** What happens to a list, in this order. */
export const STAGES = LIST_STEPS;

export type StageState = "done" | "now" | "waiting";
export interface RunStage {
  /** One for each of STAGES. The last three work at the same time, so more than one can be "now". */
  states: StageState[];
  /** The newest message. */
  now: Step | undefined;
  /** What was done lately, the newest first, without the technical lines about the AI models. */
  latest: Step[];
}

const LATEST = 6;
const BY_NODE: Record<string, number> = { map: 2, enrich: 3, analyst: 4 };

/** Works out from the log where a run of a list is now. */
export function runStage(all: Step[]): RunStage {
  // A run that is continued writes into the same log. It says at which step it starts.
  const start = all.findLastIndex((step) => step.node === "dataset" && step.status === "started" && ("startsAt" in step.detail || step.summary.startsWith("Reading all of")));
  const startsAt = all[start]?.detail.startsAt;
  const steps = all.slice(Math.max(0, start)).filter((step) => step.tool !== "model");
  let index = typeof startsAt === "number" ? startsAt - 1 : 0;
  let now: Step | undefined;
  for (const step of steps) {
    index = Math.max(index, BY_NODE[step.node] ?? 0);
    now = step;
    // Only the line that ends the reading says how many entries were left out.
    if ("leftOut" in step.detail) index = Math.max(index, 1);
  }
  const last = STAGES.map((_, i): StageState => (i < index ? "done" : i === index ? "now" : "waiting"));
  // These lines say themselves when a stage has ended.
  const states = steps.some((step) => step.detail.together === true) ? last.map((state, i): StageState => {
    const own = steps.filter((step) => BY_NODE[step.node] === i);
    if (i < Math.min(...Object.values(BY_NODE))) return state;
    return own.some((step) => step.detail.finished === true) ? "done" : own.length > 0 ? "now" : "waiting";
  }) : last;
  return { states, now, latest: steps.slice(-LATEST).reverse() };
}
