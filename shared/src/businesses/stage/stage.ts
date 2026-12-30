import { z } from "zod";

/** A lead needs all of these before it is complete. Website, GSTIN and the rest are welcome, but many small firms have none. */
export const REQUIRED_FIELDS = ["phone", "email", "address", "district", "state", "pincode"] as const;
export type RequiredField = (typeof REQUIRED_FIELDS)[number];

/** The failure list: something is missing that no source gave, or everything is there but it has no score. */
export const FAILURE_STAGES = ["incomplete", "data_extracted"] as const;
/** The leads page: complete and scored, in the order in which a lead moves. */
export const LEAD_STAGES = [
  "needs_review", "ready", "email_draft", "email_approved", "email_sent", "replied", "closed_success", "closed_declined",
] as const;
export const STAGES = [...FAILURE_STAGES, ...LEAD_STAGES] as const;
export type LeadStage = (typeof LEAD_STAGES)[number];
export type Stage = (typeof STAGES)[number];
export const STAGE_LABELS: Record<Stage, string> = {
  incomplete: "Data missing", data_extracted: "Not scored", needs_review: "Needs review", ready: "Ready to contact",
  email_draft: "Email to check", email_approved: "Email approved", email_sent: "Contacted", replied: "Replied",
  closed_success: "Our partner", closed_declined: "Declined",
};

type Fields = Record<RequiredField, string | null>;
export const missingFields = (lead: Fields): RequiredField[] => REQUIRED_FIELDS.filter((field) => !lead[field]);

/** Code decides where a lead stands. The backend has the same rules as database filters in stageClause. */
export function stageOf(lead: Fields & {
  latest_verdict: string | null; emailed_at: string | null; closed_as: string | null; opted_out_at: string | null;
  responded_at: string | null; needs_review: boolean; email_step: string | null;
}): Stage {
  if (lead.opted_out_at || lead.closed_as === "declined") return "closed_declined";
  if (lead.closed_as === "success") return "closed_success";
  if (lead.emailed_at) return lead.responded_at ? "replied" : "email_sent";
  if (missingFields(lead).length > 0) return "incomplete";
  if (!lead.latest_verdict) return "data_extracted";
  if (lead.needs_review) return "needs_review";
  return lead.email_step === "approved" ? "email_approved" : lead.email_step ? "email_draft" : "ready";
}

/** What a person can do with a lead by hand. "Contacted" is not here: only a real sending sets it. "reviewed": the data was checked and is correct. */
export const moveLeadSchema = z.object({ to: z.enum(["reviewed", "closed_success", "closed_declined", "reopen"]) });
export type LeadMove = z.infer<typeof moveLeadSchema>["to"];

/** The place on the leads page and the failure list. An empty value means "all". */
export const placeFilterSchema = z.object({
  // Letters only, because this value becomes part of a PostgREST filter.
  state: z.string().max(60).regex(/^[A-Za-z ]+$/).optional(),
  district: z.string().max(60).optional(),
  pincode: z.string().regex(/^[1-9]\d{5}$/).optional(),
});
export type PlaceFilter = z.infer<typeof placeFilterSchema>;

/** How many leads one batch completes. Each one costs AI calls. */
export const BATCH_SIZES = [10, 25, 50] as const;
/** The other fields are the filters of the failure list, so that only the companies that a person sees are looked up again. */
export const completeBatchSchema = placeFilterSchema.extend({
  size: z.number().int().min(1).max(50), datasetId: z.uuid().optional(), runId: z.uuid().optional(), search: z.string().max(100).optional(),
});

/** Kept with the run, so that it can be continued. Its leads are in run_leads. */
export const completeJobSchema = z.object({ completeLeads: z.literal(true) });
export type CompleteJob = z.infer<typeof completeJobSchema>;
