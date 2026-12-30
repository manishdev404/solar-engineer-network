import type { Env } from "../env/env";
import { requestLimit } from "../requestLimit/requestLimit";

/** "fast" reads lists and web pages. "smart" plans, and writes campaigns and emails. */
export type Tier = "fast" | "smart";
/**
 * Gemini's free limit is small, so a question must ask for it. "first": details of a company that are missing.
 * "backup": only when NVIDIA fails. Google may use what is sent on the free plan, so this is only for text that is
 * public anyway, and never for an email or a campaign.
 */
export type GeminiUse = "first" | "backup";

/** One provider with the model that it uses for one tier. */
export interface Provider {
  name: "Gemini" | "NVIDIA" | "Groq" | "xAI";
  url: string;
  key: string | undefined;
  model: string;
  /** US dollars per million tokens. */
  priceIn: number;
  priceOut: number;
  /** Waits until one more request is allowed. */
  turn: () => Promise<void>;
}

const FREE = { priceIn: 0, priceOut: 0 };
const noWait = async () => {};
// One counter for the whole service, because the limit is for the key.
let geminiTurn: (() => Promise<void>) | undefined;
let nvidiaTurn: (() => Promise<void>) | undefined;

/** The provider of LLM_PROVIDER. Only this one can search the web. */
export const mainProvider = (env: Env, tier: Tier): Provider => ({
  ...(env.LLM_PROVIDER === "xai"
    ? { name: "xAI", url: "https://api.x.ai/v1/chat/completions", key: env.XAI_API_KEY }
    : { name: "Groq", url: "https://api.groq.com/openai/v1/chat/completions", key: env.GROQ_API_KEY }),
  ...(tier === "fast"
    ? { model: env.MODEL_FAST, priceIn: env.PRICE_FAST_IN, priceOut: env.PRICE_FAST_OUT }
    : { model: env.MODEL_SMART, priceIn: env.PRICE_SMART_IN, priceOut: env.PRICE_SMART_OUT }),
  turn: noWait,
});

/** In the order they are asked. The free ones go first, because that saves the small limit of the main one for web searches. */
export function providers(env: Env, tier: Tier, geminiUse?: GeminiUse): Provider[] {
  const list: Provider[] = [];
  if (env.NVIDIA_AI_API_KEY) {
    nvidiaTurn ??= requestLimit(env.NVIDIA_REQUESTS_PER_MINUTE);
    list.push({
      name: "NVIDIA", url: "https://integrate.api.nvidia.com/v1/chat/completions", key: env.NVIDIA_AI_API_KEY,
      model: tier === "fast" ? env.NVIDIA_MODEL_FAST : env.NVIDIA_MODEL_SMART, ...FREE, turn: nvidiaTurn,
    });
  }
  if (env.GEMINI_API_KEY && geminiUse) {
    geminiTurn ??= requestLimit(env.GEMINI_REQUESTS_PER_MINUTE);
    const gemini: Provider = {
      // Google's search is never switched on here: its terms forbid saving what it finds.
      name: "Gemini", url: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions", key: env.GEMINI_API_KEY,
      model: env.GEMINI_MODEL, ...FREE, turn: geminiTurn,
    };
    if (geminiUse === "first") list.unshift(gemini);
    else list.push(gemini);
  }
  return [...list, mainProvider(env, tier)];
}
