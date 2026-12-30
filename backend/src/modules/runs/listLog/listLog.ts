import { readFailure } from "@testabc/shared";
import { db, must } from "../../../core/db/db";

/** The line that a person's "Continue from failure" writes. The AI cost limit counts from there. */
export const CONTINUE_NODE = "continue";
const NODES = ["dataset", CONTINUE_NODE, "map", "enrich", "analyst"];
const STEP_OF: Record<string, number> = { map: 3, enrich: 4, analyst: 5 };
const NEWEST = 1000;
const NOT_COMPLETE = /^(Stopped at page|Not read to the end|Could not open a file|Could not read one source)/;

interface Line { node: string; summary: string; detail: Record<string, unknown> | null }

/** The newest first, back to where the run last began with nothing. */
async function linesOf(runId: string): Promise<Line[]> {
  const lines: Line[] = await must(db().from("run_steps").select("node, summary, detail").eq("run_id", runId).in("node", NODES)
    .order("id", { ascending: false }).limit(NEWEST));
  const start = lines.findIndex((line) => line.summary.startsWith("Reading all of") || (line.node === CONTINUE_NODE && line.detail?.startsAt === 1));
  return start < 0 ? lines : lines.slice(0, start);
}

/** The step where a run stopped that did not say it itself, because it is older or its server was gone. */
export async function stepInLog(runId: string): Promise<number> {
  const lines = (await linesOf(runId)).filter((line) => line.node !== CONTINUE_NODE);
  const newest = lines[0];
  if (!newest) return 1;
  // Steps 3 to 5 work at the same time, so the first one that has begun and not ended is where the work goes on.
  if (lines.some((line) => line.detail?.together === true)) {
    const ended = new Set(lines.filter((line) => line.detail?.finished === true).map((line) => line.node));
    const open = lines.flatMap((line) => (ended.has(line.node) ? [] : STEP_OF[line.node] ?? []));
    return open.length > 0 ? Math.min(...open) : 5;
  }
  if (STEP_OF[newest.node]) return STEP_OF[newest.node] ?? 1;
  if (typeof newest.detail?.startsAt === "number") return newest.detail.startsAt;
  return lines.some((line) => line.detail && "leftOut" in line.detail) ? 2 : 1;
}

/**
 * True when the log proves that the whole list was read and every company of it was saved. For a run without saved progress.
 * Any doubt means no, because then a company could be missing forever.
 */
export async function savedInLog(run: { id: string; error: string | null }): Promise<boolean> {
  const failure = readFailure(run.error);
  // "The data is not complete" is how older runs said that the list was not read to the end.
  if ((failure && failure.step <= 2) || /data is not complete/.test(run.error ?? "")) return false;
  const lines = await linesOf(run.id);
  const finished = lines.find((line) => line.summary.startsWith("Finished:"));
  return finished !== undefined && !finished.summary.includes("not saved") && !lines.some((line) => NOT_COMPLETE.test(line.summary));
}
