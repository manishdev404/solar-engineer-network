import { getDetails, listDistricts } from "@devzoy/indian-pincode";
import { DISTRICTS, districtNames, STATES } from "../places";

export const titleCase = (name: string) =>
  name.toLowerCase().replace(/(^|[\s(.-])\p{L}/gu, (letter) => letter.toUpperCase()).replace(/ And /g, " and ");

/** Our own list has the current official names, but only for the states we support. */
export const officialDistricts = (state: string) => {
  const known = STATES.find((name) => name === state);
  return known && DISTRICTS[known];
};

/** India Post writes some districts differently, so compare every known spelling. */
export const isSameDistrict = (district: string, postName: string) =>
  districtNames(district).some((name) => name.toUpperCase() === postName.toUpperCase());

/** The state of a PIN code and its districts there, from the India Post list. Null when it is not listed. */
export function placeOfPincode(pincode: string): { state: string; districts: string[] } | null {
  const found = getDetails(pincode);
  if (!found?.state) return null;
  const state = titleCase(found.state);
  const inState = listDistricts(found.state);
  return {
    state,
    districts: found.districts.filter((name) => inState.includes(name))
      .map((name) => officialDistricts(state)?.find((district) => isSameDistrict(district, name)) ?? titleCase(name)),
  };
}

/** Fills in the state and district that a PIN code proves. With several districts it is not proof, so it stays empty. */
export function fillFromPincode<T extends { state: string | null; district: string | null; pincode: string | null }>(record: T): T {
  if (!record.pincode || (record.state && record.district)) return record;
  const place = placeOfPincode(record.pincode);
  if (!place || (record.state && record.state !== place.state)) return record;
  const only = place.districts.length === 1 ? place.districts[0] ?? null : null;
  return { ...record, state: place.state, district: record.district ?? only };
}
