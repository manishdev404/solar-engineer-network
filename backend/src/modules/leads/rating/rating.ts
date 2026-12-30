import { type Rating, ratingSchema } from "@testabc/shared";
import { callAi } from "../../../core/aiClient/aiClient";
import { db, maybe } from "../../../core/db/db";
import { AppError } from "../../../core/errors/errors";

const TIMEOUT_MS = 30_000;

/** Asks Google each time, because the rating itself may not be stored. Only the place ID is kept. */
export async function readRating(id: string): Promise<Rating> {
  const lead = await maybe(db().from("businesses").select("name, district, state, pincode, google_place_id").eq("id", id).eq("is_test", false).maybeSingle());
  if (!lead) throw new AppError(404, "NOT_FOUND", "Business not found.");
  const { google_place_id: known, ...question } = lead;
  const rating = ratingSchema.parse(await callAi("/places/rating", question, TIMEOUT_MS));
  if (rating.status === "found" && !known) await maybe(db().from("businesses").update({ google_place_id: rating.placeId }).eq("id", id));
  return rating;
}
