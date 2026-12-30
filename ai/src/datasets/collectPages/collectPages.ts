import { type Dataset, type SourceRecipe, uploadedPath } from "@testabc/shared";
import { keyOf } from "../../core/progress/progress";
import type { RecipeContext } from "../applyRecipe/applyRecipe";
import { fileLinks } from "../fileLinks/fileLinks";
import { readSource, type SourcePage } from "../readSource/readSource";

/** Also keeps the run's heartbeat alive on a long list. */
const LOG_EVERY_PAGES = 10;

/** The recipe has a selector that is not valid CSS. */
export class SelectorError extends Error {}

function nextPageUrl(page: SourcePage, recipe: SourceRecipe): string | null {
  // The links in an uploaded page lead nowhere: it is only one file.
  if (page.kind !== "html" || !recipe.pagination || uploadedPath(page.url)) return null;
  let href: string | undefined;
  try {
    href = page.html.$(recipe.pagination.nextSelector).first().attr("href");
  } catch {
    throw new SelectorError();
  }
  const next = href ? URL.parse(href, page.url) : null;
  return next && next.host === new URL(page.url).host ? next.href : null;
}

async function logScan(page: SourcePage, ctx: RecipeContext, name: string): Promise<void> {
  if (page.kind !== "pdf") return;
  if (page.unreadablePages.length > 0) {
    await ctx.log("skipped", `PDF pages without text in ${name}: ${page.unreadablePages.join(", ")}`, { tool: "readPdf" });
  }
  if (page.scannedPages.length > 0) {
    await ctx.log("ok", `Pages ${page.scannedPages.join(", ")} of ${name} are a scan. Their text was read from the picture, so compare these entries with the PDF`, { tool: "readScan" });
  }
}

/** What is kept of a page that was read. The page itself is too large, and is not needed any more. */
interface ReadPage<T> { item: T; next: string | null; files: string[] }
export interface Collected<T> {
  items: T[];
  /** The first page, when it was opened now and not before a stop. */
  first: SourcePage | undefined;
  /** Not even the first page opened. */
  problem: string | null;
  /** Later pages, linked files and scanned pages that could not be read. A retry reads only these. */
  unread: string[];
}

/** All pages of one source: a file, or a web list with its next pages and the files it links to. `take` says what is needed of a page. */
export async function collectPages<T>(
  source: { url: string; kind: Dataset["kind"] }, recipe: SourceRecipe, ctx: RecipeContext, name: string, take: (page: SourcePage) => T, given?: SourcePage,
): Promise<Collected<T>> {
  const items: T[] = [];
  const unread: string[] = [];
  const linked = new Set<string>();
  const visited = new Set<string>();
  let first = given;

  /** Returns the reason when the page does not open. */
  async function read(url: string): Promise<ReadPage<T> | string> {
    const key = `page:${keyOf(recipe, url)}`;
    const before = ctx.progress?.recall<ReadPage<T>>(key);
    if (before) return before;
    let page = url === source.url ? given : undefined;
    if (!page) {
      const opened = await readSource(ctx.fetcher, source, url);
      if (!opened.ok) return opened.reason;
      page = opened.page;
    }
    if (url === source.url) first = page;
    await logScan(page, ctx, name);
    const result = { item: take(page), next: nextPageUrl(page, recipe), files: fileLinks(page).map((link) => link.url) };
    const notRead = page.kind === "pdf" ? page.notRead ?? [] : [];
    if (notRead.length > 0 && !ctx.limit) unread.push(`the scanned pages ${notRead.join(", ")} of ${url}`);
    else await ctx.progress?.keep(key, result);
    return result;
  }

  let url: string | null = source.url;
  while (url && !visited.has(url)) {
    visited.add(url);
    if (visited.size % LOG_EVERY_PAGES === 0) await ctx.log("ok", `Reading page ${visited.size} of ${name}`);
    const page: ReadPage<T> | string = await read(url);
    if (typeof page === "string") {
      if (visited.size === 1) return { items, first, problem: page, unread: [] };
      await ctx.log("failed", `Stopped at page ${visited.size} of ${name}: ${page}`, { tool: "fetchPage", detail: { url } });
      unread.push(`page ${visited.size} and the pages after it, ${url} (${page})`);
      break;
    }
    items.push(page.item);
    for (const file of page.files) linked.add(file);
    url = ctx.limit ? null : page.next;
  }
  for (const file of recipe.files.filter((address) => linked.has(address) && !visited.has(address))) {
    const page = await read(file);
    const failed = typeof page === "string";
    await ctx.log(failed ? "failed" : "ok", failed ? `Could not open a file that ${name} links to: ${page}` : `Opened a file that ${name} links to`,
      { tool: "fetchPage", detail: { url: file } });
    if (failed) unread.push(`${file} (${page})`);
    else items.push(page.item);
  }
  return { items, first, problem: null, unread };
}
