/**
 * What "Continue from failure" would do for a failed run. There is none for a run that works or that went to its end:
 * the companies that it could not finish are on the failure list, and "Look again" there is for them.
 */
export interface Continuation {
  /** Why it must start at step 1 again, such as another prompt. Null when it goes on with what it has. */
  restart: string | null;
  /** Null for work that is not a list. */
  step: number | null;
  saved: number;
  reason: string;
}

const companies = (count: number) => `${count} ${count === 1 ? "company" : "companies"}`;

function stateOf({ step, saved, reason }: Continuation): string {
  if (step === null) return reason;
  const done = [step > 1 && (step === 2 ? "Step 1 done" : `Steps 1-${step - 1} done`), saved > 0 && `${companies(saved)} saved`].filter(Boolean).join(", ");
  return `${done && `${done}. `}Failed at step ${step}: ${reason}`;
}

/** The sentence beside the button. */
export const continuationText = (next: Continuation) =>
  (next.restart ? `${stateOf(next).replace(/[^.]$/, "$&.")} ${next.restart}, so it starts again at step 1 and uses AI credit again.` : stateOf(next));
