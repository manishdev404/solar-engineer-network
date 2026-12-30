import { listDistricts, listStates } from "@devzoy/indian-pincode";
import { findPincode } from "../match";
import { fillFromPincode, isSameDistrict, officialDistricts, placeOfPincode, titleCase } from "../pincode/pincode";
import { STATES, stateNames } from "../places";

type Place = { address: string | null; district: string | null; state: string | null; pincode: string | null };

/** Every state and territory, because a list of one state often has firms from other ones. */
const ALL_STATES = listStates().map(titleCase);
const letters = (text: string) => text.toLowerCase().replace(/[^\p{L}]+/gu, " ").trim();
const namesOf = (state: string): readonly string[] => {
  const known = STATES.find((name) => name === state);
  return known ? stateNames(known) : [state];
};

/** The official name of a state. Null for "Unknown", "All India" and anything else that is not one. */
export function realState(text: string | null): string | null {
  const clean = letters(text ?? "").replace(/ state$/, "");
  return ALL_STATES.find((state) => namesOf(state).some((name) => letters(name) === clean)) ?? null;
}

/** Only the end of an address names its state. "Delhi Road, Meerut" is not in Delhi. */
function stateAtEnd(address: string | null): string | null {
  const end = letters(address ?? "").replace(/( india| state)+$/, "");
  return ALL_STATES.find((state) => ` ${end}`.endsWith(` ${letters(state)}`)) ?? null;
}

/** Big cities that lists write in the place of a district. */
const CITY_STATES: Record<string, string> = { secunderabad: "Telangana" };

const isDistrictOf = (district: string, state: string) =>
  (officialDistricts(state) ?? listDistricts(state.toUpperCase())).some((name) => isSameDistrict(name, district));

/** Some names, such as Aurangabad, are in two states. Those prove nothing. */
function stateOfDistrict(district: string | null): string | null {
  const name = district?.trim();
  if (!name) return null;
  const states = ALL_STATES.filter((state) => isDistrictOf(name, state));
  return states.length === 1 ? states[0] ?? null : CITY_STATES[name.toLowerCase()] ?? null;
}

/**
 * Fills in the state, district and PIN code that the entry itself proves: by its state, its PIN code, the end of its
 * address or its district, in this order. What nothing proves stays null.
 */
export function provenPlace<T extends Place>(record: T): T {
  const pincode = findPincode(record);
  const stated = realState(record.state) ?? (pincode && placeOfPincode(pincode)?.state) ?? stateAtEnd(record.address);
  const state = stated || stateOfDistrict(record.district);
  const filled = fillFromPincode({ ...record, pincode, state: state ?? null });
  if (!filled.district || !state || isDistrictOf(filled.district, state)) return filled;
  // A town in the district column, such as Secunderabad, would hide the company from the district filter.
  return { ...filled, district: fillFromPincode({ ...filled, district: null }).district ?? filled.district };
}
