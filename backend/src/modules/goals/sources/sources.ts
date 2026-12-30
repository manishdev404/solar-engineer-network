import type { GoalSources } from "@testabc/shared";
import { db, must } from "../../../core/db/db";

const MAX_RUNS = 200;
export interface GoalSource { id: string; name: string; companies: number }

/** "Save 3 solar companies from the map, Adilabad, Telangana" is the name of the run. The place is the part to read. */
export const mapName = (goal: string) => goal.replace(/^.*?from the map,\s*/i, "");

/** What a goal can start from: every list with companies, and every map extraction with companies. The newest first. */
export async function goalSources(): Promise<{ lists: GoalSource[]; maps: GoalSource[] }> {
  const [lists, maps] = await Promise.all([
    must(db().from("data_sources").select("id, name, state, created_at").order("created_at", { ascending: false })),
    must(db().from("runs").select("id, goal, created_at, run_leads(count)").not("plan->mapPlaces", "is", null).order("created_at", { ascending: false }).limit(MAX_RUNS)),
  ]);
  const listed = await Promise.all(lists.map(async (list) => ({
    id: list.id as string, name: [list.name, list.state].filter(Boolean).join(", "), companies: await countListed(list.id),
  })));
  const mapped = maps.map((run) => ({
    id: run.id as string, name: `${mapName(run.goal)} (map)`, companies: (run.run_leads as unknown as { count: number }[])[0]?.count ?? 0,
  }));
  return { lists: listed.filter(({ companies }) => companies > 0), maps: mapped.filter(({ companies }) => companies > 0) };
}

async function countListed(datasetId: string): Promise<number> {
  const { count, error } = await db().from("businesses").select("id, contracts!inner(data_source_id)", { count: "exact", head: true })
    .eq("contracts.data_source_id", datasetId).eq("is_test", false).is("merged_into", null);
  if (error) throw new Error(error.message);
  return count ?? 0;
}

export async function sourceNames({ datasetIds, runIds }: GoalSources): Promise<string> {
  const [lists, maps] = await Promise.all([
    datasetIds.length === 0 ? [] : must(db().from("data_sources").select("name").in("id", datasetIds)),
    runIds.length === 0 ? [] : must(db().from("runs").select("goal").in("id", runIds)),
  ]);
  return [...lists.map(({ name }) => String(name)), ...maps.map(({ goal }) => `${mapName(String(goal))} (map)`)].join(", ");
}
