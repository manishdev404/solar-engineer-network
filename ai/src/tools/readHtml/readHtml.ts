import * as cheerio from "cheerio";

export interface HtmlPage {
  $: cheerio.CheerioAPI;
  tables: string[][][];
  text: string;
}

export const tidy = (text: string) => text.replace(/\s+/g, " ").trim();

const MAX_DEPTH = 1000;

/**
 * Parsing time grows with the square of the nesting depth, so a hostile page could freeze
 * the service. Tags that are often left open, such as li and td, are not counted.
 */
function checkDepth(html: string): void {
  let depth = 0;
  for (const [, close] of html.matchAll(/<(\/?)(?:div|span|section|article|table|ul|ol|a|b|i|u|em|strong|font|center|form|blockquote|svg|g)\b/gi)) {
    depth = close ? Math.max(0, depth - 1) : depth + 1;
    if (depth > MAX_DEPTH) throw new Error("The page is nested too deeply to read");
  }
}

export function readHtml(html: string): HtmlPage {
  checkDepth(html);
  const $ = cheerio.load(html);
  // Hidden text is a common place for instructions aimed at AI readers.
  $("script, style, noscript, template, iframe, svg, nav, [hidden], [aria-hidden='true']").remove();
  $("[style]").filter((_, el) => /display\s*:\s*none|visibility\s*:\s*hidden|font-size\s*:\s*0(?![.\d])/i.test($(el).attr("style") ?? "")).remove();
  $("br").replaceWith("\n");
  // Without this, text in neighbouring cells and blocks would run together.
  $("p, div, li, tr, td, th, h1, h2, h3, h4, h5, h6, section, article, address, dd, dt").append("\n");

  const tables = $("table").toArray().map((table) =>
    $(table).find("tr").toArray().map((row) =>
      $(row).children("td, th").toArray().map((cell) => tidy($(cell).text()))));
  const text = $("body").text().split("\n").map(tidy).filter(Boolean).join("\n");
  return { $, tables, text };
}
