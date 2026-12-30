import { type Dataset, type ExtractedBusiness, type SourceRecipe, sourceRecipeSchema, sourcesOf } from "@testabc/shared";
import { z } from "zod";
import { backend } from "../../core/backendClient/backendClient";
import { logger } from "../../core/log/log";
import { callStructured } from "../../core/model/model";
import { learnRecipePrompt } from "./learnRecipe.prompt";
import type { Fetcher } from "../../tools/safeFetch/safeFetch";
import { applyRecipe } from "../applyRecipe/applyRecipe";
import { planColumns } from "../planColumns/planColumns";
import { fileLinks } from "../fileLinks/fileLinks";
import { readSource, type SourcePage } from "../readSource/readSource";

const ENTRIES = 10;
const MAX_SAMPLE = 15_000;
const MAX_LINKED_FILES = 5;
/** A provider with strict schemas wants every field in the answer. */
const answerSchema = sourceRecipeSchema.extend({ files: z.array(z.string()) });

/** For HTML the model needs tags to choose selectors, but not the noise around them. */
function sampleOf(page: SourcePage, maxLength: number): string {
  if (page.kind === "csv") return page.rows.slice(0, ENTRIES + 1).map((row) => JSON.stringify(row)).join("\n").slice(0, maxLength);
  if (page.kind === "pdf") return page.text.slice(0, maxLength);
  const { $ } = page.html;
  const sizes = $("table").toArray().map((table) => $(table).find("tr").length);
  const biggest = sizes.indexOf(Math.max(...sizes, 0));
  const root = (sizes[biggest] ?? 0) >= 5 ? $("table").eq(biggest) : $("body");
  const copy = root.clone();
  copy.find("tr").slice(ENTRIES + 2).remove();
  copy.find("*").addBack().each((_, element) => {
    for (const name of Object.keys($(element).attr() ?? {})) {
      if (!["id", "class", "href", "rel", "colspan", "rowspan"].includes(name)) $(element).removeAttr(name);
    }
  });
  const html = ($.html(copy) ?? "").replace(/\s+/g, " ");
  // Links near the end of the page may lead to the next page of the list.
  const pager = $("a[rel=next], .pagination a, .pager a").toArray().slice(0, 8).map((a) => $.html(a)).join(" ");
  const files = fileLinks(page).map(({ url, label }) => `${label}: ${url}`).join("\n");
  return `${html.slice(0, maxLength)}\n${pager.slice(0, 2000)}${files && `\nFILES THIS PAGE LINKS TO\n${files.slice(0, 6000)}`}`;
}

/** The AI looks at the start of every source and plans how to read them. Sheets with clear headings need no AI. `pages` has a gap for a source that did not open. */
export async function planRecipe(source: Dataset, all: (SourcePage | undefined)[], runId: string | null): Promise<SourceRecipe> {
  const sheets = all.map((page) => (page ? planColumns(page, source.hint) : null));
  const [sheet] = sheets.filter((one) => one !== null);
  const pages = all.map((page, i) => (sheets[i] ? undefined : page));
  if (sheet && pages.every((page) => page === undefined)) {
    // Every sheet has its own columns, so with several of them each one is planned again when it is read.
    return all.length === 1 ? { ...sheet, kind: source.kind } : { ...sheet, kind: source.kind, mode: "ai", state: null, headerRows: 0 };
  }
  const maxLength = Math.floor(MAX_SAMPLE / Math.max(1, pages.filter(Boolean).length));
  const samples = pages.flatMap((page, i) =>
    (page ? [`${pages.length > 1 ? `SOURCE ${i + 1} (${page.kind})\n` : ""}${sampleOf(page, maxLength)}`] : [])).join("\n\n");
  const answer = await callStructured({
    tier: "smart", prompt: learnRecipePrompt(source, samples), schema: answerSchema, runId, node: "learn_recipe",
  });
  // Only addresses that really are on the page are opened, never one that the model made up.
  const linked = new Set(pages.flatMap((page) => (page ? fileLinks(page).map(({ url }) => url) : [])));
  const files = [...new Set(answer.files)].filter((url) => linked.has(url)).slice(0, MAX_LINKED_FILES);
  const mode = source.kind === "pdf" || pages.length > 1 || files.length > 0 ? "ai" : answer.mode;
  return {
    ...answer, kind: source.kind, mode, files,
    // The model may call a field "always present" that has no column of its own, such as a pincode in the address.
    requiredFields: answer.requiredFields.filter((field) => field === "name" || (mode === "table" && answer.columns[field] !== null)),
  };
}

/** Learns how to read a dataset and shows a few records, so a person can try a prompt. Saves no business. */
export async function learnRecipe(source: Dataset, fetcher: Fetcher, sampleSize: number): Promise<{ recipe: SourceRecipe; records: ExtractedBusiness[] }> {
  const pages: SourcePage[] = [];
  for (const one of sourcesOf(source)) {
    const read = await readSource(fetcher, one, one.url);
    if (!read.ok) throw new Error(`${one.url} could not be read: ${read.reason}`);
    pages.push(read.page);
  }
  const recipe = await planRecipe(source, pages, null);
  const result = await applyRecipe(source, recipe,
    { fetcher, runId: null, log: logger(null, "learn_recipe"), limit: sampleSize }, pages);
  if (result.status !== "ok") {
    throw new Error(result.status === "failed" ? result.reason
      : "The recipe did not find the businesses on this page. Describe the list in the prompt and test again.");
  }
  if (result.incomplete) throw new Error(`The test could not finish: ${result.incomplete}`);
  await backend.updateDataset(source.id, { recipe, status: "draft" });
  return { recipe, records: result.records };
}
