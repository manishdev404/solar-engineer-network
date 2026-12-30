import { type ExtractedBusiness, isMapUrl, missingFields, REQUIRED_FIELDS } from "@testabc/shared";
import { atOnce } from "../../core/atOnce/atOnce";
import { backend } from "../../core/backendClient/backendClient";
import type { Lead } from "../../core/lead/lead";
import { freshLead, type Place } from "../../core/line/line";
import { logger } from "../../core/log/log";
import { CostLimitError, searchReady } from "../../core/model/model";
import { slots } from "../../core/slots/slots";
import { memoryProgress, type Progress } from "../../core/progress/progress";
import { companies } from "../../core/steps/steps";
import { isNamedAfter } from "../../core/sameName/sameName";
import { forEachLimited, messageOf } from "../../core/util/util";
import { findPlace } from "../../tools/findPlace/findPlace";
import { placesReady } from "../../tools/places/places";
import { findPages } from "../../tools/webSearch/webSearch";
import type { Fetcher } from "../../tools/safeFetch/safeFetch";
import { knownWebsites } from "../findWebsite/findWebsite";
import { guessWebsites } from "../guessWebsites/guessWebsites";
import { factsOf, readMention, readWebsite } from "../readWebsite/readWebsite";

const NODE = "enrich";
/** When the AI provider is down or its daily limit is used up, every next business would fail too. */
const FAILED_IN_A_ROW = 5;
/** One search uses about 30,000 tokens. With few at once, only few are lost when the limit is reached. */
const searches = slots(() => 3);
/** Shared by all businesses of a run: after the first problem nobody searches any more. */
interface Search { problem: string | null }
const NO_WEBSITE = "no website is known";
const NOT_SEARCHED = "the web could not be searched";

const hostOf = (url: string) => new URL(url).host.replace(/^www\./, "");

type Details = { business: ExtractedBusiness; googlePlaceId: string | null };
type Found = { details: Details[]; reason: string };

/** A source that is not a list and not the map is a web page, so the web was read before. */
const wasRead = (lead: Lead) => lead.business_sources.some((source) => source.data_sources === null && !isMapUrl(source.source_url));

/** A web search is slow and limited per day, so it is only for what the list, the map and the website did not give. */
const isComplete = (lead: Lead, details: Details[]) => REQUIRED_FIELDS.every((field) => lead[field] || details.some(({ business }) => business[field]));

