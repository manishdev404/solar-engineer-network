import type { Reward, SegmentDraft } from "@testabc/shared";
import { backend, BackendError } from "../../core/backendClient/backendClient";
import type { Lead } from "../../core/lead/lead";
import { type Log, logger } from "../../core/log/log";
import { callStructured } from "../../core/model/model";
import { companies } from "../../core/steps/steps";
import type { State, Update } from "../../graph/state/state";
import { segmentsPrompt } from "./campaign.prompt";
import { repairSegments, roomForExtras, type Segment, segmentsSchema, splitByCode } from "./segments/segments";
import { MAX_REASONS, writeVersions } from "./versions/versions";

/** A plain check of the goal, so an impossible offer is refused in words, whatever the model does. */
export function goalOverLimit(goal: string): number | null {
  if (!/\b(each|every|per)\b/i.test(goal)) return null;
  const amounts = [...goal.matchAll(/(?:\brs\.?|₹|\binr|\brupees)\s*([\d,]+)|([\d,]+)\s*(?:rs\b|rupees\b)/gi)]
    .map((match) => Number((match[1] ?? match[2] ?? "").replaceAll(",", "")));
  const highest = Math.max(0, ...amounts);
  return highest > 1000 ? highest : null;
}

const isBudgetError = (error: unknown): error is BackendError =>
  error instanceof BackendError && ["OVER_PER_ENGINEER_LIMIT", "OVER_TOTAL_BUDGET", "INVALID_REWARD_AMOUNT"].includes(error.code);

interface Job { runId: string; goal: string; kit: { items: string[]; cost: number }; learnings: string[]; log: Log }

async function makeSegments({ runId, goal, kit, learnings, log }: Job, leads: Lead[], room: number): Promise<Segment[]> {
  let problem: string | null = null;
  for (let attempt = 1; ; attempt++) {
    const answer = await callStructured({
      tier: "smart", schema: segmentsSchema, runId, node: "campaign", area: "campaign",
      prompt: segmentsPrompt({ goal, leads, room, kitItems: kit.items, learnings, problem }),
    });
    const segments = repairSegments(answer.segments, leads, room);
    if (segments.length > 1 || (segments.length === 1 && leads.length === 1)) {
      if (learnings.length > 0) await log("ok", answer.learningUsed ? `Used an earlier suggestion: ${answer.learningUsed}` : "No earlier suggestion was used");
      return segments;
    }
    if (attempt === 2) {
      if (segments[0]) return splitByCode(segments[0]);
      const plain: Segment = { name: "All companies", reason: "These companies were chosen for the goal.", offerReason: "Every partner gets the same joining kit.", extras: [], leads };
      return leads.length === 1 ? [plain] : splitByCode(plain);
    }
    problem = segments.length === 0 ? "None of the numbers were in the list." : "There was only one segment. Make 2 or 3.";
    await log("failed", `The segments could not be used, so the AI is asked again: ${problem}`);
  }
}

const rewardsOf = ({ extras }: Segment, kitCost: number): Reward[] => [...(kitCost > 0 ? [{ kind: "joining_kit" as const, amount: kitCost }] : []), ...extras];

async function writeDrafts({ runId, goal, kit, learnings, log }: Job, segments: Segment[]): Promise<SegmentDraft[]> {
  // About six emails in all: enough to choose from, and few enough to read.
  const count = segments.length === 3 ? 2 : MAX_REASONS;
  return Promise.all(segments.map(async (segment) => ({
    segmentName: segment.name, segmentReason: segment.reason, offerReason: segment.offerReason, extras: segment.extras, businessIds: segment.leads.map(({ id }) => id),
    versions: await writeVersions({ runId, goal, segment, rewards: rewardsOf(segment, kit.cost), kitItems: kit.items, count, learnings, log }),
  })));
}

/** The offer fits by our own sums. If money was used in the meantime, the database refuses it, and it is made again without paid extras. */
async function save(job: Job, segments: Segment[]): Promise<SegmentDraft[]> {
  const drafts = await writeDrafts(job, segments);
  try {
    await backend.saveCampaign(job.runId, drafts);
    return drafts;
  } catch (error) {
    const hasPaid = segments.some(({ extras }) => extras.some(({ amount }) => amount > 0));
    if (!isBudgetError(error) || !hasPaid) throw error;
    await job.log("failed", `The offer was refused: ${error.message}. Writing it again without paid extras`, { detail: { code: error.code } });
    const cheaper = await writeDrafts(job, segments.map((segment) => ({ ...segment, extras: segment.extras.filter(({ amount }) => amount === 0) })));
    await backend.saveCampaign(job.runId, cheaper);
    return cheaper;
  }
}

export async function campaignNode({ runId, goal }: State): Promise<Update> {
  const log = logger(runId, "campaign");
  const { campaignCount, remainingBudget, kit, learnings } = await backend.context(runId);
  if (campaignCount > 0) {
    await log("skipped", "This goal has a campaign already");
    return {};
  }
  const chosen = (await backend.leads(runId)).filter(({ rank }) => rank !== null).sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0));
  if (chosen.length === 0) return { stopReason: "No company is left for a campaign. All have joined, said no or need review." };
  const asked = goalOverLimit(goal);
  if (asked) {
    await log("skipped", `The goal asks for Rs ${asked.toLocaleString("en-IN")} per engineer. That is refused: the limit is Rs 1,000. The offers stay inside the limit.`);
  }
  // The money decides how many can be invited, before anything is written.
  const affordable = kit.cost > 0 ? Math.floor(Math.max(0, remainingBudget) / kit.cost) : chosen.length;
  if (affordable === 0) {
    return { stopReason: `The companies are found, but the budget is used up: Rs ${remainingBudget.toLocaleString("en-IN")} of Rs 1,00,000 is left, and that is not enough for one engineer. End or change another campaign first.` };
  }
  const leads = chosen.slice(0, affordable);
  if (leads.length < chosen.length) {
    await log("skipped", `The budget that is left covers ${companies(leads.length)}, so the best ${leads.length} of ${chosen.length} are invited`);
  }
  const job: Job = { runId, goal, kit, log, learnings: learnings.map(({ change }) => change) };
  const drafts = await save(job, await makeSegments(job, leads, roomForExtras(kit.cost, remainingBudget, leads.length)));
  const emails = drafts.reduce((sum, { versions }) => sum + versions.length, 0);
  await log("ok", `${emails} emails in ${drafts.length} ${drafts.length === 1 ? "segment" : "segments"} are ready to choose from: ${drafts.map(({ segmentName }) => segmentName).join(", ")}`);
  return {};
}
