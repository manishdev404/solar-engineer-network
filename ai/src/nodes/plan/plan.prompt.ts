import { type Dataset, DISTRICTS, type StateName, STATES } from "@testabc/shared";
import type { Prompt } from "../../core/pageData/pageData";

const SYSTEM = `You read the goal of an operations manager who looks for solar installation businesses in India, and make a plan from it.
isSolarGoal: false if the goal is not about finding or inviting solar businesses, installers, contractors or engineers.
count: how many businesses are wanted. null if no number is said. Never take an amount of money or a score for it.
districts: only districts that the goal names. For a city or town, give the district it lies in. Empty if the goal names only a state or no place.
nearby: if the goal says near, around, close to or the like: 3 to 6 districts of the same state that share a border with the named ones, from what you know of the map. The goal does not have to name them. Otherwise empty.
state: the state the place is really in, even if it is outside India. null if the goal names no place.
reliable: true if the goal asks for reliable, trusted, verified, genuine, good or best businesses.
needs: "website" or "gstin", only if the goal says the businesses must have one.
wantsCampaign: true if the goal also wants them to join, to be invited, contacted or recruited, or asks for a campaign or messages.
notUsed: a wish in the goal that has no field here, such as a kind of project or a number of years, in a few plain words. null if there is none. An offer, or that they should join, is not such a wish.
Choose only from the sources given, by id. Prefer sources that cover the districts, then the state.
A source without a state covers all of India, or its state is not known, so it can be used too.
For every source given, add a sourceNotes entry with one short reason why it was chosen or skipped.
Write 2 to 4 short map search queries for the same area, to use if the sources are not enough.
The states we work in: ${STATES.join(", ")}. If the goal names another one, still give that one. Do not guess a place.
reasoning: explain your choices in two sentences for an operations manager.`;

export const planPrompt = (goal: string, sources: Dataset[], chosen: string | null): Prompt => ({
  name: "plan", system: SYSTEM,
  user: JSON.stringify({
    goal, ...(chosen && { chosenGroup: `The manager has chosen these companies already: ${chosen}. Use no source.` }),
    sources: chosen ? [] : sources.map(({ id, name, state, districts }) => ({ id, name, state, districts })),
  }),
});

/** Asked only when the goal says "near" and the plan came without neighbours. */
export const nearbyPrompt = (districts: string[], state: StateName): Prompt => ({
  name: "nearby districts",
  system: "Give the districts that share a border with the given ones, the closest first, at most 6. Take them only from the list, spelled the same.",
  user: JSON.stringify({ districts, state, list: DISTRICTS[state] }),
});
