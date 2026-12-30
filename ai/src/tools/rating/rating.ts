import type { Rating, RatingQuestion } from "@testabc/shared";
import { findPlace } from "../findPlace/findPlace";
import { mapsUrl, placesReady, RATING_FIELDS } from "../places/places";

/** What customers say on Google Maps, asked from the official Places API. Google lets us show it, but not keep it: only the place ID may be saved. */
export async function findRating(company: RatingQuestion): Promise<Rating> {
  if (!placesReady()) return { status: "no_key" };
  const place = await findPlace(company, RATING_FIELDS);
  if (!place) return { status: "not_found" };
  return { status: "found", placeId: place.id, rating: place.rating ?? null, reviews: place.userRatingCount ?? 0, url: place.googleMapsUri ?? mapsUrl(place.id) };
}
