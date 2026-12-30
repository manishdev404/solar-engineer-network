import { isSameDistrict, officialDistricts, placeOfPincode, titleCase } from "@testabc/shared";
import { getPincodes, listDistricts, listStates } from "@devzoy/indian-pincode";

/** An empty string means "all". */
export interface Place { state: string; district: string; pincode: string }

/** All 36 states and union territories. */
export const ALL_STATES: readonly string[] = listStates().map(titleCase);

export const districtsOf = (state: string): readonly string[] => officialDistricts(state) ?? listDistricts(state).map(titleCase);

/** Empty for a few districts so new that India Post does not list them yet. */
export function pincodesOf(state: string, district: string): string[] {
  const names = listDistricts(state).filter((name) => isSameDistrict(district, name));
  return [...new Set(names.flatMap((name) => getPincodes({ state, district: name })))].sort();
}

export const findPlace = placeOfPincode;

/** A half-typed PIN code must not filter anything yet. */
export const completePincode = (pincode: string) => (/^[1-9]\d{5}$/.test(pincode) ? pincode : "");
