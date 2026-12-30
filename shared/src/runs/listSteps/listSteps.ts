/** What happens to a list, in this order. A person sees them as step 1 to 5. */
export const LIST_STEPS = ["Read the list", "Save the companies", "Look on the map", "Websites and web", "Check and score"] as const;

/** What went wrong at a step, and what is left to do there. */
export interface StepProblem { step: number; reason: string }

const nameOf = (step: number) => `step ${step} (${LIST_STEPS[step - 1] ?? "unknown"})`;

/** How a run says that it failed. The first step counts, because the work goes on there. */
export function failedAt(problems: StepProblem[]): string {
  const [first, ...others] = [...problems].sort((a, b) => a.step - b.step);
  if (!first) return "";
  return [`Failed at ${nameOf(first.step)}: ${first.reason}`, ...others.map((one) => `Also at ${nameOf(one.step)}: ${one.reason}`)].join(". ");
}

/** Reads what `failedAt` wrote. Null for any other error, such as a server that was gone. */
export function readFailure(error: string | null): StepProblem | null {
  const match = /^Failed at step (\d) \([^)]*\): ([\s\S]*)$/.exec(error ?? "");
  return match ? { step: Number(match[1]), reason: match[2] ?? "" } : null;
}

/** From here on, every company is already saved. One that a step cannot finish is on the failure list, so nothing is lost. */
const FIRST_LOOK = 3;

/** True when a run that went to its end has read and saved everything, and only some companies are not finished. That is a success. */
export const isPartial = (problem: string | null) => (readFailure(problem)?.step ?? 0) >= FIRST_LOOK;

/** Older runs of that kind were saved as failed. These words say that a run went to its end, and did not break. */
const LEFT = /could not be (?:looked up|checked)|left to look up/;
export const wasPartial = (error: string | null) => isPartial(error) && (error ?? "").split(/\. Also at step /).every((part) => LEFT.test(part));

/** Why some companies are not finished, without the technical answer of the AI provider. Null when there is nothing to say. */
export const partialReason = (error: string | null): string | null =>
  (isPartial(error) ? readFailure(error)?.reason.replace(/: the AI provider replied \d+: \{[\s\S]*\}\s*/, "") ?? null : null);