/** Its own website first, then an address that fits its name, and only then the web, which costs many tokens. It is searched with everything the list and the map told us. */
async function lookUp(lead: Lead, runId: string, fetcher: Fetcher, search: Search, progress: Progress): Promise<Found> {
  // Gemini's free limit is kept for the companies that still miss something.
  const gemini = missingFields(lead).length > 0 ? "first" : "backup";
  const details: Details[] = [];
  let reason = NO_WEBSITE;
  /** What a page gave is paid for, so it is kept until the company is finished. A page after the page limit was never opened. */
  const once = async (key: string, open: () => Promise<ExtractedBusiness | string>) => {
    const before = progress.recall<ExtractedBusiness | string>(key);
    if (before !== undefined) return before;
    const result = await open();
    if (result !== "page_limit") await progress.keep(key, result);
    return result;
  };
  /** After the first try the company can have the same website in another spelling, so a site that was read is found by its host. */
  const readSite = async (url: string, known?: string[]) => {
    const key = `site of ${lead.id}:${hostOf(url)}`;
    const before = progress.recall<ExtractedBusiness>(key);
    if (before) return before;
    const site = await once(`page of ${lead.id}:${url}`, () => readWebsite({ url, runId, node: NODE, fetcher, expectedName: lead.name, facts: known, gemini }));
    if (typeof site !== "string") await progress.keep(key, site);
    return site;
  };
  const read = async (url: string, googlePlaceId: string | null = null): Promise<void> => {
    const result = await readSite(url);
    if (typeof result === "string") reason = result;
    else details.push({ business: result, googlePlaceId });
  };
  for (const url of knownWebsites(lead)) {
    if (details.length === 0 && reason !== "page_limit") await read(url);
  }
  if (details.length === 0 && placesReady() && reason !== "page_limit") {
    const place = await findPlace(lead);
    if (place?.websiteUri) await read(place.websiteUri, place.id);
  }
  const facts = factsOf(lead);
  if (details.length === 0 && facts.length > 0 && reason !== "page_limit" && !isComplete(lead, details)) {
    for (const url of guessWebsites(lead.name)) {
      // Most guesses do not exist. This finds out without using up the page limit.
      if (!(await fetcher.canFetch(url)).ok) continue;
      const site = await readSite(url, facts);
      if (site === "page_limit") reason = site;
      else if (typeof site !== "string") details.push({ business: site, googlePlaceId: null });
      if (typeof site !== "string" || site === "page_limit") break;
    }
  }
  if (!searchReady() || reason === "page_limit" || isComplete(lead, details)) return { details, reason };

  const pages = await searches(async () => {
    if (search.problem !== null) return null;
    try {
      return await progress.remember(`search:${lead.id}`, () => findPages(lead, runId, NODE));
    } catch (error) {
      if (error instanceof CostLimitError) throw error;
      search.problem = messageOf(error);
      return null;
    }
  });
  // What its own website said is still good, and the other companies can have a website too.
  if (!pages) return { details, reason: NOT_SEARCHED };

  for (const url of pages) {
    const host = hostOf(url);
    const seen = details.some(({ business }) => hostOf(business.sourceUrl) === host);
    if (seen || reason === "page_limit") continue;
    if (isNamedAfter(url, lead.name)) {
      const site = await readSite(new URL(url).origin, facts);
      if (typeof site === "string") reason = site;
      else details.unshift({ business: site, googlePlaceId: null });
    } else {
      const mention = await once(`mention of ${lead.id}:${url}`, () => readMention({ url, runId, node: NODE, fetcher, expectedName: lead.name, facts }));
      if (typeof mention === "string") reason = mention;
      else details.push({ business: mention, googlePlaceId: null });
    }
  }
  return { details, reason };
}

/**
 * The second pass. A government list has only a few columns, and asking the AI about the same page again
 * cannot give more. So we open each business's own website, search the web for it, and add what those pages say.
 * One business that fails does not stop the others. Returns how many could not be looked up and why, or null.
 * A business that has no website, or whose website says nothing, is finished: there is nothing more to find.
 * With a `place`, the businesses arrive one by one from the step before, and each goes on to the next step when it is finished.
 * `again` also looks up a business that was read before, if something is still missing. A business in `progress` was finished before, so it is left out.
 */
