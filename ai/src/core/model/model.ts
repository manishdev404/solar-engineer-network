import { z } from "zod";
import { atOnce } from "../atOnce/atOnce";
import { type Env, loadEnv } from "../env/env";
import type { LessonArea } from "@testabc/shared";
import { lessonsFor, withLessons } from "../lessons/lessons";
import { logger } from "../log/log";
import type { Prompt } from "../pageData/pageData";
import { type GeminiUse, mainProvider, type Provider, providers, type Tier } from "../providers/providers";
import { slots } from "../slots/slots";
import { answerRoom, setTokenLimit, tokenLimit } from "../tokenLimit/tokenLimit";
import { messageOf, sleep } from "../util/util";

/** Asks the AI providers. All of them use the same chat format. */
const HTTP_ATTEMPTS = 3;
/** With a backup it is better to go there than to keep waiting. */
const ATTEMPTS_WITH_BACKUP = 2;
const TIMEOUT_MS = 120_000;
/** A plan or an email takes 2 to 15 seconds. A person waits for it, so a provider that hangs is left for the backup soon. */
const WRITING_TIMEOUT_MS = 35_000;
/** A free model sometimes never answers. A piece of a list takes about 40 seconds, and the backup is free to ask. */
const READING_TIMEOUT_MS = 60_000;
/** A provider that just failed is asked last for this long, so that not every question waits for it. */
const REST_MS = 60_000;
const DAILY_REST_MS = 60 * 60_000;
const MAX_ANSWER_TOKENS = 16_000;
const MAX_SEARCH_TOKENS = 4000;
const LONGEST_WAIT_MS = 90_000;

export class CostLimitError extends Error {}
/** The answer was cut off. Asking the same again would be cut off too, so the caller must ask for less. */
export class TruncatedError extends Error {}
/** No answer in time. A shorter question is the better way here too. */
class TooSlowError extends TruncatedError {}

class RateLimitError extends Error {
  constructor(message: string, readonly waitMs: number) { super(message); }
}

const spent = new Map<string, number>();
/** A retried run must continue counting from what it already cost. */
export const setSpent = (runId: string, usd: number) => spent.set(runId, usd);
export const forgetSpent = (runId: string) => spent.delete(runId);

const UNSUPPORTED = new Set([
  "$schema", "minLength", "maxLength", "minimum", "maximum", "exclusiveMinimum", "exclusiveMaximum",
  "minItems", "maxItems", "format", "pattern",
]);

/** Providers reject some JSON schema keywords. Zod still checks all of them on the answer. */
function providerSchema(schema: z.ZodType): unknown {
  const clean = (value: unknown, isPropertyMap: boolean): unknown => {
    if (Array.isArray(value)) return value.map((item) => clean(item, false));
    if (!value || typeof value !== "object") return value;
    // Groq refuses a choice inside a choice, which is what a nullable union becomes.
    if (!isPropertyMap && "anyOf" in value && Array.isArray(value.anyOf)) {
      const flat = value.anyOf.flatMap((one: unknown) =>
        (one && typeof one === "object" && "anyOf" in one && Array.isArray(one.anyOf) ? one.anyOf as unknown[] : [one]));
      return { ...value, anyOf: flat.map((one) => clean(one, false)) };
    }
    return Object.fromEntries(Object.entries(value)
      // Inside "properties" the keys are our own field names, so none is removed.
      .filter(([key]) => isPropertyMap || !UNSUPPORTED.has(key))
      .map(([key, item]) => [key, clean(item, key === "properties" && !isPropertyMap)]));
  };
  return clean(z.toJSONSchema(schema), false);
}

const completionSchema = z.object({
  choices: z.array(z.object({ message: z.object({ content: z.string().nullable() }), finish_reason: z.string().nullish() })).min(1),
  usage: z.object({ prompt_tokens: z.number(), completion_tokens: z.number() }),
});
type Message = { role: "system" | "user" | "assistant"; content: string };

type Body = { model: string; messages: Message[]; max_completion_tokens: number; [option: string]: unknown };

/** The main provider limits the words per minute. Too many questions at once would only be refused, and then wait longer. */
const mainSlots = slots(() => atOnce().AI_AT_ONCE);
const hasOwnTurns = ({ name }: Provider) => name === "NVIDIA" || name === "Gemini";

function request(provider: Provider, body: Body, attempts = HTTP_ATTEMPTS, timeoutMs = TIMEOUT_MS) {
  const send = () => sendRequest(provider, body, attempts, timeoutMs);
  return hasOwnTurns(provider) ? send() : mainSlots(send);
}

