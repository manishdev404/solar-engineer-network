import { createHash } from "node:crypto";
import {
  type LearningAnswer, learningAnswerSchema, type LearningInput, lessonProblem, MAX_LESSONS_PER_AREA, MAX_NEW_LESSONS, signalFor,
} from "@testabc/shared";
import { callAi } from "../../../core/aiClient/aiClient";
import { audit, db, maybe, must } from "../../../core/db/db";
import { collect } from "../collect/collect";

const AI_TIMEOUT_MS = 180_000;
const REST_AFTER_FAILURE_MS = 30 * 60_000;
const BEGINNING = "1970-01-01T00:00:00Z";

export interface Outcome { learned: boolean; message: string }

const signatureOf = ({ campaigns, replies }: LearningInput) =>
  createHash("sha256").update(JSON.stringify([campaigns, Object.entries(replies).sort()])).digest("hex");

const hasNews = (input: LearningInput, lastSignature: string | null) =>
  input.failures.length > 0 || input.corrections.length > 0
  || ((input.campaigns.length > 0 || Object.keys(input.replies).length > 0) && signatureOf(input) !== lastSignature);

const same = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** Decides which of the AI's lessons are used. Exported for the tests. */
export function choose(answer: LearningAnswer, lessons: LearningInput["lessons"]) {
  const active = lessons.filter((lesson) => lesson.status === "active");
  const retire = answer.retire.filter((one, i, all) => active.some(({ id }) => id === one.id) && all.findIndex(({ id }) => id === one.id) === i);
  const gone = new Set(retire.map(({ id }) => id));
  const inArea = new Map<string, number>();
  for (const { id, area } of active) if (!gone.has(id)) inArea.set(area, (inArea.get(area) ?? 0) + 1);
  // Also those that were switched off, or the AI would bring back what a person refused.
  const known = new Set(lessons.map((lesson) => `${lesson.area} ${same(lesson.instruction)}`));
  const add: LearningAnswer["lessons"] = [];
  const refused: { instruction: string; reason: string }[] = [];
  for (const lesson of answer.lessons) {
    const instruction = lesson.instruction.replace(/\s+/g, " ").trim();
    const key = `${lesson.area} ${same(instruction)}`;
    const count = inArea.get(lesson.area) ?? 0;
    const reason = lessonProblem({ ...lesson, instruction })
      ?? (known.has(key) ? "we had this lesson already" : null)
      ?? (count >= MAX_LESSONS_PER_AREA ? `this prompt has ${MAX_LESSONS_PER_AREA} lessons already` : null)
      ?? (add.length >= MAX_NEW_LESSONS ? `one round adds at most ${MAX_NEW_LESSONS}` : null);
    if (reason) { refused.push({ instruction: instruction.slice(0, 300), reason }); continue; }
    known.add(key);
    inArea.set(lesson.area, count + 1);
    add.push({ ...lesson, instruction });
  }
  return { add, retire, refused };
}

async function round(actor: string): Promise<Outcome> {
  // From before the reading: what arrives in the middle belongs to the next round.
  const now = new Date().toISOString();
  const last = await maybe(db().from("learning_rounds").select("signature, seen_until").order("created_at", { ascending: false }).limit(1).maybeSingle());
  const input = await collect(last?.seen_until ?? BEGINNING);
  if (!hasNews(input, last?.signature ?? null)) {
    return { learned: false, message: "There is nothing new to learn from. Share a join link, or let a run finish." };
  }
  const answer = learningAnswerSchema.parse(await callAi("/lessons", input, AI_TIMEOUT_MS));
  const { add, retire, refused } = choose(answer, input.lessons);
  const sent = input.campaigns.reduce((sum, { total }) => sum + total.sent, 0);

  const saved = await must(db().from("learning_rounds").insert({
    signature: signatureOf(input), seen_until: now, input, summary: answer.summary.slice(0, 1000), added: add.length, retired: retire.length, refused,
  }).select("id").single());
  for (const { id, reason } of retire) {
    // Only an active one, because a person may have switched it off in the meantime.
    await maybe(db().from("lessons").update({ status: "retired", status_reason: reason.slice(0, 500) }).eq("id", id).eq("status", "active"));
  }
  for (const { area, instruction, because } of add) {
    await maybe(db().from("lessons").insert({
      round_id: saved.id, area, instruction, because: because.slice(0, 500),
      signal: area === "campaign" || area === "email" ? signalFor(sent) : "from failures and corrections",
    }));
  }
  await audit(actor, "learn", "learning_round", saved.id, { added: add.length, retired: retire.length, refused: refused.length });
  return { learned: true, message: `${add.length} new, ${retire.length} retired, ${refused.length} refused. ${answer.summary}` };
}

let running: Promise<Outcome> | null = null;
/** One round at a time: the button and the background may ask together. */
export const learnNow = (actor: string): Promise<Outcome> => (running ??= round(actor).finally(() => { running = null; }));

let restUntil = 0;
/** For the background. Without the rest, a used-up AI limit would be asked again every few minutes. */
export async function learnFromNews(): Promise<void> {
  if (Date.now() < restUntil) return;
  try {
    await learnNow("system");
  } catch (error) {
    restUntil = Date.now() + REST_AFTER_FAILURE_MS;
    throw error;
  }
}
