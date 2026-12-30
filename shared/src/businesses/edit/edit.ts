import { z } from "zod";

const text = (max: number) => z.string().trim().max(max).nullable().transform((value) => value || null).optional();

/** What a person can correct in a company's details. Only the fields that changed are sent, and null empties one. */
export const leadEditSchema = z.object({
  name: z.string().trim().min(2).max(200).optional(),
  phone: text(60), email: z.union([z.literal("").transform(() => null), z.email().transform((email) => email.toLowerCase())]).nullable().optional(),
  website: text(300), gstin: text(20), address: text(500), district: text(60), state: text(60), registered_state: text(60),
  pincode: z.union([z.literal("").transform(() => null), z.string().trim().regex(/^[1-9]\d{5}$/, "must have 6 digits")]).nullable().optional(),
  services: z.array(z.string().trim().min(1).max(100)).max(50).optional(),
});
export type LeadEdit = z.infer<typeof leadEditSchema>;
export type EditableField = keyof LeadEdit;

/** Who gave a value last, when it does not come from a source. */
export interface FieldEdit { value: unknown; by: "staff" | "company"; at: string }
