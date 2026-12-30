import { z } from "zod";

export const ratingQuestionSchema = z.object({
  name: z.string().min(1), district: z.string().nullable(), state: z.string().nullable(), pincode: z.string().nullable(),
});
export type RatingQuestion = z.infer<typeof ratingQuestionSchema>;

/** Customer reviews from Google. They are shown and never stored, because Google allows us to keep only the place ID. */
export const ratingSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("no_key") }),
  z.object({ status: z.literal("not_found") }),
  z.object({ status: z.literal("found"), placeId: z.string(), rating: z.number().min(0).max(5).nullable(), reviews: z.number().int().min(0), url: z.url({ protocol: /^https$/ }) }),
]);
export type Rating = z.infer<typeof ratingSchema>;
