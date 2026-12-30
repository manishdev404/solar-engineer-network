import { z } from "zod";

export const LANGUAGES = ["en", "te", "mr", "hi"] as const;
export const languageSchema = z.enum(LANGUAGES);
export type Language = z.infer<typeof languageSchema>;

export const businessKindSchema = z.enum(["company", "contractor", "agency", "unknown"]);

/** Links are opened by staff, so javascript: and similar must never get in. */
export const httpUrlSchema = z.string().refine((value) => {
  try {
    return ["http:", "https:"].includes(new URL(value).protocol);
  } catch {
    return false;
  }
}, "must be an http or https link");
