import { z } from "zod";
import { loadEnv } from "../../core/env/env";
import { requestLimit } from "../../core/requestLimit/requestLimit";
import { messageOf, sleep } from "../../core/util/util";

/** Sarvam translates Indian languages. https://docs.sarvam.ai/api-reference/text/translate-text */
const ADDRESS = "https://api.sarvam.ai";
const ATTEMPTS = 3;
const TIMEOUT_MS = 30_000;
/** Its limit for a pay-as-you-go account is 60, for both kinds of questions together. */
const turn = requestLimit(50);

/** "formal" suits a business email. "chat" also understands casual words and mixed languages, as in a reply. */
const STYLES = {
  // Without a gender, Hindi speaks to every company in the feminine form. This one gives the usual polite form for a business.
  formal: { max: 1900, options: { model: "sarvam-translate:v1", mode: "formal", speaker_gender: "Male" } },
  chat: { max: 950, options: { model: "mayura:v1", mode: "modern-colloquial" } },
} as const;

export const sarvamReady = () => Boolean(loadEnv().SARWAM_AI_API_KEY);

async function post<T>(path: string, body: unknown, schema: z.ZodType<T>): Promise<T> {
  let problem = "";
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    await turn();
    try {
      const response = await fetch(`${ADDRESS}${path}`, {
        method: "POST", headers: { "content-type": "application/json", "api-subscription-key": loadEnv().SARWAM_AI_API_KEY ?? "" },
        body: JSON.stringify(body), signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (response.ok) return schema.parse(await response.json());
      problem = `Sarvam replied ${response.status}: ${(await response.text()).slice(0, 300)}`;
      // A wrong key, an empty account or a bad question stays wrong.
      if (response.status !== 429 && response.status < 500) break;
    } catch (error) {
      problem = `Sarvam could not be used: ${messageOf(error)}`;
    }
    if (attempt < ATTEMPTS) await sleep(1000 * 2 ** attempt);
  }
  throw new Error(problem);
}

/** Such as "te-IN", also when Telugu is written in English letters. Null when Sarvam does not know it. */
export async function detectLanguage(text: string): Promise<string | null> {
  const answer = await post("/text-lid", { input: text.slice(0, 950) }, z.object({ language_code: z.string().nullish() }));
  return answer.language_code ?? null;
}

/** Cuts a long line after a sentence or a word. */
export function cut(line: string, max: number): string[] {
  const parts: string[] = [];
  let rest = line;
  while (rest.length > max) {
    const start = rest.slice(0, max);
    const end = Math.max(...[". ", "? ", "! ", "। "].map((mark) => start.lastIndexOf(mark) + 1));
    const at = end > 0 ? end : start.lastIndexOf(" ") > 0 ? start.lastIndexOf(" ") : max;
    parts.push(rest.slice(0, at).trim());
    rest = rest.slice(at).trim();
  }
  return [...parts, rest];
}

/** Every line on its own, because Sarvam does not promise to keep the paragraphs. */
export async function translate(text: string, { from, to, style }: { from: string; to: string; style: keyof typeof STYLES }): Promise<string> {
  const { max, options } = STYLES[style];
  const one = async (input: string) => (await post("/translate",
    { input, source_language_code: from, target_language_code: to, ...options }, z.object({ translated_text: z.string().min(1) }))).translated_text;
  const lines = await Promise.all(text.split("\n").map(async (line) =>
    // A line without letters, such as an empty one, has nothing to translate.
    (/\p{L}/u.test(line) ? (await Promise.all(cut(line.trim(), max).map(one))).join(" ") : line)));
  return lines.join("\n");
}
