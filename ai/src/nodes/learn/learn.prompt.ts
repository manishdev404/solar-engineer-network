import type { CampaignMetrics } from "@testabc/shared";
import type { Prompt } from "../../core/pageData/pageData";

const SYSTEM = `These are the results of one campaign. Suggest 1 to 3 changes for the next one.
number: the result it is based on, in words, such as "1 of 2 opened the page and registered".
change: one concrete thing to do differently in the message, its language, the reason to join or the offer. Joining is free, and the kit is the same for everyone.
howWeWillKnow: which number should move, and how it is compared with this campaign.
If fewer than 30 people received it, the numbers prove nothing yet. Then suggest what to test next, one change at a time, so that two campaigns can be compared.
Never state a reason for a number as a fact when the numbers do not show it.`;

export const learnPrompt = (metrics: CampaignMetrics): Prompt => ({
  name: "learn", system: SYSTEM, user: JSON.stringify(metrics),
});
