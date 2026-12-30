import { uploadedPath } from "@testabc/shared";
import { tidy } from "../../tools/readHtml/readHtml";
import type { SourcePage } from "../readSource/readSource";

const FILE_ADDRESS = /\.(pdf|docx|xlsx|csv)([?#]|$)/i;
const FILE_WORDS = /\b(pdf|excel|xlsx|word|docx|csv|download)\b/i;
const MAX_LINKS = 40;

/** Many offices publish a page that only links to its lists. These are the files that the page itself links to. */
export function fileLinks(page: SourcePage): { url: string; label: string }[] {
  // The links in an uploaded page lead nowhere.
  if (page.kind !== "html" || uploadedPath(page.url)) return [];
  const { $ } = page.html;
  const links = new Map<string, string>();
  for (const element of $("a[href]").toArray()) {
    const url = URL.parse($(element).attr("href") ?? "", page.url);
    if (!url || !/^https?:$/.test(url.protocol)) continue;
    url.hash = "";
    const own = tidy($(element).text());
    // "Download" says nothing, but the row around it names the list.
    const label = own.length > 15 ? own : tidy($(element).closest("tr, li, p").text()) || own;
    if (url.href !== page.url && !links.has(url.href) && (FILE_ADDRESS.test(url.href) || FILE_WORDS.test(own))) links.set(url.href, label.slice(0, 150));
  }
  return [...links].slice(0, MAX_LINKS).map(([url, label]) => ({ url, label }));
}
