import { availableParallelism } from "node:os";
import { forEachLimited, messageOf } from "../../core/util/util";
import type { OpenScan } from "./scanReader/scanReader";
import { scanThread } from "./scanThread/scanThread";

/** A page takes about 2 seconds, and a run without a sign of life for 10 minutes counts as dead. */
const MAX_PAGES = 100;
/** What one reader needs, with some room for the rest of the service. */
const READER_BYTES = 800 * 1024 * 1024;
/** A reader computes with two cores. */
const READER_CORES = 2;
const MAX_READERS = 8;

/** As many readers as this computer has cores and free memory for, and never more than there are pages. At least one. */
export const readersFor = (pages: number, cores = availableParallelism(), freeBytes = process.availableMemory()) =>
  Math.max(1, Math.min(MAX_READERS, pages, Math.floor(cores / READER_CORES), Math.floor(freeBytes / READER_BYTES)));

async function readPages(body: Buffer, pages: number[], open: OpenScan, readers: number): Promise<Map<number, string>> {
  const texts = new Map<number, string>();
  let problem: unknown;
  const queue = pages.slice(0, MAX_PAGES);
  // Every reader takes the next page as soon as it is ready.
  await forEachLimited(Array.from({ length: readers }), readers, async () => {
    const scan = await open(body).catch((error: unknown) => { problem = error; });
    if (!scan) return; // The other readers do its pages.
    try {
      for (let page = queue.shift(); page !== undefined; page = queue.shift()) {
        try {
          texts.set(page, await scan.read(page));
        } catch (error) {
          problem = error; // One broken page must not cost the others.
          if (scan.isBroken?.()) return;
        }
      }
    } finally {
      await scan.close();
    }
  });
  if (texts.size === 0 && problem) throw new Error(messageOf(problem));
  return new Map([...texts].sort(([a], [b]) => a - b));
}

let last: Promise<unknown> = Promise.resolve();

/**
 * The text of scanned pages of a PDF, read from their pictures on this computer. No AI model sees the file.
 * A page that could not be read is missing from the answer, and an empty page has an empty text. It fails only when no page could be read.
 * One file at a time, because the number of readers is chosen by the memory that is free.
 */
export function readScan(body: Buffer, pages: number[], open: OpenScan = scanThread, readers?: number): Promise<Map<number, string>> {
  const mine = last.then(() => readPages(body, pages, open, readers ?? readersFor(pages.length)));
  last = mine.catch(() => {});
  return mine;
}
