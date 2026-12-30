import { z } from "zod";
import { languageSchema } from "../common/common";

export const metricsRowSchema = z.object({
  sent: z.number(), opened: z.number(), joined: z.number(),
  ignored: z.number(), optedOut: z.number(),
});
export type MetricsRow = z.infer<typeof metricsRowSchema>;

export const campaignMetricsSchema = z.object({
  segment: z.string(),
  /** The main reason to join that the chosen email gave. */
  angle: z.string().default(""),
  offer: z.string(),
  total: metricsRowSchema,
  byLanguage: z.partialRecord(languageSchema, metricsRowSchema),
});
export type CampaignMetrics = z.infer<typeof campaignMetricsSchema>;

export const suggestionSchema = z.object({
  number: z.string(),
  change: z.string(),
  howWeWillKnow: z.string(),
  signal: z.string(),
});
export type Suggestion = z.infer<typeof suggestionSchema>;

const SMALL_SAMPLE = 30;
/** Code sets the label, so a small sample can never be presented as solid. */
export const signalFor = (sent: number) =>
  sent < SMALL_SAMPLE ? "early signal, small sample" : "based on 30 or more people";
