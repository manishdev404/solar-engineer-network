import { type Audience, goalSourcesSchema, type GoalSources, hasSources, type Known, type Plan, planSchema } from "@testabc/shared";
import { db, maybe, must } from "../../../core/db/db";
import { AppError } from "../../../core/errors/errors";
import { districtSpellings } from "../../leads/placeFilter/placeFilter";
import { type Choice, choose, type Company, type Who } from "../classify/classify";
import { busyCompanies, companiesIn, companiesOf } from "../companies/companies";
import { sourceNames } from "../sources/sources";

/** Companies that only miss some data are looked up again first, because they are found already. */
const TO_COMPLETE_PER_MISSING = 3;

interface Goal { plan: Plan; sources: GoalSources }
export interface Result extends Choice { audience: Audience }

async function readGoal(runId: string): Promise<Goal> {
  const run = await must(db().from("runs").select("plan, sources").eq("id", runId).single());
  const plan = planSchema.safeParse(run.plan);
  if (!plan.success) throw new AppError(409, "NO_PLAN", "This goal has no plan yet.");
  return { plan: plan.data, sources: goalSourcesSchema.parse(run.sources ?? {}) };
}

async function placeOf({ plan, sources }: Goal, usedNearby: boolean): Promise<string> {
  const districts = [...plan.districts, ...(usedNearby ? plan.nearby : [])];
  const place = [districts.join(", "), plan.state].filter(Boolean).join(", ");
  return hasSources(sources) ? [await sourceNames(sources), place].filter(Boolean).join(" · ") : place;
}

/** Only the chosen companies of a place, when the goal names one too. */
function insidePlace(companies: Company[], state: string | null, districts: string[]): Company[] {
  const names = districtSpellings(districts);
  return companies.filter((company) => (names.length > 0 ? names.includes(company.district ?? "") : !state || company.state === state));
}

/** Divides the companies of a goal. The neighbours of a district are used only when the district itself has too few. */
async function divide(goal: Goal): Promise<Result> {
  const { plan, sources } = goal;
  const busy = await busyCompanies();
  const { state } = plan;
  let within: (districts: string[]) => Company[] | Promise<Company[]>;
  if (hasSources(sources)) {
    const listed = await companiesOf(sources);
    within = (districts) => insidePlace(listed, state, districts);
  } else {
    if (!state) throw new AppError(409, "NO_PLACE", "This goal names no place.");
    within = (districts) => companiesIn(state, districts);
  }
  const near = await within(plan.districts);
  const first = choose(near, plan, busy, plan.count);
  if (first.chosen.length >= plan.count || plan.districts.length === 0 || plan.nearby.length === 0) return withAudience(goal, near, first, false);
  const companies = await within([...plan.districts, ...plan.nearby]);
  const named = districtSpellings(plan.districts);
  return withAudience(goal, companies, choose(companies, plan, busy, plan.count, ({ district }) => named.includes(district ?? "")), true);
}

const withAudience = async (goal: Goal, companies: Company[], choice: Choice, usedNearby: boolean): Promise<Result> => ({
  ...choice,
  audience: { total: companies.length, classes: choice.classes, asked: goal.plan.allReady ? null : goal.plan.count, place: await placeOf(goal, usedNearby), usedNearby },
});

/** Keeps the order of the best ones with the run, so that the page, the campaign and the log always mean the same companies. */
async function saveChoice(runId: string, { chosen, audience, who }: Result, others: Company[]): Promise<void> {
  await maybe(db().from("run_leads").update({ rank: null }).eq("run_id", runId).not("rank", "is", null));
  const rows = [...chosen.map(({ id }, i) => ({ run_id: runId, business_id: id, rank: i + 1 as number | null })), ...others.map(({ id }) => ({ run_id: runId, business_id: id, rank: null }))];
  if (rows.length > 0) await maybe(db().from("run_leads").upsert(rows, { onConflict: "run_id,business_id" }));
  await maybe(db().from("runs").update({ audience: { ...audience, who } }).eq("id", runId));
}

/** The first look of a goal: what we have already. Nothing is fetched, and no AI is asked. */
export async function findKnown(runId: string): Promise<Known> {
  const goal = await readGoal(runId);
  const result = await divide(goal);
  const missing = goal.plan.count - result.chosen.length;
  const toComplete = goal.plan.fromChosen || missing <= 0 ? [] : result.incomplete.slice(0, missing * TO_COMPLETE_PER_MISSING);
  await saveChoice(runId, result, toComplete);
  return { ready: result.chosen.length, asked: goal.plan.count, readyIds: result.chosen.map(({ id }) => id), place: result.audience.place };
}

/** The last look, after everything was fetched and checked. */
export async function pickBest(runId: string): Promise<{ picked: number; audience: Audience }> {
  const result = await divide(await readGoal(runId));
  await saveChoice(runId, result, []);
  return { picked: result.chosen.length, audience: result.audience };
}

/** Who is behind each number today. Nothing is saved. */
export const divideAgain = async (runId: string): Promise<Who> => (await divide(await readGoal(runId))).who;

async function choosePreview(sources: GoalSources): Promise<{ total: number; choice: Choice }> {
  const [companies, busy] = await Promise.all([companiesOf(sources), busyCompanies()]);
  return { total: companies.length, choice: choose(companies, { reliable: false, needs: [] }, busy, Number.MAX_SAFE_INTEGER) };
}
export const dividePreview = async (sources: GoalSources): Promise<Who> => (await choosePreview(sources)).choice.who;

/** The numbers of chosen lists and maps, shown before a goal is started. */
export async function previewAudience(sources: GoalSources): Promise<Audience> {
  const { total, choice: { classes } } = await choosePreview(sources);
  return { total, classes, asked: null, place: await sourceNames(sources), usedNearby: false };
}
