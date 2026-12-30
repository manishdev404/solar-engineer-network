import type { Language } from "../../common/common";
import type { Reward, Template } from "../campaign";

const MAX_SUBJECT = 100;
/** A translation is often longer. */
const MAX_REGIONAL_SUBJECT = 150;
const MAX_WORDS = 170;
export const MAX_BODY = 2700;

/** Telugu and Devanagari digits as the ones we can count with. */
const plainDigits = (text: string) => text.replace(/[\u0966-\u096F\u0C66-\u0C6F]/g, (digit) => String((digit.charCodeAt(0) & 0xf) - 6));
const AMOUNT = "(\\d[\\d,]*)";
const MONEY = [
  new RegExp(`(?:₹|\\brs\\.?|\\binr|\\brupees?)\\s*${AMOUNT}`, "gi"),
  new RegExp(`${AMOUNT}\\s*(?:/-|rs\\b|rupees?\\b|रुपये|रुपए|रु\\.?|రూపాయలు|రూ\\.?)`, "gi"),
  new RegExp(`(?:రూ\\.?|रु\\.?|रुपये|रुपए)\\s*${AMOUNT}`, "g"),
];
export const moneyIn = (text: string): number[] =>
  [...new Set(MONEY.flatMap((pattern) => [...plainDigits(text).matchAll(pattern)].map((match) => Number((match[1] ?? "").replaceAll(",", "")))))];

/** The amounts a text may name. The price of the kit is ours to know, and never written. */
export const amountsToName = (rewards: Reward[]): number[] =>
  rewards.filter(({ kind, amount }) => kind !== "joining_kit" && amount > 0).map(({ amount }) => amount);

const CLAIMS: [RegExp, string][] = [
  [/https?:|www\./i, "it must not have a link, because the program adds it"],
  [/\{\{|\}\}|\[[^\]]*\]/, "it must not have a gap to fill in, such as [name]"],
  [/\btrust score\b|\bverdict\b/i, "it must not mention our score"],
  [/\bguarantee(d|s)?\b|\bassured (work|income|jobs?|payment)\b|\bearn (up to|more|extra|at least)\b|\b(steady|regular|more|extra) (income|earnings)\b/i, "it must not promise work or income"],
  [/\b(hurry|act now|last chance|today only|limited (time|seats|spots|places)|only \d+ (seats|spots|places))\b/i, "it must not create fake urgency"],
  [/\b(we are|our (network|company) is|test abc is|on behalf of|in partnership with|appointed by)\b[^.\n]{0,80}\b(government|govt|ministry|mnre|discom|tsredco|tgredco|msedcl|state)\b/i, "it must not claim a tie with the government"],
];

/** What is wrong with a text, in words. The same check is used for the AI and for a person. */
export function wordProblems(text: string, allowed: number[]): string[] {
  const problems = CLAIMS.filter(([pattern]) => pattern.test(text)).map(([, problem]) => problem);
  const wrong = moneyIn(text).filter((amount) => !allowed.includes(amount));
  if (wrong.length > 0) problems.push(`it names Rs ${wrong.join(", Rs ")}, which is not a paid part of this offer`);
  return problems;
}

/** Checks one base email. The AI is asked for a little less than these limits. */
export function versionProblems({ subject, body }: { subject: string; body: string }, allowed: number[]): string[] {
  const problems = wordProblems(`${subject}\n${body}`, allowed);
  if (subject.includes("\n") || subject.length > MAX_SUBJECT) problems.push(`the subject must be one line under ${MAX_SUBJECT} characters`);
  if (body.split(/\s+/).length > MAX_WORDS) problems.push(`the text must be under ${MAX_WORDS - 30} words`);
  if (body.length > MAX_BODY) problems.push("the text is too long");
  return problems;
}

/** Checks the whole set of a campaign: the first message in both languages. */
export function templateProblems(templates: Template[], languages: Language[], allowed: number[]): string[] {
  const problems: string[] = [];
  for (const language of languages) {
    const found = templates.filter((one) => one.language === language).length;
    if (found !== 1) problems.push(`needs exactly one first message in ${language}, found ${found}`);
  }
  for (const { language, subject, body } of templates) {
    const name = `First message (${language})`;
    if (!languages.includes(language)) problems.push(`${name}: this language is not wanted`);
    if (!subject || !body) problems.push(`${name}: a text is empty`);
    if (subject.includes("\n") || subject.length > MAX_REGIONAL_SUBJECT) problems.push(`${name}: the subject must be one line under ${MAX_REGIONAL_SUBJECT} characters`);
    if (body.length > MAX_BODY) problems.push(`${name}: the email must be under ${MAX_BODY} characters`);
    problems.push(...wordProblems(`${subject}\n${body}`, allowed).map((problem) => `${name}: ${problem}`));
  }
  return problems;
}

const GREETING = /^\s*(hello|hi|dear|greetings|good (morning|afternoon|evening)|namaste|namaskar(am)?)(?=[\s,!])[^\n.?]{0,80}\n+/i;
/** "Hello again! Joining is free" on the same line. */
const SHORT_GREETING = /^\s*(hello|hi|greetings|namaste)( again| there)?\s*[,!.]\s+/i;
const SIGN_OFF = /\n+\s*(best|kind|warm)?\s*(regards|wishes|sincerely|thanks|thank you|cheers)\s*[,.!]?\s*(\n[^\n]{0,80}){0,4}\s*$/i;
/** For a text that keeps its greeting, but gets its sign-off from code. */
export const withoutSignOff = (body: string): string => body.replace(/\r/g, "").replace(SIGN_OFF, "").trim();
/** Models like to greet and to sign. Code adds both, so they are taken out here. */
export const withoutFrame = (body: string): string => body.replace(/\r/g, "").replace(GREETING, "").replace(SHORT_GREETING, "").replace(SIGN_OFF, "").trim();
