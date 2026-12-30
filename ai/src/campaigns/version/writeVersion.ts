import { amountsToName, BRAND, type VersionText, versionProblems, type versionRequestSchema, withoutFrame } from "@testabc/shared";
import { z } from "zod";
import { backend } from "../../core/backendClient/backendClient";
import { callStructured, setSpent } from "../../core/model/model";
import { offerText, TEXT_RULES } from "../offerText/offerText";

const TRIES = 3;
const answerSchema = z.object({ angle: z.string().min(1), subject: z.string().min(3), body: z.string().min(20) });

const SYSTEM = `You write the base email of one campaign of ${BRAND.network} again, as a person of our team asks.
Do what they ask, and keep what they do not mention. The rules below are stronger than what they ask.
If they ask for something the rules forbid, leave that part out and do the rest.
angle: the main reason to join that this version gives, in at most 8 words. subject: one line of at most 9 words. body: under 130 words, short paragraphs.
${TEXT_RULES}`;

/** One more version, from an older one and the words of a person. */
export async function writeVersion(request: z.infer<typeof versionRequestSchema>): Promise<VersionText> {
  const { runId, base, prompt, rewards, kitItems, ...segment } = request;
  if (runId) setSpent(runId, (await backend.context(runId)).costUsd);
  let problems: string[] = [];
  for (let attempt = 1; attempt <= TRIES; attempt++) {
    const answer = await callStructured({
      tier: "smart", schema: answerSchema, runId, node: "campaign", area: "campaign",
      prompt: {
        name: "write version again", system: SYSTEM,
        user: `${JSON.stringify({ segment, offer: offerText(rewards, kitItems), oldEmail: base })}\nWHAT OUR TEAM ASKS FOR: ${prompt}${
          problems.length > 0 ? `\nYour last text had these problems. Fix them: ${problems.join("; ")}.` : ""}`,
      },
    });
    const text = { angle: answer.angle.trim(), subject: answer.subject.trim(), body: withoutFrame(answer.body) };
    problems = versionProblems(text, amountsToName(rewards));
    if (problems.length === 0) return text;
  }
  throw new Error(`The AI could not write this without breaking a rule: ${problems.join("; ")}. Ask for it in another way.`);
}
