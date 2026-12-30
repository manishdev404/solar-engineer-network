import type { LearningInput } from "@testabc/shared";

export interface FailedStep { node: string; status: string; summary: string; detail: Record<string, unknown> | null }

const MAX_GROUPS = 12;
const MAX_LENGTH = 300;
/** Sites, limits and servers that are down. Trying again and the backups heal those. No words in a prompt can. */
const NOT_ABOUT_WORDS = /provider|limit|not reachable|could not be (reached|used|opened)|backend|service stopped|server stopped|timed? ?out|https?[_ ]\d|robots|blocked|captcha|network|database|places search|on the map/i;
/** Only this kind of skipped step is a mistake of the AI: it wrote a text that is not on the page. */
const INVENTED = /^Dropped \d+ records/;

const textOf = (value: unknown): string => (Array.isArray(value) ? value.map(textOf).join("; ") : typeof value === "string" ? value : "");

/** The same problem with another company, number or quote is still the same problem. */
function plain(text: string): string {
  return text
    .replace(/^(Dropped) \d+ (records because their text is not on the page).*/s, "$1 $2")
    .replace(/^(Could not (?:check everything about|check|look up)) .*/s, "$1 a company")
    .replace(/["“][^"”]*["”]/g, "…").replace(/\d+/g, "#").replace(/\s+/g, " ").trim();
}

/** Counts the failures that better words in a prompt could prevent, the most common first. */
export function groupFailures(steps: FailedStep[]): LearningInput["failures"] {
  const groups = new Map<string, LearningInput["failures"][number]>();
  for (const { node, status, summary, detail } of steps) {
    if (status !== "failed" && !INVENTED.test(summary)) continue;
    const why = [detail?.problems, detail?.problem, detail?.error].map(textOf).filter(Boolean).join("; ");
    if (NOT_ABOUT_WORDS.test(`${summary} ${why}`)) continue;
    const problem = [plain(summary), plain(why)].filter(Boolean).join(": ").slice(0, MAX_LENGTH);
    const group = groups.get(`${node} ${problem}`) ?? { step: node, problem, count: 0 };
    group.count++;
    groups.set(`${node} ${problem}`, group);
  }
  return [...groups.values()].sort((a, b) => b.count - a.count).slice(0, MAX_GROUPS);
}
