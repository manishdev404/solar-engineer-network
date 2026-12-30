import { extractTextItems } from "unpdf";

const MIN_CHARACTERS = 20;

export type PdfPage = { page: number; text: string; unreadable: boolean };

/** A scanned page has almost no text. We report it instead of guessing what it says. */
export async function readPdf(body: Buffer): Promise<PdfPage[]> {
  const { items } = await extractTextItems(new Uint8Array(body));
  return items.map((pageItems, index) => {
    const text = pageItems.map((item) => item.str + (item.hasEOL ? "\n" : " ")).join("")
      .split("\n").map((line) => line.replace(/\s+/g, " ").trim()).filter(Boolean).join("\n");
    return { page: index + 1, text, unreadable: text.replace(/\s/g, "").length < MIN_CHARACTERS };
  });
}
