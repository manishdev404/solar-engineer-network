import { z } from "zod";
import { mapMemoryShape } from "../../tools/overture/mapMemory/mapMemory";
import { atOnceShape } from "../atOnce/atOnce";

const price = z.coerce.number().min(0);

const envSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535),
  BACKEND_URL: z.url(),
  INTERNAL_API_KEY: z.string().min(32, "must be at least 32 characters"),
  /** Used only for LangGraph checkpoints, in the schema "langgraph". */
  DATABASE_URL: z.string(),
  LLM_PROVIDER: z.enum(["xai", "groq"]),
  XAI_API_KEY: z.string().optional(),
  GROQ_API_KEY: z.string().optional(),
  /** Optional. With it, Gemini looks for missing details of companies, and is the backup for reading lists. */
  GEMINI_API_KEY: z.string().optional(),
  GEMINI_MODEL: z.string().default("gemini-3.5-flash-lite"),
  GEMINI_REQUESTS_PER_MINUTE: z.coerce.number().int().positive().default(10),
  /** Optional. With it, NVIDIA answers before LLM_PROVIDER, which is then the backup. */
  NVIDIA_AI_API_KEY: z.string().optional(),
  NVIDIA_MODEL_FAST: z.string().default("nvidia/nemotron-3.5-lightning-30b-a3b"),
  NVIDIA_MODEL_SMART: z.string().default("nvidia/nemotron-3.5-super-vl-120b-a12b"),
  NVIDIA_REQUESTS_PER_MINUTE: z.coerce.number().int().positive().default(40),
  /** Optional. With it, Sarvam translates emails and replies in Indian languages. Without it, the other AI does. */
  SARWAM_AI_API_KEY: z.string().optional(),
  MODEL_FAST: z.string(),
  MODEL_SMART: z.string(),
  // US dollars per million tokens, from the provider's pricing page.
  PRICE_FAST_IN: price,
  PRICE_FAST_OUT: price,
  PRICE_SMART_IN: price,
  PRICE_SMART_OUT: price,
  /** US dollars per web search, on top of its tokens. Counted in the cost limit. */
  PRICE_WEB_SEARCH: price.default(0),
  MAX_COST_PER_RUN_USD: z.coerce.number().positive().default(1),
  MAX_PAGES_PER_RUN: z.coerce.number().int().positive().default(150),
  ...atOnceShape,
  ...mapMemoryShape,
  /** Without it, the Places fallback is skipped and the log says so. */
  GOOGLE_PLACES_API_KEY: z.string().optional(),
}).superRefine((env, ctx) => {
  const name = env.LLM_PROVIDER === "xai" ? "XAI_API_KEY" : "GROQ_API_KEY";
  if (!env[name]) ctx.addIssue({ code: "custom", path: [name], message: "missing" });
});

export type Env = z.infer<typeof envSchema>;

export function parseEnv(source: NodeJS.ProcessEnv): Env {
  // A line like "PORT=" in .env gives an empty string, which should count as missing.
  const filled = Object.fromEntries(
    Object.entries(source).filter(([, value]) => value?.trim()),
  );
  const result = envSchema.safeParse(filled);
  if (result.success) return result.data;

  const problems = result.error.issues.map((issue) => {
    const name = issue.path.join(".");
    return name in filled ? `  ${name}: ${issue.message}` : `  ${name}: missing`;
  });
  throw new Error(
    `ai cannot start. Fix these in ai/.env (see .env.example):\n${problems.join("\n")}`,
  );
}

let cached: Env | undefined;

export function loadEnv(): Env {
  try {
    return (cached ??= parseEnv(process.env));
  } catch (error) {
    // Only the message: a stack trace would hide which variable is wrong.
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
}
