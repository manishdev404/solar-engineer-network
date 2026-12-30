import { failedAt, type StepProblem } from "@testabc/shared";
import { messageOf } from "../util/util";

/** The backend continues a run that ends with exactly these words by itself, because the work had no problem of its own. */
export const BACKEND_GONE = "The backend is not reachable";

/** Does the work of one step. If it breaks, the error also names the step, and what went wrong at the steps before it. */
export async function atStep<T>(step: number, before: StepProblem[], work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    const reason = messageOf(error);
    if (reason === BACKEND_GONE) throw error;
    throw new Error(failedAt([...before, { step, reason }]), { cause: error });
  }
}

/** Kept once a step and all steps before it are done without a problem. */
export const doneKey = (step: number) => `done:${step}`;
export const companies = (count: number) => `${count} ${count === 1 ? "company" : "companies"}`;
