import { isMapUrl, type StateName, STATES } from "@testabc/shared";
import { atOnce } from "../../core/atOnce/atOnce";
import { backend } from "../../core/backendClient/backendClient";
import type { Lead } from "../../core/lead/lead";
import type { Place } from "../../core/line/line";
import { type Log, logger } from "../../core/log/log";
import { memoryProgress, type Progress } from "../../core/progress/progress";
import { companies } from "../../core/steps/steps";
import { forEachLimited, messageOf } from "../../core/util/util";
import { openMap } from "../../tools/overture/openMap/openMap";
import { placeRecord } from "../../tools/overture/placeRecord/placeRecord";

const PROGRESS_EVERY = 25;
const onMap = (lead: Lead) => lead.business_sources.some((source) => isMapUrl(source.source_url));

interface Ways {
  /** Called for every company that was looked up, whether the map has it or not. */
  finish: (id: string) => Promise<void>;
  place?: Place;
}

async function completeState(state: StateName, leads: Lead[], runId: string, log: Log, { finish, place }: Ways): Promise<number> {
  const map = await openMap(state, log);
  let found = 0;
  let done = 0;
  try {
    await forEachLimited(leads, atOnce().SAVES_AT_ONCE, async (lead) => {
      if (place?.signal.aborted) return;
      let id = lead.id;
      try {
        const match = await map.find(lead);
        if (match) {
          const { businessId } = await backend.addDetails(lead.id, { runId, googlePlaceId: null, business: placeRecord(match.place, lead) });
          id = businessId;
          found++;
          await log("ok", `${lead.name}: found on the map by ${match.because}`, { tool: "overture", detail: { businessId, placeId: match.place.id } });
        }
        await finish(lead.id);
      } catch (error) {
        await log("failed", `Could not look up ${lead.name} on the map`, { tool: "overture", detail: { error: messageOf(error) } });
      }
      place?.pass(id);
      if (++done % PROGRESS_EVERY === 0) await log("ok", `Looked up ${done} of ${leads.length} companies on the map`, { tool: "overture" });
    });
  } finally {
    map.close();
  }
  return found;
}

/**
 * Looks up every company of a run on the open map and adds its phone, email, website, address and more.
 * It uses no AI. A company that fails does not stop the others: they are saved already, and the other steps can still find the rest.
 * Returns how many could not be looked up, or null. A company in `progress` was looked up before, so it is left out.
 * With a `place`, every company goes to the next step as soon as it is looked up, and at once when there is nothing to look up.
 */
export async function completeFromMap(
  runId: string, { progress = memoryProgress(), wanted = () => true, place }: { progress?: Progress; wanted?: (lead: Lead) => boolean; place?: Place } = {},
): Promise<string | null> {
  const log = logger(runId, "map");
  // The map is searched state by state, so all companies are needed first.
  if (place) for await (const _ of place.ids);
  const all = await backend.leads(runId);
  const leads = all.filter((lead) => !lead.opted_out_at && !onMap(lead) && wanted(lead) && !progress.recall(`map:${lead.id}`));
  const toLookUp = new Set(leads.filter((lead) => STATES.some((state) => state === lead.state)).map((lead) => lead.id));
  for (const lead of all) if (!toLookUp.has(lead.id)) place?.pass(lead.id);
  if (leads.length === 0) return null;
  await log("started", `Looking up ${leads.length} companies on the map`, { detail: { together: place !== undefined } });
  let found = 0;
  let finished = 0;
  const finish = async (id: string) => {
    finished++;
    await progress.keep(`map:${id}`, true);
  };
  let problem = "";
  // The state with the most companies goes first, so one company elsewhere does not keep the rest waiting for a download.
  const byState = STATES.map((state) => ({ state, here: leads.filter((lead) => lead.state === state) }))
    .filter(({ here }) => here.length > 0)
    .sort((a, b) => b.here.length - a.here.length);
  for (const { state, here } of byState) {
    try {
      found += await completeState(state, here, runId, log, { finish, place });
    } catch (error) {
      problem ||= `. The map of ${state} could not be used: ${messageOf(error)}`;
      await log("failed", `The map of ${state} could not be used, so the other ways are tried`, { tool: "overture", detail: { error: messageOf(error) } });
      // One that was given already is known to the next step.
      for (const lead of here) place?.pass(lead.id);
    }
  }
  if (place?.signal.aborted) return null;
  // Without a map of its state there is nothing to look in, so that is not a failure.
  const onOurMaps = byState.reduce((sum, { here }) => sum + here.length, 0);
  const elsewhere = leads.length - onOurMaps;
  await log("ok", `Found ${found} of ${leads.length} companies on the map${elsewhere ? `. ${elsewhere} are in a state that we have no map of` : ""}`, { detail: { finished: true } });
  const left = onOurMaps - finished;
  return left > 0 ? `${companies(left)} could not be looked up on the map${problem}` : null;
}
