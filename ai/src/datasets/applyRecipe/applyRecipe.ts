import {
  type Dataset, type ExtractedBusiness, extractedBusinessSchema, joinMetadata, pinIsElsewhere, provenPlace, realState, RECIPE_FIELDS, type SourceRecipe,
  sourcesOf,
} from "@testabc/shared";
import type { Log } from "../../core/log/log";
import type { Progress } from "../../core/progress/progress";
import { tidy } from "../../tools/readHtml/readHtml";
import type { Fetcher } from "../../tools/safeFetch/safeFetch";
import { collectPages, SelectorError } from "../collectPages/collectPages";
import { contractFromLines } from "../contractFields/contractFields";
import { extraFromRow, isBlank } from "../extraDetails/extraDetails";
import { extractAll, type TextPart, textOf } from "../extractLoop/extractLoop";
import { isNumbering, planColumns } from "../planColumns/planColumns";
import { isHeadingRow } from "../headingRow/headingRow";
import type { SourcePage } from "../readSource/readSource";

const MAX_MISSING = 0.4;
const MAX_TITLE_ROWS = 5;
const SCAN_NOTE = "Read from a scan: compare the numbers with the PDF";

export interface RecipeContext {
  fetcher: Fetcher;
  runId: string | null;
  log: Log;
  /** Used when learning, to read only the first entries. */
  limit?: number;
  /** What was read before the run stopped or failed. */
  progress?: Progress;
}
export type RecipeResult =
  /** `incomplete` says why some of the text was not read. The records found so far are still good. */
  | { status: "ok"; records: ExtractedBusiness[]; incomplete: string | null }
  | { status: "layout_changed" }
  | { status: "failed"; reason: string };

type RawRow = { cells: string[]; evidence: string; select: (selector: string) => string };

/** The texts of a row that is not a table row, such as a card. */
const textsOf = (text: string) => text.split("\n").map(tidy).filter(Boolean);

type Values = Record<(typeof RECIPE_FIELDS)[number], string | null>;

function valuesOf(row: RawRow, recipe: SourceRecipe): Values {
  return Object.fromEntries(RECIPE_FIELDS.map((field) => {
    const column = recipe.columns[field];
    const value = column === null ? "" : typeof column === "number" ? row.cells[column] ?? "" : row.select(column);
    return [field, isBlank(value) ? null : value];
  })) as Values;
}

/** The headings above the data. Some recipes match only the data rows, so then we look in the table itself. */
function headingsOf(page: SourcePage, recipe: SourceRecipe, rows: RawRow[]): string[] {
  if (recipe.headerRows > 0) return rows[recipe.headerRows - 1]?.cells ?? [];
  // The AI sometimes says that a file has no headings when it has them.
  const missed = rows.slice(0, MAX_TITLE_ROWS).find((row) => isHeadingRow(valuesOf(row, recipe)));
  if (missed) return missed.cells;
  if (page.kind !== "html" || !recipe.rowSelector) return [];
  const { $ } = page.html;
  return $(recipe.rowSelector).first().closest("table").find("tr").toArray()
    .map((row) => $(row).children("td, th").toArray())
    .find((cells) => cells.length > 1 && cells.every((cell) => $(cell).is("th")))
    ?.map((cell) => tidy($(cell).text())) ?? [];
}

function rowsOf(page: SourcePage, recipe: SourceRecipe): RawRow[] {
  if (page.kind === "csv") {
    return page.rows.map((cells) => ({ cells, evidence: cells.join(" "), select: () => "" }));
  }
  if (page.kind !== "html" || !recipe.rowSelector) return [];
  const { $ } = page.html;
  return $(recipe.rowSelector).toArray().map((element) => {
    const row = $(element);
    const cells = row.children("td, th").toArray().map((cell) => tidy($(cell).text()));
    return {
      cells: cells.length > 0 ? cells : textsOf(row.text()),
      evidence: tidy(row.text()),
      select: (selector) => tidy(row.find(selector).first().text()),
    };
  });
}

function applyTable(page: SourcePage, recipe: SourceRecipe, limit = Infinity): { rows: number; records: ExtractedBusiness[]; missing: number } {
  let all: RawRow[];
  let headings: string[];
  try {
    all = rowsOf(page, recipe);
    headings = headingsOf(page, recipe, all);
  } catch {
    throw new SelectorError(); // these only look up selectors
  }
  const usedColumns = new Set(Object.values(recipe.columns).filter((column) => typeof column === "number"));
  const rows = all.slice(recipe.headerRows).filter((row) => row.evidence && !isNumbering(row.cells) && !isHeadingRow(valuesOf(row, recipe))).slice(0, limit);
  const records: ExtractedBusiness[] = [];
  let missing = 0;
  for (const row of rows) {
    const values = valuesOf(row, recipe);
    if (!values.name || recipe.requiredFields.some((field) => !values[field])) missing++;
    const metadata = extraFromRow(row.cells, headings, usedColumns, Object.values(values));
    const parsed = extractedBusinessSchema.safeParse({
      ...values, kind: null, services: null, evidenceText: row.evidence, metadata, contract: contractFromLines(metadata), sourceUrl: page.url,
    });
    if (parsed.success) records.push(parsed.data);
  }
  return { rows: rows.length, records, missing };
}

const notComplete = (unread: string[]) => unread.length > 0 && `these could not be read: ${unread.join("; ")}`;

