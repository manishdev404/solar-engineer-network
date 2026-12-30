import { findDistrict, STATES } from "@testabc/shared";
import { choose, type Company } from "../classify/classify";
import { busyCompanies, companiesIn } from "../companies/companies";

const MAX_SUGGESTIONS = 4;
/** Small numbers, so that a suggested goal is answered from our own database and is quick to read. */
const MAX_COUNT = 3;

/** Goals that our own database can answer now: the places with the most free and ready companies first. */
export function suggestGoals(companies: Company[], busy: ReadonlySet<string>): string[] {
  const { chosen } = choose(companies, { reliable: false, needs: [] }, busy, Number.MAX_SAFE_INTEGER);
  const ready = new Map<string, number>();
  for (const { district, state } of chosen) {
    const known = STATES.find((one) => one === state);
    // A place that the plan would not understand is not suggested.
    const name = known && district ? findDistrict(known, district) : null;
    if (name) ready.set(`${name}, ${known}`, (ready.get(`${name}, ${known}`) ?? 0) + 1);
  }
  return [...ready].sort(([a, m], [b, n]) => n - m || a.localeCompare(b)).slice(0, MAX_SUGGESTIONS)
    .map(([place, count]) => `Find ${Math.min(count, MAX_COUNT)} solar ${count === 1 ? "company" : "companies"} in ${place}`);
}

export async function goalSuggestions(): Promise<string[]> {
  const [companies, busy] = await Promise.all([Promise.all(STATES.map((state) => companiesIn(state, []))), busyCompanies()]);
  return suggestGoals(companies.flat(), busy);
}