export async function enrichLeads(
  runId: string, fetcher: Fetcher,
  { again = false, progress = memoryProgress(), wanted = () => true, place }: { again?: boolean; progress?: Progress; wanted?: (lead: Lead) => boolean; place?: Place } = {},
): Promise<string | null> {
  const log = logger(runId, NODE);
  const isOpen = (lead: Lead) =>
    !lead.opted_out_at && wanted(lead) && !progress.recall(`site:${lead.id}`) && (!wasRead(lead) || (again && missingFields(lead).length > 0));
  const leads = place ? [] : (await backend.leads(runId)).filter(isOpen);
  if (!place && leads.length === 0) return null;
  const where = "on their own websites and on the web";
  if (!place) await log("started", `Looking for more details of ${leads.length} businesses ${where}`);

  const limit = atOnce().COMPANIES_AT_ONCE;
  // Those that were asked together fail together, so with more at once more failures are needed as proof.
  const maxFailedInARow = Math.max(FAILED_IN_A_ROW, 2 * limit);
  /** The businesses that are looked up here. */
  const ids = new Set(leads.map((lead) => lead.id));
  let finished = 0;
  const finish = async (id: string, savedAs: string) => {
    finished++;
    await progress.keep(`site:${id}`, true);
    // It turned out to be a company we know. That one has these details now, so it is not looked up for them again.
    if (!ids.has(savedAs)) await progress.keep(`site:${savedAs}`, true);
  };
  const notFound: Record<string, number> = {};
  let added = 0;
  let failedInARow = 0;
  let stopped: string | null = null;
  const search: Search = { problem: null };
  let saidSo = false;
  /** Returns the business that has the details now. It is another one when both were the same company. */
  const complete = async (lead: Lead): Promise<string> => {
    let savedAs = lead.id;
    if (stopped) return savedAs;
    try {
      const found = await lookUp(lead, runId, fetcher, search, progress);
      failedInARow = 0;
      if (search.problem !== null && !saidSo) {
        saidSo = true;
        await log("skipped", "The web cannot be searched now. The companies' own websites are still read", { detail: { error: search.problem } });
      }
      if (found.reason === "page_limit") stopped = "the page limit of this run was reached";
      // When the web or the page limit was the problem, a retry can still find it.
      const isFinal = found.reason !== "page_limit" && found.reason !== NOT_SEARCHED;
      if (found.details.length === 0) {
        if (isFinal) await finish(lead.id, lead.id);
        notFound[found.reason] = (notFound[found.reason] ?? 0) + 1;
        return savedAs;
      }
      // One after the other, so a later page only fills what an earlier one left empty.
      for (const details of found.details) savedAs = (await backend.addDetails(savedAs, { runId, ...details })).businessId;
      if (isFinal) await finish(lead.id, savedAs);
      added++;
      const sources = found.details.map(({ business }) => business.sourceUrl);
      await log("ok", `${lead.name}: details added from ${sources.join(" , ")}`, { detail: { businessId: savedAs, sources } });
    } catch (error) {
      if (error instanceof CostLimitError) { stopped = error.message; return savedAs; }
      notFound.error = (notFound.error ?? 0) + 1;
      if (++failedInARow >= maxFailedInARow) stopped = `${maxFailedInARow} businesses failed in a row`;
      await log("failed", `Could not look up ${lead.name}`, { detail: { error: messageOf(error) } });
    }
    return savedAs;
  };
  if (!place) await forEachLimited(leads, limit, async (lead) => { await complete(lead); });
  else {
    const working = new Set<string>();
    await forEachLimited(place.ids, limit, async (id) => {
      if (place.signal.aborted) return;
      const lead = await freshLead(runId, id);
      // It arrived twice. The first one passes it on when it is finished.
      if (!lead || working.has(id)) return;
      if (ids.has(id) || !isOpen(lead)) return place.pass(id);
      const isFirst = ids.size === 0;
      ids.add(id);
      working.add(id);
      if (isFirst) await log("started", `Looking for more details ${where}`, { detail: { together: true } });
      const savedAs = await complete(lead);
      working.delete(id);
      place.pass(savedAs);
    });
    if (ids.size === 0 || place.signal.aborted) return null;
  }

  const noMap = notFound[NO_WEBSITE] && !placesReady() && !searchReady()
    ? ` ${notFound[NO_WEBSITE]} have no website or company email. Add GOOGLE_PLACES_API_KEY to search for them.` : "";
  await log(stopped ? "skipped" : "ok",
    `Added details to ${added} of ${ids.size} businesses.${noMap}${notFound[NOT_SEARCHED]
      ? ` ${notFound[NOT_SEARCHED]} still need a web search.` : ""}${stopped ? ` Stopped early: ${stopped}.` : ""}`,
    { detail: { notFound, finished: true } });
  const left = ids.size - finished;
  if (stopped) return `${stopped}. ${companies(left)} left to look up`;
  return left > 0 ? `${companies(left)} could not be looked up${search.problem !== null ? `, because the web could not be searched: ${search.problem}` : ""}` : null;
}
