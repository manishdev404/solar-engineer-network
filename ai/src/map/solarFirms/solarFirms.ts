import { type ExtractedBusiness, matchDistrict, placeOfPincode } from "@testabc/shared";
import { type MapPlace, placeRecord } from "../../tools/overture/placeRecord/placeRecord";

/** A "Solar School" is on the map too. The categories of the map are often wrong, so only the clearest ones count. */
const OTHER_TRADE = /school|college|university|coaching|specialty_foods|real_estate|marketing_agency/i;
const NOT_A_FIRM = /institut|training|school|academy|college|caf[eé]|restaurant|delights|hospital|cleaning|development (corporation|organisation|agency)/i;
const SOLAR = /solar|photovolt|renewable/i;
const SHOP = /batter|inverter|\bups\b/i;

/** Its name, email or website must say solar, or the map calls it a solar installer and it does not only sell batteries. */
export function isSolarFirm(place: MapPlace): boolean {
  if (OTHER_TRADE.test(place.category ?? "") || NOT_A_FIRM.test(place.name)) return false;
  return SOLAR.test([place.name, ...place.emails, ...place.websites].join(" ")) || (place.category === "solar_installation" && !SHOP.test(place.name));
}

export const contactsOf = (place: MapPlace) => [place.emails, place.phones, place.websites].filter((list) => list.length > 0).length;

export interface SolarFirm { place: MapPlace; record: ExtractedBusiness }

/** Some PIN codes cover several districts. Then the company may be here, but nothing proves it. */
const mayBeIn = (pincode: string | null, districts: string[]) =>
  pincode !== null && (placeOfPincode(pincode)?.districts.some((name) => districts.includes(name)) ?? false);

/**
 * The solar companies of these districts, the ones with the most contact details first.
 * The district stays null when the PIN code covers more than one and the address does not say which.
 */
export function solarFirms(places: MapPlace[], state: string, districts: string[]): SolarFirm[] {
  return places.filter(isSolarFirm).flatMap((place) => {
    const record = placeRecord(place);
    // The file is a box around the state, so it has places of the neighbours too.
    if (record.state && record.state !== state) return [];
    // The town stands beside the address in the map, and often says more about the district than the street.
    const district = matchDistrict({ district: record.district, address: [place.address, place.locality].filter(Boolean).join(", ") }, districts);
    return district || (!record.district && mayBeIn(record.pincode, districts)) ? [{ place, record: { ...record, district, state } }] : [];
  }).sort((a, b) => contactsOf(b.place) - contactsOf(a.place) || (b.place.confidence ?? 0) - (a.place.confidence ?? 0));
}
