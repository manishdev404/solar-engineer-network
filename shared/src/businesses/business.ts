import { z } from "zod";
import { businessKindSchema, httpUrlSchema } from "../common/common";
import { contractSchema } from "./contract/contract";

export const extractedBusinessSchema = z.object({
  name: z.string().trim().min(1),
  kind: businessKindSchema.nullable(),
  gstin: z.string().nullable(),
  phone: z.string().nullable(),
  email: z.string().nullable(),
  website: z.string().nullable(),
  address: z.string().nullable(),
  district: z.string().nullable(),
  state: z.string().nullable(),
  registeredState: z.string().nullable(),
  pincode: z.string().nullable(),
  services: z.array(z.string()).nullable(),
  /** Everything else the source says about the business, one "Label: value" on each line. */
  metadata: z.string().nullable(),
  /** What the entry of a government list is about. Null for a website or a map place. */
  contract: contractSchema.nullable(),
  evidenceText: z.string().trim().min(1),
  sourceUrl: httpUrlSchema,
});
export type ExtractedBusiness = z.infer<typeof extractedBusinessSchema>;

export const saveLeadSchema = z.object({
  runId: z.uuid(),
  dataSourceId: z.uuid().nullable(),
  googlePlaceId: z.string().nullable(),
  business: extractedBusinessSchema,
});
export type SaveLead = z.infer<typeof saveLeadSchema>;

/** What the map, its own website or another page adds to a company we already have. */
export const leadDetailsSchema = saveLeadSchema.omit({ dataSourceId: true });
export type LeadDetails = z.infer<typeof leadDetailsSchema>;
