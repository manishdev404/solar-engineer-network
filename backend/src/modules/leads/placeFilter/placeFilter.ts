import { DISTRICTS, districtNames, STATES, stateNames } from "@testabc/shared";
import { normalizePlace } from "../normalize/normalize";

const stored = (names: string[]) => [...new Set(names.map(normalizePlace).filter((name) => name !== null))];
const list = (names: string[]) => `(${stored(names).map((name) => `"${name}"`).join(",")})`;

/** Every way these districts may be stored, so a list that says "Ahmednagar" is found under Ahilyanagar. */
export const districtSpellings = (districts: string[]): string[] => stored(districts.flatMap(districtNames));

/** A PostgREST "or" filter. A business with no state still counts when its district is in the state. */
export function stateClause(state: string): string {
  const known = STATES.find((name) => name.toLowerCase() === state.trim().toLowerCase());
  if (!known) return `state.in.${list([state])}`;
  return `state.in.${list(stateNames(known))},and(state.is.null,district.in.${list(DISTRICTS[known].flatMap(districtNames))})`;
}
