import { z } from "zod";

/** Every company of a group is in exactly one class. The first one that fits wins, in this order. */
export const AUDIENCE_CLASSES = [
  "partner", "said_no", "in_campaign", "needs_review", "incomplete", "not_enough_proof", "does_not_fit", "not_needed", "chosen",
] as const;
export type AudienceClass = (typeof AUDIENCE_CLASSES)[number];

export const AUDIENCE_LABELS: Record<AudienceClass, string> = {
  partner: "Already our partner", said_no: "Said no", in_campaign: "In another running campaign", needs_review: "Needs review",
  incomplete: "Data missing", not_enough_proof: "Not enough proof yet", does_not_fit: "Does not fit the goal", not_needed: "Ready, but not needed",
  chosen: "Chosen",
};

const count = z.number().int().min(0);
export const audienceSchema = z.object({
  total: count,
  classes: z.record(z.enum(AUDIENCE_CLASSES), count),
  /** How many the goal asked for. Null: all that are ready. */
  asked: count.nullable(),
  /** Such as "Warangal, Telangana", or the names of the chosen lists. */
  place: z.string(),
  /** The named district had too few, so its neighbours were used too. */
  usedNearby: z.boolean(),
});
export type Audience = z.infer<typeof audienceSchema>;

export const noClasses = (): Record<AudienceClass, number> =>
  Object.fromEntries(AUDIENCE_CLASSES.map((one) => [one, 0])) as Record<AudienceClass, number>;

/** What the search in our own database found. `ready` is never more than the goal asked for. */
export const knownSchema = z.object({ ready: count, asked: count, readyIds: z.array(z.string()), place: z.string() });
export type Known = z.infer<typeof knownSchema>;
export const pickedSchema = z.object({ picked: count, audience: audienceSchema });
