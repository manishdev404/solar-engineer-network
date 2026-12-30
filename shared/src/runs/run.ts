import { z } from "zod";
import { planSchema } from "../plan/plan";

export const runStepSchema = z.object({
  node: z.string().min(1),
  tool: z.string().nullable(),
  status: z.enum(["started", "ok", "skipped", "failed"]),
  summary: z.string().min(1),
  detail: z.record(z.string(), z.unknown()),
  model: z.string().nullable(),
  tokensIn: z.number().int().min(0),
  tokensOut: z.number().int().min(0),
  costUsd: z.number().min(0),
  durationMs: z.number().int().min(0).nullable(),
});
export type RunStep = z.infer<typeof runStepSchema>;

export const runUpdateSchema = z.object({
  status: z.enum(["running", "completed", "failed"]).optional(),
  plan: planSchema.optional(),
  error: z.string().max(2000).nullable().optional(),
});
export type RunUpdate = z.infer<typeof runUpdateSchema>;