async function sendRequest(provider: Provider, body: Body, attempts: number, timeoutMs: number) {
  const questionLength = JSON.stringify([body.messages, body.response_format]).length;
  let problem = "";
  for (let attempt = 1; attempt <= attempts; attempt++) {
    const room = answerRoom(tokenLimit(body.model), body.max_completion_tokens, questionLength);
    let waitMs = 1000 * 3 ** attempt;
    await provider.turn();
    try {
      const response = await fetch(provider.url, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${provider.key}` },
        body: JSON.stringify({ ...body, max_completion_tokens: room }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      setTokenLimit(body.model, Number(response.headers.get("x-ratelimit-limit-tokens")));
      if (response.ok) return completionSchema.parse(await response.json());
      problem = `the AI provider replied ${response.status}: ${(await response.text()).slice(0, 500)}`;
      // An answer that was cut off is not valid JSON, and with a strict schema that comes back as this error.
      if (response.status === 400 && problem.includes("json_validate_failed")) throw new TruncatedError(problem);
      // Too large for the account's limit. The caller must ask for less, as with an answer that is cut off.
      if (response.status === 413) {
        const smaller = answerRoom(tokenLimit(body.model), body.max_completion_tokens, questionLength);
        if (smaller < room) continue; // the reply told us the limit, so now it can fit
        throw new TruncatedError(problem);
      }
      if (response.status !== 429 && response.status < 500) break;
      // Google does not send the time to wait for a daily limit, but it names the limit.
      if (response.status === 429 && /per\s?day/i.test(problem)) {
        throw new RateLimitError(`The AI provider's limit for today is used up: ${problem}`, DAILY_REST_MS);
      }
      const retryAfter = Number(response.headers.get("retry-after"));
      if (retryAfter * 1000 > LONGEST_WAIT_MS) {
        // A daily limit. Waiting inside the run would only look like it is stuck.
        throw new RateLimitError(`The AI provider's limit is used up. Try again in about ${Math.ceil(retryAfter / 60)} minutes.`, retryAfter * 1000);
      }
      if (retryAfter > 0) waitMs = retryAfter * 1000 + 500;
    } catch (error) {
      if (error instanceof RateLimitError || error instanceof TruncatedError) throw error;
      problem = `the AI provider could not be reached: ${messageOf(error)}`;
      // It took the whole time once, so asking the same again would take as long.
      if (error instanceof Error && error.name === "TimeoutError") throw new TooSlowError(problem);
    }
    if (attempt < attempts) await sleep(waitMs);
  }
  throw new Error(problem);
}

function checkLimit(env: Env, runId: string | null): void {
  if (runId && (spent.get(runId) ?? 0) >= env.MAX_COST_PER_RUN_USD) {
    throw new CostLimitError(`This run reached its AI cost limit of $${env.MAX_COST_PER_RUN_USD}`);
  }
}

const restUntil = new Map<string, number>();

/**
 * Asks the providers in order, until one answers. One that rests is asked last instead of never:
 * when the others have used up their limit for the day, it is still the only one that can answer.
 */
async function ask(asked: Provider[], tier: Tier, body: (provider: Provider) => Body, log: ReturnType<typeof logger>) {
  const restOf = ({ name }: Provider) => Math.max(0, (restUntil.get(name) ?? 0) - Date.now());
  const list = asked.map((provider) => ({ provider, rest: restOf(provider) }))
    .sort((a, b) => a.rest - b.rest).map(({ provider }) => provider);
  let tooSlow: TooSlowError | null = null;
  for (const [index, provider] of list.entries()) {
    const backup = list[index + 1];
    try {
      const answer = backup
        ? await request(provider, body(provider), ATTEMPTS_WITH_BACKUP, tier === "fast" ? READING_TIMEOUT_MS : WRITING_TIMEOUT_MS)
        : await request(provider, body(provider));
      return { provider, answer };
    } catch (error) {
      if (error instanceof TooSlowError) tooSlow = error;
      // Another provider would cut a long answer off too. The caller must ask for less.
      else if (error instanceof TruncatedError) throw error;
      restUntil.set(provider.name, Date.now() + (error instanceof RateLimitError ? error.waitMs : REST_MS));
      if (!backup) throw tooSlow ?? error;
      await log("skipped", `${provider.name} did not answer, so ${backup.name} is asked`, { tool: "model", detail: { problem: messageOf(error).slice(0, 500) } });
    }
  }
  throw new Error("No AI provider is set up");
}

/** These models at Groq can search the web, always follow a JSON schema, and can be told to think less. */
const isGptOss = ({ name, model }: Provider) => name === "Groq" && model.startsWith("openai/gpt-oss");

export function searchReady(): boolean {
  const env = loadEnv();
  return isGptOss(mainProvider(env, "fast"));
}

