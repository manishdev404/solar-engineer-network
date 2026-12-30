import type { DatasetFilter } from "../datasets/dataset";
import { DISTRICTS, districtNames, pinIsElsewhere, STATES, stateNames } from "./places";

type Place = { address: string | null; district: string | null; state: string | null; pincode: string | null };

/** Spaces around every word, so "Pune" never matches inside another word. */
const words = (text: string | null) => ` ${(text ?? "").toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim()} `;
const mentions = (text: string | null, names: string[]) => names.some((name) => words(text).includes(words(name)));

/** Uses the district column, or a district written in the address. Never a guess. */
export function matchDistrict(place: Pick<Place, "address" | "district">, districts: string[]): string | null {
  const find = (text: string | null) => districts.find((district) => mentions(text, districtNames(district))) ?? null;
  return place.district ? find(place.district) : find(place.address);
}

/** The pincode column, or the only 6-digit number in the address. */
export function findPincode(place: Pick<Place, "address" | "pincode">): string | null {
  const own = place.pincode?.replace(/\s/g, "");
  if (own) return own;
  const inAddress = new Set((place.address ?? "").match(/(?<!\d)[1-9]\d{2}\s?\d{3}(?!\d)/g)?.map((pin) => pin.replace(/\s/g, "")));
  return inAddress.size === 1 ? [...inAddress][0] ?? null : null;
}

export type FilterResult<T> = { keep: T } | { keep: null; why: "other state" | "other district" | "no district given" | "other pincode" | "no pincode given" };

/** Decides if a record belongs to the chosen place, and fills in what the match proved. */
export function applyFilter<T extends Place>(record: T, filter: DatasetFilter): FilterResult<T> {
  if (record.state && !mentions(record.state, stateNames(filter.state))) return { keep: null, why: "other state" };
  const pincode = findPincode(record);
  if (!record.state && pinIsElsewhere(pincode, filter.state)) return { keep: null, why: "other state" };
  let district = record.district;
  if (filter.district) {
    const matched = matchDistrict(record, [filter.district]);
    if (!matched) return { keep: null, why: record.district || record.address ? "other district" : "no district given" };
    district = matched;
  }
  if (filter.pincode && pincode !== filter.pincode) {
    return { keep: null, why: pincode ? "other pincode" : "no pincode given" };
  }
  return { keep: { ...record, state: filter.state, district, pincode } };
}

/** For a run without a filter: keeps every record, and fills in only what its own address states. */
export function fillPlace<T extends Place>(record: T): T {
  const state = STATES.find((name) => mentions(record.state, stateNames(name)));
  const named = state && !record.district ? DISTRICTS[state].filter((name) => mentions(record.address, districtNames(name))) : [];
  return { ...record, district: record.district ?? (named.length === 1 ? named[0] ?? null : null), pincode: findPincode(record) };
}