/** One code-only pass over a clean table, page by page. No AI is used. */
async function readTable(source: Dataset, recipe: SourceRecipe, ctx: RecipeContext, given?: SourcePage): Promise<RecipeResult> {
  const { items, first, problem, unread } = await collectPages({ url: source.url, kind: source.kind }, recipe, ctx, source.name,
    (page) => (page.kind === "pdf" ? null : applyTable(page, recipe, ctx.limit)), given);
  if (problem) return { status: "failed", reason: problem };
  // The address opens a PDF now, although the plan was made for a table.
  if (items.includes(null)) return readMerged(source, recipe, ctx, [first]);
  const tables = items.flatMap((item) => item ?? []);
  const rows = tables.reduce((sum, table) => sum + table.rows, 0);
  const missing = tables.reduce((sum, table) => sum + table.missing, 0);
  if (rows === 0 || missing / rows > MAX_MISSING) return { status: "layout_changed" };
  return { status: "ok", records: tables.flatMap((table) => table.records), incomplete: notComplete(unread) || null };
}

/** Null when the page is not a sheet with clear headings. */
function readSheet(page: SourcePage, wish: string | null, limit?: number): ExtractedBusiness[] | null {
  const plan = planColumns(page, wish);
  if (!plan) return null;
  const { rows, records, missing } = applyTable(page, plan, limit);
  return rows === 0 || missing / rows > MAX_MISSING ? null : records;
}

/** What is needed of a page: the records that code reads from a clear sheet, or else the text that the AI must read. */
type PageContent = { url: string; records: ExtractedBusiness[] } | (TextPart & { isScan: boolean });

/** Code reads the sheets with clear headings. The text of all other sources is put together, and the loop reads all of it. */
async function readMerged(source: Dataset, recipe: SourceRecipe, ctx: RecipeContext, given: (SourcePage | undefined)[]): Promise<RecipeResult> {
  const sources = sourcesOf(source);
  const perSource = ctx.limit && Math.ceil(ctx.limit / sources.length);
  const contentOf = (page: SourcePage): PageContent => {
    const records = readSheet(page, source.hint, perSource);
    return records ? { url: page.url, records } : { url: page.url, ...textOf(page), isScan: page.kind === "pdf" && page.scannedPages.length > 0 };
  };
  const pages: PageContent[] = [];
  const unread: string[] = [];
  for (const [index, one] of sources.entries()) {
    const found = await collectPages(one, recipe, ctx, source.name, contentOf, given[index]);
    if (found.problem) {
      unread.push(`${one.url} (${found.problem})`);
      await ctx.log("failed", `Could not read one source of ${source.name}: ${found.problem}`, { tool: "fetchPage", detail: { url: one.url } });
    }
    unread.push(...found.unread);
    pages.push(...found.items);
  }
  const fromSheets: ExtractedBusiness[] = [];
  const parts: TextPart[] = [];
  const scans = new Set<string>();
  for (const page of pages) {
    if ("records" in page) {
      fromSheets.push(...page.records);
      await ctx.log("ok", `Read ${page.records.length} entries of a sheet by its headings, without AI`, { detail: { url: page.url } });
      continue;
    }
    parts.push({ url: page.url, text: page.text, heading: page.heading });
    if (page.isScan) scans.add(page.url);
  }
  if (sources.length > 1 && parts.length > 0) await ctx.log("ok", `Merged the text of ${new Set(parts.map((part) => part.url)).size} pages and files`);
  if (pages.length === 0) return { status: "failed", reason: unread.join("; ") };

  const { records: fromText, stopped } = await extractAll(parts, { notes: recipe.notes, wish: source.hint },
    { ...ctx, limit: ctx.limit && Math.max(1, ctx.limit - fromSheets.length) });
  const records = [...fromSheets, ...fromText];
  const incomplete = [stopped, notComplete(unread)].filter(Boolean).join("; ") || null;
  if (records.length === 0) return incomplete ? { status: "failed", reason: incomplete } : { status: "layout_changed" };
  return { status: "ok", incomplete, records: records.map((record) => (scans.has(record.sourceUrl)
    ? { ...record, metadata: joinMetadata(record.metadata, SCAN_NOTE) } : record)) };
}

/** `first` holds the first page of each source when the caller has read them already. */
export async function applyRecipe(
  source: Dataset, recipe: SourceRecipe, ctx: RecipeContext, first: (SourcePage | undefined)[] = [],
): Promise<RecipeResult> {
  // PDF text has no reliable columns, and several sources never share one layout, so one plan for all columns cannot read those.
  const isTable = recipe.mode === "table" && source.kind !== "pdf" && sourcesOf(source).length === 1;
  let result: RecipeResult;
  try {
    result = isTable ? await readTable(source, recipe, ctx, first[0]) : await readMerged(source, recipe, ctx, first);
  } catch (error) {
    if (error instanceof SelectorError) return { status: "failed", reason: "the recipe has an invalid selector" };
    throw error;
  }
  if (result.status !== "ok") return result;
  const listState = realState(recipe.state) ?? source.state;
  return { ...result, records: result.records.filter((record) => !isHeadingRow(record)).map((record) => {
    // The list may be about one state, or about all India. What the entry itself proves comes first.
    const place = provenPlace(record);
    return { ...place, state: place.state ?? (pinIsElsewhere(place.pincode, listState) ? null : listState) };
  }) };
}
