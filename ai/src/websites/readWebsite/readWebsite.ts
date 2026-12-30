import { type ExtractedBusiness, joinMetadata } from "@testabc/shared";
import type { Lead } from "../../core/lead/lead";
import { callStructured } from "../../core/model/model";
import type { GeminiUse } from "../../core/providers/providers";
import { sameName } from "../../core/sameName/sameName";
import { squash } from "../../core/util/util";
import { modelAnswerSchema } from "../../datasets/extractLoop/extractLoop";
import { extractPrompt } from "../../datasets/applyRecipe/extract.prompt";
import { verifyRecord } from "../../datasets/verify/verify";
import { decode } from "../../tools/decode/decode";
import { readHtml } from "../../tools/readHtml/readHtml";
import type { Fetcher } from "../../tools/safeFetch/safeFetch";

const TEXT_PER_PAGE = 6000;
const MORE_PAGES = 2;

/** The contact and about pages have the phone, address and history that a home page often leaves out. */
export function usefulLinks(html: string, base: string): string[] {
  const home = new URL(base);
  const links = new Map<string, string>();
  for (const [, href = ""] of html.matchAll(/<a\s[^>]{0,500}?href\s*=\s*["']([^"'#]{1,500})/gi)) {
    const url = URL.parse(href, base);
    const kind = url && /contact|about/i.exec(url.pathname)?.[0].toLowerCase();
    if (!url || !kind || url.host !== home.host || url.pathname === home.pathname || /\.(pdf|jpe?g|png|docx?)$/i.test(url.pathname)) continue;
    if (!links.has(kind)) links.set(kind, url.href);
  }
  return [...links].sort(([a], [b]) => b.localeCompare(a)).map(([, url]) => url).slice(0, MORE_PAGES);
}

/**
 * Reads what a business says about itself on its own website. Returns the reason if that is not possible.
 * With `expectedName`, a site that does not carry that name is refused before any AI is paid for.
 */
export async function readWebsite(options: {
  url: string; runId: string; node: string; fetcher: Fetcher; expectedName?: string;
  /** For a site that a search suggested: one of these must be on it, because the name alone can be another firm. */
  facts?: string[];
  gemini?: GeminiUse;
}): Promise<ExtractedBusiness | string> {
  const { url, runId, node, fetcher, expectedName, facts, gemini = "backup" } = options;
  const home = await fetcher.fetchPage(url, { render: true });
  if (!home.ok) return home.reason;
  const html = decode(home.body, home.contentType);
  const pages = [{ url: home.url, text: readHtml(html).text.slice(0, TEXT_PER_PAGE) }];
  for (const link of usefulLinks(html, home.url)) {
    const page = await fetcher.fetchPage(link, { render: true });
    // The home page alone is still useful, so a missing contact page is not a problem.
    if (page.ok) pages.push({ url: page.url, text: readHtml(decode(page.body, page.contentType)).text.slice(0, TEXT_PER_PAGE) });
  }
  const text = pages.map((page) => page.text).join("\n");
  if (text.length < 100) return "almost no text";
  if (expectedName && !sameName(expectedName, text)) return "the website is for another business";

  if (facts && !mentionsFact(text, facts)) return "the website is for another business";

  const answer = await callStructured({
    tier: "fast", prompt: extractPrompt({ text, notes: null, wish: null, ownWebsite: true }), schema: modelAnswerSchema, runId, node, area: "extract", gemini,
  });
  const first = answer.businesses[0];
  const record = first && verifyRecord({ ...first, website: null, sourceUrl: home.url }, text, { ownWebsite: true });
  if (!record) return "no business found in its text";
  if (expectedName && !sameName(expectedName, record.name) && !sameName(record.name, expectedName)) return "the website is for another business";
  return {
    ...record,
    // The link must open the page that shows the evidence.
    sourceUrl: pages.find((page) => squash(page.text).includes(squash(record.evidenceText)))?.url ?? home.url,
    // We opened this address ourselves, so it is a fact and not something the model wrote.
    website: new URL(home.url).origin,
    metadata: joinMetadata(record.metadata, `Website pages read: ${pages.map((page) => page.url).join(" , ")}`),
  };
}

/** What only this business has. Two firms can share a name, but not these. */
export const factsOf = (lead: Pick<Lead, "phone" | "email" | "gstin" | "pincode">): string[] =>
  [lead.phone?.replace(/\D/g, "").slice(-10), lead.email, lead.gstin, lead.pincode].flatMap((fact) => (fact ? [squash(fact)] : []));

/** Phones and PIN codes are printed with spaces and dashes, so those are ignored. */
export const mentionsFact = (text: string, facts: string[]) => {
  const plain = text.toLowerCase().replace(/[\s-]/g, "");
  return facts.some((fact) => plain.includes(fact.replace(/-/g, "")));
};

/**
 * Reads what another site, such as a directory, says about a business. Such a page also lists others,
 * so its entry must have the same name and a fact that we already know.
 */
export async function readMention(options: {
  url: string; runId: string; node: string; fetcher: Fetcher; expectedName: string; facts: string[];
}): Promise<ExtractedBusiness | string> {
  const { url, runId, node, fetcher, expectedName, facts } = options;
  const page = await fetcher.fetchPage(url, { render: true });
  if (!page.ok) return page.reason;
  if (!/html/i.test(page.contentType)) return "not a web page";
  const text = readHtml(decode(page.body, page.contentType)).text.slice(0, TEXT_PER_PAGE);
  if (!sameName(expectedName, text) || !mentionsFact(text, facts)) return "the page is not about this business";
  const answer = await callStructured({
    tier: "fast", prompt: extractPrompt({ text, notes: null, wish: `only the business "${expectedName}"` }), schema: modelAnswerSchema, runId, node, area: "extract",
    // Another site is only read for a company that still misses something.
    gemini: "first",
  });
  for (const found of answer.businesses) {
    const record = verifyRecord({ ...found, sourceUrl: page.url }, text);
    if (record && sameName(expectedName, record.name) && mentionsFact(Object.values(record).join(" "), facts)) return record;
  }
  return "the page is not about this business";
}
