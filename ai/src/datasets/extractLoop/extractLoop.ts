import { type ExtractedBusiness, extractedBusinessSchema, joinMetadata } from "@testabc/shared";
import { Annotation, END, START, StateGraph } from "@langchain/langgraph";
import { z } from "zod";
import { atOnce } from "../../core/atOnce/atOnce";
import { callStructured, CostLimitError, TruncatedError } from "../../core/model/model";
import { keyOf } from "../../core/progress/progress";
import { isSmallAccount } from "../../core/tokenLimit/tokenLimit";
import { messageOf, squash } from "../../core/util/util";
import type { RecipeContext } from "../applyRecipe/applyRecipe";
import { extractPrompt } from "../applyRecipe/extract.prompt";
import type { SourcePage } from "../readSource/readSource";
import { dropFragments } from "../dropFragments/dropFragments";
import { CHUNK_LENGTH, CHUNK_OVERLAP_LINES, SMALL_CHUNK_LENGTH, splitText } from "../splitText/splitText";
import { verifyRecord, wholeEmails } from "../verify/verify";

/** How often one piece may be asked again for entries that were missed. */
const MAX_PASSES = 3;
const MAX_TRIES = 2;
const MAX_FAILED_IN_A_ROW = 3;

/** One source's text. Its address stays with it, so every business links to where it was found. */
export interface TextPart { url: string; text: string; heading: string }
interface Piece extends TextPart { pass: number; tries: number }
type Reading = { piece: Piece } & (
  | { found: ExtractedBusiness[] }
  /** The answer would be too long, so both halves are read instead. */
  | { halves: Piece[] }
  | { error: unknown }
);

// The page address comes from our code, so the model is never asked for a link.
export const modelAnswerSchema = z.object({
  // An entry without a name is dropped by verifyRecord. Refusing it here would lose the whole answer.
  businesses: z.array(extractedBusinessSchema.omit({ sourceUrl: true }).extend({ name: z.string(), evidenceText: z.string() })),
});

/** The column names of a sheet are repeated above every piece, or the later rows would have no labels. */
export function textOf(page: SourcePage): Pick<TextPart, "text" | "heading"> {
  if (page.kind !== "csv" || page.rows.length < 2) return { text: page.text, heading: "" };
  const line = (row: string[]) => row.map((cell) => cell || "-").join(" | ");
  const [head = [], ...rows] = page.rows;
  return { heading: line(head), text: rows.map(line).join("\n") };
}

/** A line with one of these belongs to an entry, so if nobody used it, an entry was probably missed. */
const CONTACT = /(?<!\d)[6-9]\d{4}[\s-]?\d{5}(?!\d)|[^\s@]+@[^\s@]+\.\w|\b\d{2}[A-Z]{5}\d{4}[A-Z][0-9A-Z]Z[0-9A-Z]\b/i;

/** The lines that no record explains, or null when nothing important is left. */
export function missedText(text: string, records: ExtractedBusiness[]): string | null {
  const used = records.map((record) =>
    squash([record.evidenceText, record.phone, record.email, record.gstin, record.address, record.metadata].join(" ")));
  const left = text.split("\n").filter((line) => line.trim() && !used.some((entry) => entry.includes(squash(line))));
  return left.some((line) => CONTACT.test(line)) ? left.join("\n") : null;
}

/** Where the entry stands in the text of its source. Null when the AI joined lines that are not beside each other. */
function spanOf(record: ExtractedBusiness, texts: Map<string, string>): { from: number; to: number } | null {
  const evidence = squash(record.evidenceText);
  const from = texts.get(record.sourceUrl)?.indexOf(evidence) ?? -1;
  return from < 0 ? null : { from, to: from + evidence.length };
}

/** Every new entry is compared with all known ones, so on a long list each name is prepared only once. */
const names = new WeakMap<ExtractedBusiness, string>();
function nameOf(record: ExtractedBusiness): string {
  const known = names.get(record) ?? squash(record.name);
  names.set(record, known);
  return known;
}

/**
 * The same entry read twice. A second branch of a firm has another phone, so it stays its own record.
 * One company can also stand in a list many times, once for each contract. Those entries have another number, or
 * stand at another place in the text.
 */
function isSameEntry(a: ExtractedBusiness, b: ExtractedBusiness, texts: Map<string, string>): boolean {
  if (a.sourceUrl !== b.sourceUrl || nameOf(a) !== nameOf(b)) return false;
  if (a.phone && b.phone && squash(a.phone) !== squash(b.phone)) return false;
  if (a.contract?.number && b.contract?.number && squash(a.contract.number) !== squash(b.contract.number)) return false;
  const [x, y] = [spanOf(a, texts), spanOf(b, texts)];
  return !x || !y || (x.from < y.to && y.from < x.to);
}

