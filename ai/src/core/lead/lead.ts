import { missingFields } from "@testabc/shared";
import { z } from "zod";

/** A saved business as the backend returns it to the AI service. */
export const leadSchema = z.object({
  id: z.string(),
  name: z.string(),
  /** 1 is the best one for a goal. Null: looked at, but not chosen. */
  rank: z.number().nullable().default(null),
  kind: z.string(),
  phone: z.string().nullable(),
  email: z.string().nullable(),
  address: z.string().nullable(),
  pincode: z.string().nullable(),
  gstin: z.string().nullable(),
  website: z.string().nullable(),
  district: z.string().nullable(),
  state: z.string().nullable(),
  services: z.array(z.string()),
  needs_review: z.boolean(),
  opted_out_at: z.string().nullable(),
  closed_as: z.string().nullable(),
  latest_verdict: z.string().nullable(),
  google_place_id: z.string().nullable(),
  business_sources: z.array(z.object({
    source_url: z.string(),
    extracted: z.object({
      phone: z.string().nullable(), district: z.string().nullable(), pincode: z.string().nullable(),
    }),
    data_sources: z.object({ name: z.string(), is_official: z.boolean() }).nullable(),
  })),
  contracts: z.array(z.object({
    source_url: z.string(), given_on: z.string().nullable(),
    data_sources: z.object({ name: z.string(), is_official: z.boolean() }).nullable(),
  })),
});
export type Lead = z.infer<typeof leadSchema>;

/** The failure list: a detail or the score is missing, and nobody has closed the company. */
export const isOnFailureList = (lead: Lead) =>
  !lead.opted_out_at && !lead.closed_as && (missingFields(lead).length > 0 || !lead.latest_verdict);
