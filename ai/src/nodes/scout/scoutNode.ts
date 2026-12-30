import { type Dataset, type ExtractedBusiness, matchDistrict, type Plan, searchedDistricts } from "@testabc/shared";
import { backend } from "../../core/backendClient/backendClient";
import { loadEnv } from "../../core/env/env";
import { type Log, logger } from "../../core/log/log";
import { CostLimitError } from "../../core/model/model";
import { applyRecipe } from "../../datasets/applyRecipe/applyRecipe";
import type { State, Update } from "../../graph/state/state";
import { type Place, placesReady, searchPlaces } from "../../tools/places/places";
import { createFetcher, type Fetcher } from "../../tools/safeFetch/safeFetch";
import { messageOf } from "../../core/util/util";
import { describeCounts as describe, emptyCounts, saveRecord, totalOf as total } from "../../datasets/saveRecord/saveRecord";
import { scoutMap } from "../../map/scoutMap/scoutMap";
import { readWebsite } from "../../websites/readWebsite/readWebsite";

const MOST_AT_ONCE = 40;

async function scoutSource(source: Dataset, plan: Plan, runId: string, fetcher: Fetcher, log: Log): Promise<number> {
  if (!source.recipe) {
    await log("skipped", `${source.name} has no recipe yet`);
    return 0;
  }
  const result = await applyRecipe(source, source.recipe, { fetcher, runId, log });
  if (result.status === "failed") {
    await log("failed", `Could not read ${source.name}: ${result.reason}`, { tool: "fetchPage", detail: { url: source.url } });
    return 0;
  }
  if (result.status === "layout_changed") {
    await backend.updateDataset(source.id, { status: "broken" });
    await log("failed", `The layout of ${source.name} has changed. It is marked broken; test it again on the Datasets page.`);
    return 0;
  }
  if (result.incomplete) await log("failed", `${source.name} was not read to the end: ${result.incomplete}`);
  const counts = emptyCounts();
  const districts = searchedDistricts(plan);
  let failed = 0;
  for (const record of result.records) {
    const district = matchDistrict(record, districts);
    if (!district) continue;
    try {
      await saveRecord({ runId, record: { ...record, district }, dataSourceId: source.id, googlePlaceId: null, counts, log });
    } catch (error) {
      if (error instanceof CostLimitError) throw error;
      failed++;
      await log("failed", `Could not save "${record.name}"`, { detail: { error: messageOf(error) } });
    }
  }
  await log("ok", `${source.name}: read ${result.records.length}, in the area ${total(counts) + failed}, ${describe(counts)}`, { tool: "applyRecipe" });
  return counts.created;
}

async function scoutPlaces(plan: Plan, runId: string, fetcher: Fetcher, log: Log, wanted: number): Promise<number> {
  const counts = emptyCounts();
  const seen = new Set<string>();
  const reasons: Record<string, number> = {};
  for (const query of plan.searchQueries) {
    let places: Place[];
    try {
      places = await searchPlaces(query);
    } catch (error) {
      await log("failed", `Places search failed for "${query}"`, { tool: "places", detail: { error: messageOf(error) } });
      continue;
    }
    for (const place of places) {
      if (counts.created >= wanted) break;
      if (seen.has(place.id)) continue;
      seen.add(place.id);
      let outcome: ExtractedBusiness | string;
      try {
        outcome = place.websiteUri ? await readWebsite({ url: place.websiteUri, runId, node: "scout", fetcher }) : "no website";
        if (typeof outcome !== "string") {
          const district = matchDistrict(outcome, searchedDistricts(plan)) ?? outcome.district;
          await saveRecord({ runId, record: { ...outcome, district }, dataSourceId: null, googlePlaceId: place.id, counts, log });
        }
      } catch (error) {
        if (error instanceof CostLimitError) throw error;
        outcome = `error: ${messageOf(error)}`.slice(0, 200);
      }
      if (typeof outcome === "string") reasons[outcome] = (reasons[outcome] ?? 0) + 1;
    }
  }
  const unused = Object.values(reasons).reduce((sum, n) => sum + n, 0);
  await log("ok", `Places: ${seen.size} results, ${describe(counts)}, ${unused} not saved because their own website could not be used`,
    { tool: "places", detail: { notSaved: reasons } });
  return counts.created;
}

/** More are fetched than are missing, so that the best can be chosen, and because not every one will be good enough. */
const toFetch = (missing: number) => Math.min(MOST_AT_ONCE, missing * 2 + 5);

export async function scoutNode({ currentPlan: plan, runId, settled }: State): Promise<Update> {
  const state = plan?.state;
  if (!plan || !state) throw new Error("There is no plan with a place");
  const log = logger(runId, "scout");
  const fetcher = createFetcher({ maxPages: loadEnv().MAX_PAGES_PER_RUN });
  const wanted = toFetch(plan.count - (settled?.length ?? 0));
  let found = 0;
  const from = async (name: string, work: () => Promise<number>) => {
    try {
      found += await work();
    } catch (error) {
      // One bad source must not stop the others.
      if (error instanceof CostLimitError) throw error;
      await log("failed", `Could not finish ${name}`, { detail: { error: messageOf(error) } });
    }
  };
  const sources = await backend.datasets();
  for (const source of sources.filter((one) => plan.sourceIds.includes(one.id))) {
    await from(source.name, () => scoutSource(source, plan, runId, fetcher, log));
  }
  if (found < wanted) {
    await log("started", "Looking for more solar companies on the open map", { tool: "overture" });
    await from("the open map", () => scoutMap({ ...plan, state }, runId, log, wanted - found));
  }
  if (found < wanted && placesReady()) {
    await log("started", "Looking for more solar companies with Google Places", { tool: "places" });
    await from("Google Places", () => scoutPlaces(plan, runId, fetcher, log, wanted - found));
  }
  await log("ok", found > 0 ? `${found} new companies found` : "No new company was found, so this goes on with what we have");
  return {};
}
