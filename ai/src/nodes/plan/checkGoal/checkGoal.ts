import { DISTRICTS, findDistrict, MAX_COMPANIES, NEEDS, type Plan, SHARED_NAMES, type StateName, stateNames, STATES } from "@testabc/shared";
import { z } from "zod";

const DEFAULT_COUNT = 20;

// Looser than Plan, so the model can say "Paris" instead of being forced to pick an Indian state.
export const answerSchema = z.object({
  isSolarGoal: z.boolean(),
  count: z.number().nullable(),
  businessTypes: z.array(z.string()),
  districts: z.array(z.string()),
  nearby: z.array(z.string()),
  state: z.string().nullable(),
  reliable: z.boolean(),
  needs: z.array(z.enum(NEEDS)),
  wantsCampaign: z.boolean(),
  notUsed: z.string().nullable(),
  sourceIds: z.array(z.string()),
  sourceNotes: z.array(z.object({ id: z.string(), chosen: z.boolean(), reason: z.string() })),
  searchQueries: z.array(z.string()),
  reasoning: z.string(),
});
export type Answer = z.infer<typeof answerSchema>;

const says = (text: string, name: string) => new RegExp(`\\b${name.replace(/[.\s]+/g, "\\W+")}\\b`, "i").test(text);
/** Short forms such as "AP" count only in capital letters. */
const namesState = (goal: string, state: string) => says(goal, state)
  || stateNames(state as StateName).some((name) => name.length === 2 && new RegExp(`\\b${name}\\b`).test(goal));

/** A name such as Aurangabad, which two states have. Nobody can know which one was meant. */
function unclearName(goal: string): string | null {
  for (const [name, [ours, other]] of Object.entries(SHARED_NAMES)) {
    if (says(goal, name) && !namesState(goal, ours) && !says(goal, other)) return `${name} is a district in ${ours} and in ${other}. Please add the state to the goal.`;
  }
  return null;
}

function districtProblem(name: string, state: StateName): string {
  const other = STATES.find((one) => findDistrict(one, name));
  return other ? `${name} is a district of ${other}, not of ${state}. Please correct the goal.`
    : `${name} is not a district of ${state} that we know. Please use the name of the district.`;
}

/** "near Warangal", "around Pune". Then a district with too few companies may use its neighbours. */
export const saysNear = (goal: string) => /\b(near(by|est)?|around(?! *\d)|close to|surrounding|neighbou?ring)\b/i.test(goal);

type GoalPlan = Omit<Plan, "sourceIds" | "searchQueries" | "reasoning" | "businessTypes">;
/** The AI reads the goal, and code decides if it can be done. Returns the plan, or why not in words. */
export function checkGoal(goal: string, answer: Answer, chosen: boolean): { problem: string } | { plan: GoalPlan } {
  const asked = answer.state?.trim() || null;
  const state = STATES.find((name) => name.toLowerCase() === asked?.toLowerCase()) ?? null;
  if (!answer.isSolarGoal && !chosen) return { problem: "This system only finds solar installation businesses. Please change the goal." };
  if (asked && !state) return { problem: `This goal is for ${asked}. The supported states are ${STATES.join(", ")}.` };
  if (!state && !chosen) return { problem: `Please name a district or a state in the goal, for example Warangal. The supported states are ${STATES.join(", ")}.` };
  const unclear = unclearName(goal);
  if (unclear) return { problem: unclear };
  const count = answer.count ?? (chosen ? MAX_COMPANIES : DEFAULT_COUNT);
  if (!Number.isInteger(count) || count < 1 || count > MAX_COMPANIES) return { problem: `Please ask for between 1 and ${MAX_COMPANIES} businesses.` };

  const unknown = state && answer.districts.find((name) => !findDistrict(state, name));
  if (state && unknown) return { problem: districtProblem(unknown, state) };
  const ours = (names: string[]) => (state ? [...new Set(names.flatMap((name) => findDistrict(state, name) ?? []))] : []);
  const districts = ours(answer.districts);
  // Other districts are a guess, so they count only when the goal says "near". A wrong one is only left out.
  const nearby = districts.length > 0 && saysNear(goal) ? ours(answer.nearby).filter((name) => !districts.includes(name)) : [];
  // Every district of a state is the same as the state.
  const isWhole = state !== null && districts.length === DISTRICTS[state].length;
  return {
    plan: {
      count, allReady: chosen && answer.count === null, districts: isWhole ? [] : districts, nearby, state, reliable: answer.reliable, needs: [...new Set(answer.needs)],
      wantsCampaign: chosen || answer.wantsCampaign, fromChosen: chosen, notUsed: answer.notUsed?.trim() || null,
    },
  };
}
