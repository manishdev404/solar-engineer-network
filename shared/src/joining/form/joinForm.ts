import { z } from "zod";

/** What we ask about the person who registers. */
export const personSchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  displayName: z
    .string().trim().min(2).max(40)
    // The display name is public, so a phone number typed there would leak.
    .refine((name) => (name.match(/\d/g)?.length ?? 0) < 6, "must not contain a phone number"),
  phone: z.string().trim().min(10).max(16),
  district: z.string().trim().min(2).max(60),
  referralCode: z.string().trim().toLowerCase().max(20).nullable().default(null).transform((code) => code || null),
});
