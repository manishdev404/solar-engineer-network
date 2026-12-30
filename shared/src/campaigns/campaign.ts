import { z } from "zod";
import { businessKindSchema, languageSchema } from "../common/common";

export const rewardSchema = z.object({
  kind: z.enum(["referral_bonus", "joining_kit", "training", "faster_payment"]),
  // No limit here on purpose: the database is the one place that decides the limits.
  amount: z.number(),
});
export type Reward = z.infer<typeof rewardSchema>;
/** The kit is the same for every partner, and code adds it with its real price. Only the rest can be chosen. */
export const extraSchema = rewardSchema.extend({ kind: rewardSchema.shape.kind.exclude(["joining_kit"]) });
export type Extra = z.infer<typeof extraSchema>;

/** The words only. Greeting, link and footer are added by code. A follow-up is no template: it is written for one company, after the first email. */
export const templateSchema = z.object({
  language: languageSchema,
  kind: z.literal("first"),
  subject: z.string().trim().min(1),
  /** The text of the email. */
  body: z.string().trim().min(1),
});
export type Template = z.infer<typeof templateSchema>;

/** One base email of a segment, in English. */
export const versionTextSchema = z.object({
  angle: z.string().trim().min(1).max(300), subject: z.string().trim().min(3).max(150), body: z.string().trim().min(20).max(3000),
});
export type VersionText = z.infer<typeof versionTextSchema>;
export const MAX_VERSIONS = 10;

export const segmentDraftSchema = z.object({
  segmentName: z.string().trim().min(1).max(120),
  segmentReason: z.string().trim().min(1),
  offerReason: z.string().trim().min(1),
  extras: z.array(extraSchema),
  businessIds: z.array(z.uuid()).min(1),
  versions: z.array(versionTextSchema).min(1).max(MAX_VERSIONS),
});
export type SegmentDraft = z.infer<typeof segmentDraftSchema>;
/** All segments of a goal together, so that a stop in between never leaves half a campaign. */
export const saveCampaignSchema = z.object({ runId: z.uuid(), drafts: z.array(segmentDraftSchema).min(1).max(3) });

export const editCampaignSchema = z.object({
  extras: z.array(extraSchema).max(5).optional(),
  templates: z.array(templateSchema).optional(),
  removeBusinessIds: z.array(z.uuid()).optional(),
});
export type EditCampaign = z.infer<typeof editCampaignSchema>;

/** What a person wants to be different in the next version. */
export const regenerateSchema = z.object({ versionId: z.uuid(), prompt: z.string().trim().min(3).max(1000) });

/** What the AI gets when it writes one more version. Never a company's own details. */
export const segmentBriefSchema = z.object({
  runId: z.uuid().nullable(), goal: z.string(), segmentName: z.string(), segmentReason: z.string(), offerReason: z.string(),
  rewards: z.array(rewardSchema), kitItems: z.array(z.string()),
});
export type SegmentBrief = z.infer<typeof segmentBriefSchema>;
export const versionRequestSchema = segmentBriefSchema.extend({ base: versionTextSchema, prompt: z.string() });
export const restRequestSchema = z.object({ runId: z.uuid().nullable(), base: versionTextSchema, language: languageSchema.exclude(["en"]) });

export const newTesterSchema = z.object({
  name: z.string().trim().min(1).max(200),
  email: z.email().transform((email) => email.toLowerCase()),
  language: languageSchema,
  kind: businessKindSchema,
});

/** An answer that a person pastes in, or chooses by hand. "no_answer": they did not react at all. */
export const memberAnswerSchema = z.union([
  z.object({ text: z.string().trim().min(1).max(5000) }),
  z.object({ answer: z.enum(["interested", "not_interested", "stop", "no_answer"]) }),
]);
export type MemberAnswer = z.infer<typeof memberAnswerSchema>;
