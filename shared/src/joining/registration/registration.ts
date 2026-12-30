import { z } from "zod";
import { businessKindSchema, languageSchema } from "../../common/common";
import { emailOptionsSchema } from "../../emails/email/email";
import { placeOfPincode } from "../../places/pincode/pincode";
import { personSchema } from "../form/joinForm";

export const PARTNER_KINDS = businessKindSchema.exclude(["unknown"]);
const optionalText = (max: number) => z.string().trim().max(max).nullable().transform((text) => text || null);

export const SHIRT_SIZES = ["S", "M", "L", "XL", "XXL"] as const;

/** What a company confirms or corrects about itself. It replaces what we had, so a field left empty becomes empty. */
export const registrationFormSchema = z.object({
  companyName: z.string().trim().min(2).max(200),
  kind: PARTNER_KINDS,
  fullName: personSchema.shape.fullName,
  displayName: personSchema.shape.displayName,
  phone: personSchema.shape.phone,
  email: z.email().transform((email) => email.toLowerCase()),
  website: optionalText(300),
  gstin: optionalText(20),
  address: z.string().trim().min(5).max(500),
  state: z.string().trim().min(2).max(60),
  district: personSchema.shape.district,
  pincode: z.string().trim().regex(/^[1-9]\d{5}$/, "must have 6 digits"),
  services: z.array(z.string().trim().min(1).max(60)).min(1).max(20),
  engineers: z.number().int().min(1).max(100_000).nullable(),
  years: z.number().int().min(0).max(150).nullable(),
  areas: optionalText(300),
  /** In their own words, such as "about 40" or "500 kW". */
  projects: optionalText(100),
  capacity: optionalText(100),
  /** MNRE, DISCOM or electrical licences and the like. Never a personal ID number. */
  certificates: optionalText(300),
  referralCode: personSchema.shape.referralCode,
  /** For the joining kit. */
  shirtSize: z.enum(SHIRT_SIZES),
  language: languageSchema,
  consent: z.literal(true),
}).superRefine(({ pincode, state }, context) => {
  const place = placeOfPincode(pincode);
  if (place && place.state !== state) context.addIssue({ code: "custom", path: ["pincode"], message: `is in ${place.state}, not in ${state}` });
});
export type RegistrationForm = z.infer<typeof registrationFormSchema>;

/** The email with the link. Without a language it is the one we last wrote in. */
export const registrationEmailSchema = z.object({ language: languageSchema.nullable().default(null), note: emailOptionsSchema.shape.note });
export type RegistrationEmail = z.infer<typeof registrationEmailSchema>;
/** Finds the link in a text. Whoever has it can register the company, so it must not go to an AI. */
export const REGISTRATION_LINK = /https?:\/\/\S+\/register\/[0-9a-f-]{36}/i;