/** An entry on the border of two pieces is cut in one of them. The longer reading counts, and the other fills its gaps. */
function joinEntry(a: ExtractedBusiness, b: ExtractedBusiness): ExtractedBusiness {
  const [full, part] = a.evidenceText.length >= b.evidenceText.length ? [a, b] : [b, a];
  return {
    ...full, gstin: full.gstin ?? part.gstin, phone: full.phone ?? part.phone, email: full.email ?? part.email,
    website: full.website ?? part.website, address: full.address ?? part.address, district: full.district ?? part.district,
    state: full.state ?? part.state, registeredState: full.registeredState ?? part.registeredState,
    pincode: full.pincode ?? part.pincode, services: full.services ?? part.services,
    metadata: joinMetadata(full.metadata, part.metadata) || null, contract: full.contract ?? part.contract,
  };
}

const LoopState = Annotation.Root({
  queue: Annotation<Piece[]>,
  records: Annotation<ExtractedBusiness[]>,
  /** What the last questions gave, for the check. */
  answers: Annotation<{ piece: Piece; found: ExtractedBusiness[]; added: number }[]>,
  done: Annotation<number>,
  unread: Annotation<number>,
  failedInARow: Annotation<number>,
  stopped: Annotation<string | null>,
});
type State = typeof LoopState.State;

/**
 * The loop. "extract" keeps several pieces of the text with the AI, and goes on as soon as one of them is read. "check" looks for entries that were missed and
 * puts that text back in the queue. It ends when the queue is empty: then all the text was read.
 * It also ends at the cost limit or when the AI is down, and says so in `stopped`.
 */
