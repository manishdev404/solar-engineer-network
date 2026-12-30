import { z } from "zod";
import { STATES } from "../../places/places";
import { extractedBusinessSchema } from "../business";

/** The solar companies of one district, or of one PIN code in it. A whole state is too much for one look. */
export const mapSearchSchema = z.object({
  state: z.enum(STATES),
  district: z.string().trim().min(1).max(100),
  pincode: z.string().regex(/^[1-9]\d{5}$/).nullable(),
});
export type MapSearch = z.infer<typeof mapSearchSchema>;

/** The biggest district has fewer than 300. */
export const MAX_MAP_SAVE = 500;
export const saveFromMapSchema = mapSearchSchema.extend({ placeIds: z.array(z.string().min(1).max(100)).min(1).max(MAX_MAP_SAVE) });
export type SaveFromMap = z.infer<typeof saveFromMapSchema>;

/** Kept with the run, so that it can be continued. Only the choice is kept: the companies themselves come from the map. */
export const mapJobSchema = z.object({ mapPlaces: saveFromMapSchema });
export type MapJob = z.infer<typeof mapJobSchema>;

export const mapFirmSchema = z.object({ placeId: z.string(), business: extractedBusinessSchema });
export type MapFirm = z.infer<typeof mapFirmSchema>;

/** `ready` is false while the map of the state is still being downloaded. */
export const mapAnswerSchema = z.discriminatedUnion("ready", [
  z.object({ ready: z.literal(false) }),
  z.object({ ready: z.literal(true), firms: z.array(mapFirmSchema) }),
]);
export type MapAnswer = z.infer<typeof mapAnswerSchema>;

/** One of our companies that this place of the map belongs to, or may belong to. */
export interface KnownFirm {
  id: string; name: string;
  /** "map" is the same place, saved before. With the same phone or email it can still be another company. */
  by: "map" | "phone" | "email";
}
export type MapSearchResult = { ready: false } | { ready: true; firms: (MapFirm & { known: KnownFirm | null })[] };
