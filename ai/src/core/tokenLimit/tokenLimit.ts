import { loadEnv } from "../env/env";

const LEAST_ANSWER_TOKENS = 1500;
const SMALL = 20_000;
/** Tokens per minute that the account has for each model, as the provider's last reply said. */
const perMinute = new Map<string, number>();

export const setTokenLimit = (model: string, limit: number) => { if (limit > 0) perMinute.set(model, limit); };
export const tokenLimit = (model: string) => perMinute.get(model);

/** On a small account an answer about a long text would be cut off, so the text must be cut into smaller pieces.
 * Gemini and NVIDIA limit requests and not tokens, so with one of those keys the pieces can be longer. */
export const isSmallAccount = () => !loadEnv().GEMINI_API_KEY && !loadEnv().NVIDIA_AI_API_KEY && [...perMinute.values()].some((limit) => limit < SMALL);

/** The provider counts the room for the answer as if it were used, so on a small account we must reserve less. */
export function answerRoom(limit: number | undefined, wanted: number, questionLength: number): number {
  if (!limit) return wanted;
  const question = Math.ceil(questionLength / 3);
  return Math.max(LEAST_ANSWER_TOKENS, Math.min(wanted, Math.floor(limit / 2), limit - question));
}