export async function extractAll(
  parts: TextPart[], how: { notes: string | null; wish: string | null }, ctx: RecipeContext,
): Promise<{ records: ExtractedBusiness[]; stopped: string | null }> {
  // A test shows a few records of every source, not twenty of the first one.
  const perSource = ctx.limit ? Math.ceil(ctx.limit / new Set(parts.map((part) => part.url)).size) : Infinity;
  const isFull = (records: ExtractedBusiness[], url: string) => records.filter((record) => record.sourceUrl === url).length >= perSource;

  const texts = new Map<string, string>();
  for (const part of parts) texts.set(part.url, (texts.get(part.url) ?? "") + squash(part.text));

  /** Both halves share a few lines, so an entry on the border is whole in one of them. */
  function halve(piece: Piece): Reading {
    const lines = piece.text.split("\n");
    const middle = Math.ceil(lines.length / 2);
    const shared = Math.min(CHUNK_OVERLAP_LINES, Math.floor(middle / 2));
    return { piece, halves: [lines.slice(0, middle + shared), lines.slice(middle)].map((half) => ({ ...piece, text: half.join("\n") })) };
  }

  async function readPiece(piece: Piece): Promise<Reading> {
    const text = piece.heading ? `${piece.heading}\n${piece.text}` : piece.text;
    const key = keyOf("piece", piece.url, text, piece.pass, how.notes);
    // An answer that was cut off is paid for too, so the same long piece is not asked again after a stop.
    if (ctx.progress?.recall(`long:${key}`)) return halve(piece);
    try {
      // An answer that came before the server stopped is not asked and paid for again.
      const question = () => callStructured({
        tier: "fast", prompt: extractPrompt({ text, ...how }), schema: modelAnswerSchema, runId: ctx.runId, node: "scout", area: "extract",
        gemini: "backup",
      });
      const { businesses } = await (ctx.progress?.remember(key, question) ?? question());
      const dropped: string[] = [];
      const otherNames = businesses.map((business) => business.name);
      const found = businesses.flatMap((business) => {
        const record = verifyRecord({ ...business, sourceUrl: piece.url }, text, { otherNames });
        if (!record) dropped.push(business.name);
        return record ?? [];
      });
      if (dropped.length > 0) {
        await ctx.log("skipped", `Dropped ${dropped.length} records because their text is not on the page: ${dropped.join(", ").slice(0, 300)}`, { tool: "applyRecipe" });
      }
      return { piece, found };
    } catch (error) {
      if (!(error instanceof TruncatedError) || piece.text.split("\n").length < 4) return { piece, error };
      await ctx.progress?.keep(`long:${key}`, true);
      return halve(piece);
    }
  }

  /** `round` is the number of failures in a row when the question was asked. */
  type Answered = Reading & { round: number };
  const asked = new Set<Promise<void>>();
  const answered: Answered[] = [];
  function ask(piece: Piece, round: number): void {
    const question = readPiece(piece).catch((error: unknown): Reading => ({ piece, error })).then((reading) => {
      answered.push({ ...reading, round });
      asked.delete(question);
    });
    asked.add(question);
  }

  async function extract(state: State): Promise<Partial<State>> {
    // After a failure one piece is enough to see if the AI is back. A test needs only a few records.
    const size = state.failedInARow > 0 || ctx.limit || isSmallAccount() ? 1 : atOnce().LIST_PIECES_AT_ONCE;
    const queue = [...state.queue];
    while (!state.stopped && asked.size < size) {
      const piece = queue.shift();
      if (!piece) break;
      if (!isFull(state.records, piece.url)) ask(piece, state.failedInARow);
    }
    if (answered.length === 0 && asked.size > 0) await Promise.race(asked);
    const readings = answered.splice(0);

    const records = [...state.records];
    const answers: State["answers"] = [];
    const problems: string[] = [];
    let { stopped, unread, failedInARow } = state;
    for (const reading of readings) {
      const { piece } = reading;
      if ("halves" in reading) queue.unshift(...reading.halves);
      else if ("error" in reading) {
        problems.push(messageOf(reading.error));
        // Questions that were asked together fail together, so they count once.
        if (reading.round === failedInARow) failedInARow++;
        if (reading.error instanceof CostLimitError) stopped = reading.error.message;
        if (stopped || piece.tries + 1 < MAX_TRIES) queue.push({ ...piece, tries: piece.tries + 1 });
        else unread++;
      } else {
        failedInARow = 0;
        const before = records.length;
        for (const record of reading.found) {
          const at = records.findIndex((known) => isSameEntry(known, record, texts));
          const known = records[at];
          if (known) records[at] = joinEntry(known, record);
          else records.push(record);
        }
        answers.push({ piece, found: reading.found, added: records.length - before });
      }
    }
    if (failedInARow >= MAX_FAILED_IN_A_ROW) stopped ??= problems[0] ?? null;
    if (problems.length > 0 && !stopped) {
      await ctx.log("failed", `Could not read ${problems.length} pieces of the text, trying them again later`, { detail: { error: problems[0] } });
    }
    return { queue, records, answers, done: state.done + answers.length, unread, failedInARow, stopped };
  }

  async function check({ answers, queue, done, records }: State): Promise<Partial<State>> {
    if (answers.length === 0) return {};
    await ctx.log("ok", `Read ${done} pieces, ${queue.length + asked.size} to go, ${records.length} businesses so far`);
    const again = answers.flatMap(({ piece, found, added }) => {
      // A pass that finds nothing new means the rest is not a business, so asking again would never end.
      if (piece.pass >= MAX_PASSES || (piece.pass > 1 && added === 0) || ctx.limit) return [];
      const missed = missedText(piece.text, found);
      return missed ? [{ ...piece, text: missed, pass: piece.pass + 1 }] : [];
    });
    return again.length > 0 ? { queue: [...again, ...queue] } : {};
  }

  const loop = new StateGraph(LoopState)
    .addNode("extract", extract)
    .addNode("check", check)
    .addEdge(START, "extract")
    .addEdge("extract", "check")
    .addConditionalEdges("check", (state) =>
      // What was asked is paid for, so its answers are still taken after a stop.
      (asked.size === 0 && answered.length === 0 && (state.stopped || state.queue.length === 0) ? END : "extract"), ["extract", END])
    .compile();

  const length = isSmallAccount() ? SMALL_CHUNK_LENGTH : CHUNK_LENGTH;
  const queue = parts.flatMap((part) => splitText(part.text, length).map((text) => ({ ...part, text, pass: 1, tries: 0 })));
  if (queue.length === 0) return { records: [], stopped: null };
  const end = await loop.invoke(
    { queue, records: [], answers: [], done: 0, unread: 0, failedInARow: 0, stopped: null },
    // The queue decides when to stop. The library's own limit of 25 steps is far too low for a long list.
    { recursionLimit: 100_000 },
  );
  // A piece can end in the middle of an email. The whole text has the rest of it.
  const records = dropFragments(end.records).map((record) => (record.email
    ? { ...record, email: wholeEmails(record.email, texts.get(record.sourceUrl) ?? "") } : record));
  const shown = ctx.limit ? parts.flatMap((part, i) => (parts.findIndex((other) => other.url === part.url) === i
    ? records.filter((record) => record.sourceUrl === part.url).slice(0, perSource) : [])) : records;
  const left = end.unread + (end.stopped ? end.queue.length : 0);
  return {
    records: shown,
    stopped: end.stopped ? `${end.stopped}. Pieces of the text that are left: ${left}`
      : left > 0 ? `${left} pieces of the text could not be read by the AI` : null,
  };
}
