import { z } from "zod";
import { loadEnv } from "../../core/env/env";

const FIELDS = ["id", "displayName", "formattedAddress", "websiteUri", "businessStatus"];
/** Google asks more for these, so only the rating of one company asks for them. */
export const RATING_FIELDS = ["rating", "userRatingCount", "googleMapsUri"];

const answerSchema = z.object({
  places: z.array(z.object({
    id: z.string(),
    displayName: z.object({ text: z.string() }).optional(),
    formattedAddress: z.string().optional(),
    websiteUri: z.string().optional(),
    businessStatus: z.string().optional(),
    rating: z.number().optional(),
    userRatingCount: z.number().optional(),
    googleMapsUri: z.string().optional(),
  })).default([]),
});
/** Only `id` may be saved. The rest is Google's and is used in memory only. */
export type Place = z.infer<typeof answerSchema>["places"][number];

export const placesReady = () => Boolean(loadEnv().GOOGLE_PLACES_API_KEY);

export async function searchPlaces(query: string, extraFields: string[] = []): Promise<Place[]> {
  const response = await fetch("https://places.googleapis.com/v1/places:searchText", {
    method: "POST",
    headers: {
      "content-type": "application/json", "x-goog-fieldmask": [...FIELDS, ...extraFields].map((field) => `places.${field}`).join(","),
      "x-goog-api-key": loadEnv().GOOGLE_PLACES_API_KEY ?? "",
    },
    body: JSON.stringify({ textQuery: query, regionCode: "IN" }),
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error(`Google Places replied ${response.status}`);
  return answerSchema.parse(await response.json()).places.filter((p) => p.businessStatus !== "CLOSED_PERMANENTLY");
}

export const mapsUrl = (placeId: string) =>
  `https://www.google.com/maps/place/?q=place_id:${encodeURIComponent(placeId)}`;
