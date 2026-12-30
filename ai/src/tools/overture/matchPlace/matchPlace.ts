import { placeOfPincode } from "@testabc/shared";
import type { Lead } from "../../../core/lead/lead";
import { sameName } from "../../../core/sameName/sameName";
import { squash } from "../../../core/util/util";
import { compareNames, companyKey } from "../companyName/companyName";
import { last10, type MapPlace, ownWebsite } from "../placeRecord/placeRecord";

export type Known = Pick<Lead, "name" | "phone" | "email" | "website" | "address" | "district" | "pincode">;
export interface Match { place: MapPlace; because: string }

/** A call centre number stands at hundreds of shops, so it says nothing about one company. */
const MAX_NAMES_PER_CONTACT = 5;

export const hostOf = (url: string | null) => (url ? URL.parse(/^https?:/i.test(url) ? url : `https://${url}`)?.hostname.replace(/^www\./, "").toLowerCase() ?? null : null);

const CONTACTS = {
  "the same phone number": { ofLead: (lead: Known) => (lead.phone ? last10(lead.phone) : null), ofPlace: (place: MapPlace) => place.phones.map(last10) },
  "the same email": { ofLead: (lead: Known) => lead.email?.toLowerCase() ?? null, ofPlace: (place: MapPlace) => place.emails.map((email) => email.toLowerCase()) },
  "the same website": {
    ofLead: (lead: Known) => hostOf(lead.website && ownWebsite([lead.website])),
    ofPlace: (place: MapPlace) => place.websites.map(hostOf),
  },
};

/** The place with the most details wins, and then the one the map is most sure about. */
const filled = (place: MapPlace) => [place.phones, place.emails, place.websites].filter((list) => list.length > 0).length
  + (place.address ? 1 : 0) + (place.postcode ? 1 : 0) + (place.confidence ?? 0);
const best = (places: MapPlace[]) => [...places].sort((a, b) => filled(b) - filled(a))[0];

/** Two places with this name can be two companies. Nothing is guessed then. */
const onlyOne = (places: MapPlace[]) => (places.length === 1 ? places[0] : undefined);

const similar = (a: string, b: string) => compareNames(a, b) !== "other" || sameName(a, b) || sameName(b, a);

/** The same phone, email or website proves it, if the name fits as well. A second firm of the same owner has the same phone. */
export function matchByContact(lead: Known, places: MapPlace[]): Match | null {
  for (const [because, { ofLead, ofPlace }] of Object.entries(CONTACTS)) {
    const contact = ofLead(lead);
    if (!contact) continue;
    const shared = places.filter((place) => ofPlace(place).includes(contact));
    if (new Set(shared.map((place) => companyKey(place.name))).size > MAX_NAMES_PER_CONTACT) continue;
    const place = best(shared.filter((one) => similar(lead.name, one.name)));
    if (place) return { place, because };
  }
  return null;
}

function samePlace(lead: Known, place: MapPlace): "pincode" | "town" | null {
  const pin = place.postcode?.replace(/\s/g, "") ?? "";
  // Many shops in one city have the same name, so another PIN code counts as another company.
  if (lead.pincode && pin) return lead.pincode === pin ? "pincode" : null;
  const inDistrict = lead.district && placeOfPincode(pin)?.districts.some((district) => squash(district) === squash(lead.district ?? ""));
  const town = squash(place.locality ?? "");
  const inTown = town.length >= 4 && squash(`${lead.address ?? ""} ${lead.district ?? ""}`).includes(town);
  return inDistrict || inTown ? "town" : null;
}

/** Without a shared contact, the whole name must be the same and the place must fit. `places` have a name like it. */
export function matchByName(lead: Known, places: MapPlace[]): Match | null {
  const named = places.filter((place) => compareNames(lead.name, place.name) === "same");
  const here = best(named.filter((place) => samePlace(lead, place) === "pincode")) ?? onlyOne(named.filter((place) => samePlace(lead, place)));
  if (here) return { place: here, because: "the same name and place" };
  const branch = best(places.filter((place) => compareNames(lead.name, place.name) === "start" && samePlace(lead, place) === "pincode"));
  if (branch) return { place: branch, because: "a name that starts the same and the same PIN code" };
  // The list gave no place at all. Then the name must be the only one of its kind in the state.
  const noPlace = !lead.pincode && !lead.district && !lead.address;
  return noPlace && named.length === 1 && named[0] ? { place: named[0], because: "the only company with this name in the state" } : null;
}
