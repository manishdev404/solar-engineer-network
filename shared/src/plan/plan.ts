import { z } from "zod";
import { DISTRICTS, STATES } from "../places/places";

/** What a goal can ask a company to have. Code checks it on the saved data. */
export const NEEDS = ["website", "gstin"] as const;

/** The most companies that one goal can ask for. */
export const MAX_COMPANIES = 50;

export const planSchema = z.object({
  count: z.number().int().min(1).max(MAX_COMPANIES),
  /** No number was given for chosen lists, so every company that is ready is wanted. */
  allReady: z.boolean().default(false),
  businessTypes: z.array(z.string()),
  /** Empty means the whole state. */
  districts: z.array(z.string()),
  /** Used only when the districts themselves have too few companies. */
  nearby: z.array(z.string()).default([]),
  /** Null only when a person chose the companies, and the text names no place. */
  state: z.enum(STATES).nullable(),
  /** "Reliable" or the like: only companies with a strong or moderate verdict. */
  reliable: z.boolean().default(false),
  needs: z.array(z.enum(NEEDS)).default([]),
  wantsCampaign: z.boolean().default(false),
  /** The person chose lists or map extractions, so nothing else is searched. */
  fromChosen: z.boolean().default(false),
  /** A part of the goal that this system cannot use. It is shown, not guessed. */
  notUsed: z.string().nullable().default(null),
  sourceIds: z.array(z.string()),
  searchQueries: z.array(z.string()).max(4),
  reasoning: z.string(),
});
export type Plan = z.infer<typeof planSchema>;

/** Where a goal may look: the named districts and their neighbours, or the whole state. */
export const searchedDistricts = ({ state, districts, nearby }: Pick<Plan, "state" | "districts" | "nearby">): string[] =>
  (districts.length > 0 || !state ? [...districts, ...nearby] : [...DISTRICTS[state]]);
