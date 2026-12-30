import { type Audience, type AudienceClass, missingFields, noClasses, type Plan, type RequiredField } from "@testabc/shared";

/** What the choice for a goal needs to know about a company. */
export interface Company extends Record<RequiredField, string | null> {
  id: string; name: string; website: string | null; gstin: string | null;
  closed_as: string | null; opted_out_at: string | null; needs_review: boolean; latest_verdict: string | null; trust_score: number | null; created_at: string;
}
export type Wish = Pick<Plan, "reliable" | "needs">;

/** Why a company is not free for the goal, or null when it is ready. The first reason that fits wins. */
export function reasonAgainst(company: Company, wish: Wish, busy: ReadonlySet<string>): AudienceClass | null {
  if (company.closed_as === "success" && !company.opted_out_at) return "partner";
  if (company.closed_as === "declined" || company.opted_out_at) return "said_no";
  if (busy.has(company.id)) return "in_campaign";
  if (company.needs_review || company.latest_verdict === "needs_review") return "needs_review";
  if (missingFields(company).length > 0 || !company.latest_verdict) return "incomplete";
  if (wish.reliable && !["strong", "moderate"].includes(company.latest_verdict)) return "not_enough_proof";
  return wish.needs.some((field) => !company[field]) ? "does_not_fit" : null;
}

/** The companies behind each number, the best first. */
export type Who = Partial<Record<AudienceClass, string[]>>;
export interface Choice { chosen: Company[]; incomplete: Company[]; classes: Audience["classes"]; who: Who }

/** Divides a group and takes the best ones. `isFirst` marks the places that come before a better score, such as the named district. */
export function choose(companies: Company[], wish: Wish, busy: ReadonlySet<string>, count: number, isFirst: (company: Company) => boolean = () => true): Choice {
  const classes = noClasses();
  const ready: Company[] = [];
  const groups: Partial<Record<AudienceClass, Company[]>> = {};
  for (const company of companies) {
    const reason = reasonAgainst(company, wish, busy);
    if (!reason) { ready.push(company); continue; }
    classes[reason]++;
    (groups[reason] ??= []).push(company);
  }
  const best = (a: Company, b: Company) => Number(isFirst(b)) - Number(isFirst(a)) || (b.trust_score ?? 0) - (a.trust_score ?? 0) || a.name.localeCompare(b.name);
  const chosen = ready.sort(best).slice(0, count);
  classes.chosen = chosen.length;
  classes.not_needed = ready.length - chosen.length;
  Object.assign(groups, { chosen, not_needed: ready.slice(count) });
  const who = Object.fromEntries(Object.entries(groups).map(([name, list]) => [name, list.sort(best).map(({ id }) => id)])) as Who;
  return { chosen, incomplete: groups.incomplete ?? [], classes, who };
}
