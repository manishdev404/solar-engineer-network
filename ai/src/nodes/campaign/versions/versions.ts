import { amountsToName, type Reward, type VersionText, versionProblems, withoutFrame } from "@testabc/shared";
import { z } from "zod";
import type { Lead } from "../../../core/lead/lead";
import { type Log } from "../../../core/log/log";
import { callStructured } from "../../../core/model/model";
import { versionPrompt } from "../campaign.prompt";
import type { Segment } from "../segments/segments";

const TRIES = 3;
/** A shorter email says too little to choose it by. Its last try is still used, because a person can add to it. */
const MIN_WORDS = 60;
const answerSchema = z.object({ angle: z.string(), subject: z.string(), body: z.string() });

/** Every version gets its own reason to join, so that two of them are never the same. All of it is true for every partner. */
const REASONS = [
  "What they get for joining: the offer. Tell what is in it and what it is good for in their daily work.",
  "The people: a group chat where the solar engineers, contractors and agencies of the network ask each other questions and share what they know, and where our team answers too.",
  "Being seen: a public leaderboard for their district, with the name they choose, the district and their points. A complete profile and engineers they refer give points, and points move them up.",
];
export const MAX_REASONS = REASONS.length;

/** The same email goes to the whole group, so it may name a district only when all of them are there. */
export function wrongPlaces(text: string, leads: Pick<Lead, "district">[]): string[] {
  const districts = [...new Set(leads.flatMap(({ district }) => district ?? []))];
  if (leads.every(({ district }) => district === districts[0])) return [];
  return districts.filter((name) => text.toLowerCase().includes(name.toLowerCase()));
}

interface Work { runId: string; goal: string; segment: Segment; rewards: Reward[]; kitItems: string[]; count: number; learnings: string[]; log: Log }

async function writeOne({ runId, goal, segment, rewards, kitItems, learnings, log }: Work, reason: string): Promise<VersionText | null> {
  let problems: string[] = [];
  for (let attempt = 1; attempt <= TRIES; attempt++) {
    const answer = await callStructured({
      tier: "smart", schema: answerSchema, runId, node: "campaign", area: "campaign",
      prompt: versionPrompt({ goal, segment, rewards, kitItems, reason, learnings, problems }),
    });
    const text = { angle: answer.angle.trim().slice(0, 300), subject: answer.subject.trim(), body: withoutFrame(answer.body) };
    problems = versionProblems(text, amountsToName(rewards));
    if (!text.angle || text.subject.length < 3 || text.body.length < 20) problems.push("a text is empty");
    const places = wrongPlaces(`${text.subject}\n${text.body}`, segment.leads);
    if (places.length > 0) problems.push(`it names ${places.join(", ")}, but not all of them are there, so name no district`);
    const words = text.body.split(/\s+/).length;
    if (words < MIN_WORDS && attempt < TRIES) problems.push(`it has only ${words} words, write 80 to 130`);
    if (problems.length === 0) return text;
    await log("failed", `An email for "${segment.name}" broke a rule (try ${attempt} of ${TRIES}): ${problems.join("; ")}`, { detail: { subject: text.subject, problems } });
  }
  return null;
}

/** The base emails of one segment. One that never follows the rules is left out. */
export async function writeVersions(work: Work): Promise<VersionText[]> {
  const written = await Promise.all(REASONS.slice(0, work.count).map((reason) => writeOne(work, reason)));
  const good = written.filter((one) => one !== null);
  if (good.length === 0) throw new Error(`The AI could not write a usable email for "${work.segment.name}"`);
  return good;
}