/** Lets the provider search the web, and gives the answer as text. Searching cannot be combined with a JSON schema. */
export async function searchWeb({ prompt, runId, node }: { prompt: Prompt; runId: string; node: string }): Promise<string> {
  const env = loadEnv();
  checkLimit(env, runId);
  const started = Date.now();
  const answer = await request(mainProvider(env, "fast"), {
    model: env.MODEL_FAST, temperature: 0, max_completion_tokens: MAX_SEARCH_TOKENS, reasoning_effort: "low",
    messages: [{ role: "system", content: prompt.system }, { role: "user", content: prompt.user }],
    // The only tool a model ever gets. It can look, but it cannot change anything.
    tools: [{ type: "browser_search" }], tool_choice: "required",
  });
  const { prompt_tokens: tokensIn, completion_tokens: tokensOut } = answer.usage;
  const costUsd = (tokensIn * env.PRICE_FAST_IN + tokensOut * env.PRICE_FAST_OUT) / 1_000_000 + env.PRICE_WEB_SEARCH;
  spent.set(runId, (spent.get(runId) ?? 0) + costUsd);
  await logger(runId, node)("ok", `Searched the web (${prompt.name})`, {
    tool: "web_search", model: env.MODEL_FAST, tokensIn, tokensOut, costUsd, durationMs: Date.now() - started,
  });
  return answer.choices[0]?.message.content ?? "";
}

export async function callStructured<T>(options: {
  tier: Tier; prompt: Prompt; schema: z.ZodType<T>; runId: string | null; node: string;
  /** Without it, Gemini is never asked. */
  gemini?: GeminiUse;
  /** The lessons of this area are added to the prompt. */
  area?: LessonArea;
}): Promise<T> {
  const env = loadEnv();
  const { tier, prompt, schema, runId, node, gemini, area } = options;
  const lessons = area ? await lessonsFor(area) : [];
  const log = logger(runId, node);
  const messages: Message[] = [
    { role: "system", content: withLessons(prompt.system, lessons) }, { role: "user", content: prompt.user },
  ];

  let problem = "";
  for (let attempt = 1; attempt <= 2; attempt++) {
    checkLimit(env, runId);
    const started = Date.now();
    // No tools are passed here, so text on a scraped page cannot trigger an action.
    const { provider, answer } = await ask(providers(env, tier, gemini), tier, (to) => ({
      model: to.model, messages, temperature: 0, max_completion_tokens: MAX_ANSWER_TOKENS,
      // Copying text needs little thinking, and thinking uses up the limit per minute.
      ...(tier === "fast" && (isGptOss(to) || to.name === "Gemini") && { reasoning_effort: "low" }),
      ...(to.name === "NVIDIA" && { chat_template_kwargs: { enable_thinking: false } }),
      response_format: {
        type: "json_schema",
        // Groq accepts strict mode only on some models. Zod checks the answer either way.
        json_schema: { name: "answer", schema: providerSchema(schema), strict: to.name !== "Groq" || isGptOss(to) },
      },
    }), log);
    const { model, priceIn, priceOut } = provider;
    const { prompt_tokens: tokensIn, completion_tokens: tokensOut } = answer.usage;
    const costUsd = (tokensIn * priceIn + tokensOut * priceOut) / 1_000_000;
    if (runId) spent.set(runId, (spent.get(runId) ?? 0) + costUsd);

    const content = answer.choices[0]?.message.content ?? "";
    const truncated = answer.choices[0]?.finish_reason === "length";
    let value: T | undefined;
    // A cut-off list can still be valid JSON, with the last entries silently missing.
    if (truncated) problem = "The answer was cut off at the length limit.";
    else try {
      const parsed = schema.safeParse(JSON.parse(content));
      if (parsed.success) value = parsed.data;
      else problem = z.prettifyError(parsed.error);
    } catch {
      problem = "The answer was not valid JSON.";
    }
    const ok = value !== undefined;
    await log(ok ? "ok" : "failed", ok ? `AI answered (${prompt.name}${lessons.length > 0 ? `, with ${lessons.length} learned` : ""})` : `AI answer was not usable (${prompt.name}, try ${attempt} of 2)`, {
      tool: "model", model, tokensIn, tokensOut, costUsd, durationMs: Date.now() - started,
      detail: { ...(!ok && { problem: problem.slice(0, 1000) }), ...(lessons.length > 0 && { lessons }) },
    });
    if (value !== undefined) return value;
    if (truncated) throw new TruncatedError(`The AI answer was too long (${prompt.name})`);
    // Only the start of it: a long wrong answer would use up the limit a second time.
    messages.push({ role: "assistant", content: content.slice(0, 1000) },
      { role: "user", content: `That answer did not match the schema:\n${problem}\nAnswer again, correctly.` });
  }
  throw new Error(`The AI gave an unusable answer twice (${prompt.name})`);
}
