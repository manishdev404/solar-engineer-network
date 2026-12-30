import { type ExtractedBusiness, extractedBusinessSchema, fillFromPincode, joinMetadata, mapPlaceUrl } from "@testabc/shared";
import { z } from "zod";

const texts = z.array(z.string()).nullable().transform((list) => (list ?? []).map((text) => text.trim()).filter(Boolean));
/** Some addresses have the line breaks written out, as a backslash and a letter. */
const text = z.string().nullable().transform((value) => value?.replace(/(?:\\[rn]|\s)+/g, " ").trim() || null);

/** One row of the map file. */
export const mapPlaceSchema = z.object({
  id: z.string(), name: z.string(), phones: texts, emails: texts, websites: texts, socials: texts,
  address: text, locality: text, postcode: text, category: text, confidence: z.number().nullable(), status: text, origin: text,
  lon: z.number(), lat: z.number(),
});
export type MapPlace = z.infer<typeof mapPlaceSchema>;

/** These are pages on somebody else's site, so they are not the company's own website. */
const NOT_OWN = /(^|\.)(facebook|fb|instagram|linkedin|twitter|x|youtube|youtu|wa|whatsapp|t|telegram|justdial|indiamart|tradeindia|sulekha|google|goo|bit|linktr|blogspot|wixsite|business)\.(com|me|be|in|gl|ly|ee|site|co\.in)$/i;
export function ownWebsite(websites: string[]): string | null {
  return websites.find((url) => {
    const host = URL.parse(/^https?:/i.test(url) ? url : `https://${url}`)?.hostname;
    return host && !NOT_OWN.test(host);
  }) ?? null;
}

export const last10 = (phone: string) => phone.replace(/\D/g, "").slice(-10);

/** Puts the number that we know already first, so that a second number is not taken for a contradiction. */
const knownFirst = (list: string[], isKnown: (value: string) => boolean) => [...list.filter(isKnown), ...list.filter((value) => !isKnown(value))];

/** A place of the map as one of our records. Everything the map says is kept, and nothing is added to it. */
export function placeRecord(place: MapPlace, known: { phone: string | null; email: string | null } = { phone: null, email: null }): ExtractedBusiness {
  const phones = knownFirst(place.phones, (phone) => known.phone !== null && last10(phone) === last10(known.phone));
  const emails = knownFirst(place.emails, (email) => email.toLowerCase() === known.email?.toLowerCase());
  const website = ownWebsite(place.websites);
  const pincode = /^[1-9]\d{5}$/.test(place.postcode?.replace(/\s/g, "") ?? "") ? place.postcode?.replace(/\s/g, "") ?? null : null;
  const address = place.address && [place.address, ...[place.locality, pincode].filter((part) => part && !place.address?.includes(part))].join(", ");
  const url = mapPlaceUrl(place.id, place.lat, place.lon);
  return extractedBusinessSchema.parse(fillFromPincode({
    name: place.name, kind: null, gstin: null, phone: phones.join(", ") || null, email: emails.join(", ") || null, website,
    address: address || null, district: null, state: null, registeredState: null, pincode, services: null, contract: null,
    metadata: joinMetadata(
      place.category && `Map category: ${place.category.replaceAll("_", " ")}`,
      place.status && `Map status: ${place.status.replaceAll("_", " ")}`,
      place.confidence === null ? null : `Map confidence that it exists: ${Math.round(place.confidence * 100)}%`,
      ...place.websites.filter((one) => one !== website).map((one) => `Other web page: ${one}`),
      ...place.socials.map((one) => `Social page: ${one}`),
      place.origin && `Map data given by: ${place.origin}`,
    ) || null,
    evidenceText: [`${place.name}`, place.address, place.locality, place.postcode, place.phones.join(", "), place.emails.join(", "), place.websites.join(", ")]
      .filter(Boolean).join("\n"),
    sourceUrl: url,
  }));
}
