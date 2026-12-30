import type { Lead } from "../../core/lead/lead";
import { sameName } from "../../core/sameName/sameName";
import { squash } from "../../core/util/util";
import { type Place, searchPlaces } from "../places/places";

/** The business on the map: it must have the same name and be in the same district or PIN code. */
export async function findPlace(lead: Pick<Lead, "name" | "district" | "state" | "pincode">, extraFields: string[] = []): Promise<Place | null> {
  const { name, district, state, pincode } = lead;
  const here = [district, pincode].flatMap((place) => (place ? [squash(place)] : []));
  if (here.length === 0) return null;
  const places = await searchPlaces([name, district, state, pincode].filter(Boolean).join(", "), extraFields);
  return places.find((place) =>
    sameName(name, place.displayName?.text ?? "") && here.some((one) => squash(place.formattedAddress ?? "").includes(one))) ?? null;
}
