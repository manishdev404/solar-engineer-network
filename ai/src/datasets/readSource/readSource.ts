import { type Dataset, uploadedPath } from "@testabc/shared";
import { backend } from "../../core/backendClient/backendClient";
import { messageOf } from "../../core/util/util";
import { decode } from "../../tools/decode/decode";
import { readCsv } from "../../tools/readCsv/readCsv";
import { isExcel, readExcel } from "../../tools/readExcel/readExcel";
import { type HtmlPage, readHtml } from "../../tools/readHtml/readHtml";
import { readPdf } from "../../tools/readPdf/readPdf";
import { readScan } from "../../tools/readScan/readScan";
import { isWord, readWord } from "../../tools/readWord/readWord";
import type { Fetcher, FetchResult } from "../../tools/safeFetch/safeFetch";

export type SourcePage =
  | { kind: "html"; url: string; text: string; html: HtmlPage }
  | { kind: "csv"; url: string; text: string; rows: string[][] }
  /** `scannedPages` were read from a picture, so a digit in them can be wrong. */
  | { kind: "pdf"; url: string; text: string; unreadablePages: number[]; scannedPages: number[];
    /** Scanned pages that were not read because of an error or a limit. An empty page is not one of them. */
    notRead?: number[] };
type ReadResult = { ok: true; page: SourcePage } | { ok: false; reason: string };

export const csvText = (rows: string[][]) => rows.map((row) => row.join(" ")).join("\n");

/** The private address check in the fetcher stays as it is: an uploaded file never goes through it. */
async function load(fetcher: Fetcher, url: string): Promise<FetchResult | { ok: false; reason: string }> {
  const path = uploadedPath(url);
  if (!path) return fetcher.fetchPage(url, { render: true });
  try {
    return { ok: true, url, body: await backend.datasetFile(path), contentType: "" };
  } catch (error) {
    return { ok: false, reason: messageOf(error) };
  }
}

async function readPdfSource(url: string, body: Buffer): Promise<ReadResult> {
  const pages = await readPdf(body);
  const scans = pages.filter((page) => page.unreadable).map((page) => page.page);
  let scanned = new Map<number, string>();
  let problem = "";
  if (scans.length > 0) {
    try {
      scanned = await readScan(body, scans);
    } catch (error) {
      problem = `it is a scan, and it could not be read: ${messageOf(error)}`;
    }
  }
  const withText = new Map([...scanned].filter(([, text]) => text.trim()));
  const readable = pages.flatMap((page) => (page.unreadable ? withText.get(page.page) ?? [] : page.text));
  if (readable.length === 0) return { ok: false, reason: problem || "it has no text" };
  return { ok: true, page: {
    kind: "pdf", url, text: readable.join("\n"), scannedPages: [...withText.keys()], unreadablePages: scans.filter((page) => !withText.has(page)),
    notRead: scans.filter((page) => !scanned.has(page)),
  } };
}

const isPdf = (body: Buffer) => body.subarray(0, 1024).includes("%PDF-");

/** The content decides what a file is. An address can open a PDF or an Excel file although it looks like a web page. */
export async function readSource(fetcher: Fetcher, source: Pick<Dataset, "kind">, url: string): Promise<ReadResult> {
  const result = await load(fetcher, url);
  if (!result.ok) return result;
  const { body } = result;
  let type = "PDF";
  try {
    if (isPdf(body)) return await readPdfSource(result.url, body);
    if (isWord(body)) {
      type = "Word file";
      const html = readHtml(await readWord(body));
      return { ok: true, page: { kind: "html", url: result.url, html, text: html.text } };
    }
    if (isExcel(body)) {
      type = "Excel file";
      const rows = await readExcel(body);
      return { ok: true, page: { kind: "csv", url: result.url, rows, text: csvText(rows) } };
    }
  } catch {
    return { ok: false, reason: `not a readable ${type}` };
  }
  if (source.kind === "pdf" && uploadedPath(url)) return { ok: false, reason: "not a readable PDF" };
  const text = decode(body, result.contentType);
  // A web address that was called a CSV or a PDF can still open a page.
  if (source.kind === "csv" && !/^\s*<(!doctype|html)/i.test(text)) {
    const rows = readCsv(text);
    return { ok: true, page: { kind: "csv", url: result.url, rows, text: csvText(rows) } };
  }
  const html = readHtml(text);
  return { ok: true, page: { kind: "html", url: result.url, html, text: html.text } };
}
