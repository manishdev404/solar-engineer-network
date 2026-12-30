import { type CheckInput, missingFields, phonesIn, placeOfPincode, turns } from "@testabc/shared";
import { z } from "zod";
import { atOnce } from "../../core/atOnce/atOnce";
import { backend } from "../../core/backendClient/backendClient";
import { loadEnv } from "../../core/env/env";
import type { Lead } from "../../core/lead/lead";
import { freshLead, type Place } from "../../core/line/line";
import { type Log, logger } from "../../core/log/log";
import { callStructured, CostLimitError } from "../../core/model/model";
import { keyOf, memoryProgress, type Progress } from "../../core/progress/progress";
import { companies } from "../../core/steps/steps";
import { evidencePrompt } from "./evidence.prompt";
import { mayHaveDateSince } from "./recentDate/recentDate";
import type { State, Update } from "../../graph/state/state";
import { decode } from "../../tools/decode/decode";
import { findPlace } from "../../tools/findPlace/findPlace";
import { mapsUrl, placesReady } from "../../tools/places/places";
import { readHtml } from "../../tools/readHtml/readHtml";
import { createFetcher, type Fetcher } from "../../tools/safeFetch/safeFetch";
import { forEachLimited, messageOf, squash } from "../../core/util/util";

const ACTIVE_MONTHS = 24;
const EVIDENCE_LENGTH = 12_000;
const NO_PROOF = "No dated proof on its website";
const evidenceSchema = z.object({ quote: z.string().nullable(), date: z.string().nullable() });

type Site = { url: string; text: string } | { problem: string };
const unknown = (checkName: CheckInput["checkName"], detail: string): CheckInput =>
  ({ checkName, result: "unknown", detail, sourceUrl: null });

export function officialList(lead: Lead): CheckInput {
  const source = lead.business_sources.find((s) => s.data_sources?.is_official);
  return source
    ? { checkName: "official_list", result: "pass", detail: `Listed in ${source.data_sources?.name}`, sourceUrl: source.source_url }
    // Lists get old, so not being on one proves nothing.
    : unknown("official_list", "Not found on the official lists we read");
}

/** The district a source writes, or else the districts that its PIN code proves. */
function districtsIn({ district, pincode }: Lead["business_sources"][number]["extracted"]): string[] {
  const names = district ? [district] : placeOfPincode(pincode?.replace(/\s/g, "") ?? "")?.districts ?? [];
  return names.map(squash);
}

/** Compares every pair of sources. The same PIN code or the same district is enough, because a firm can have two offices in one town. */
export function addressFromSources(lead: Lead): CheckInput | null {
  const sources = lead.business_sources;
  let conflict: CheckInput | null = null;
  for (const [i, a] of sources.entries()) {
    for (const b of sources.slice(i + 1)) {
      const pins = [a, b].map(({ extracted }) => (extracted.pincode ? squash(extracted.pincode) : null));
      const districts = [districtsIn(a.extracted), districtsIn(b.extracted)] as const;
      const bothPins = pins[0] !== null && pins[1] !== null;
      const same = bothPins && pins[0] === pins[1] ? "PIN code" : districts[0].some((name) => districts[1].includes(name)) ? "district" : null;
      const where = `${a.source_url} and ${b.source_url}`;
      if (same) return { checkName: "address", result: "pass", detail: `Two sources agree on the ${same}: ${where}`, sourceUrl: b.source_url };
      if (!bothPins && districts.some((names) => names.length === 0)) continue;
      conflict ??= { checkName: "address", result: "fail", detail: `Two sources give a different ${bothPins ? "PIN code" : "district"}: ${where}`, sourceUrl: b.source_url };
    }
  }
  return conflict;
}

/** `problem`: the check did not work, so its answer is not final. */
interface Checked { check: CheckInput; problem?: string }

async function checkAddress(lead: Lead): Promise<Checked & { placeId: string | null }> {
  const fromSources = addressFromSources(lead);
  if (fromSources) return { check: fromSources, placeId: null };
  if (!placesReady() || !lead.district) return { check: unknown("address", "Only one source gives an address"), placeId: null };
  try {
    const place = await findPlace(lead);
    if (!place) return { check: unknown("address", "Only one source, and no clear match on the map"), placeId: null };
    return {
      check: { checkName: "address", result: "pass", detail: "A place with the same name exists in this district on Google Maps", sourceUrl: mapsUrl(place.id) },
      placeId: place.id,
    };
  } catch (error) {
    return { check: unknown("address", "The map search did not work"), placeId: null, problem: messageOf(error) };
  }
}

async function openSite(lead: Lead, fetcher: Fetcher): Promise<Site> {
  if (!lead.website) return { problem: "No website is known" };
  const page = await fetcher.fetchPage(lead.website);
  if (!page.ok) return { problem: `The website could not be opened (${page.reason})` };
  return { url: page.url, text: readHtml(decode(page.body, page.contentType)).text };
}

export function checkReachable(lead: Lead, site: Site): CheckInput {
  if ("url" in site) return { checkName: "reachable", result: "pass", detail: "Its website opens", sourceUrl: site.url };
  const seen = new Set<string>();
  for (const source of lead.business_sources) {
    const phones = phonesIn(source.extracted.phone);
    if (phones.some((phone) => seen.has(phone))) {
      return { checkName: "reachable", result: "pass", detail: `${site.problem}, but two sources give the same phone number`, sourceUrl: source.source_url };
    }
    for (const phone of phones) seen.add(phone);
  }
  return unknown("reachable", site.problem);
}

const oldestDay = (today: Date): Date => {
  const day = new Date(today);
  day.setMonth(day.getMonth() - ACTIVE_MONTHS);
  return day;
};

/** A new contract from the government is better proof of work than anything on a website, and no AI has to read it. */
export function activityFromContracts(lead: Lead, today: Date): CheckInput | null {
  const recent = lead.contracts.filter((one) => one.data_sources?.is_official && one.given_on
    && new Date(one.given_on) <= today && new Date(one.given_on) >= oldestDay(today))
    .sort((a, b) => (b.given_on ?? "").localeCompare(a.given_on ?? ""))[0];
  return recent ? { checkName: "activity", result: "pass", detail: `Got a government contract on ${recent.given_on} (${recent.data_sources?.name})`, sourceUrl: recent.source_url } : null;
}

/** The model finds the quote. Code decides if it is real and recent enough. */
export function judgeActivity(answer: z.infer<typeof evidenceSchema>, site: { url: string; text: string }, today: Date): CheckInput {
  const { quote, date } = answer;
  if (!quote || !date) return unknown("activity", NO_PROOF);
  const when = new Date(date);
  if (!squash(quote) || !squash(site.text).includes(squash(quote))) return unknown("activity", "The quoted proof is not on the page, so it was not used");
  const year = date.slice(0, 4);
  if (Number.isNaN(when.getTime()) || !(quote.includes(year) || new RegExp(`[/.\\-' ]${year.slice(2)}(?!\\d)`).test(quote))) {
    return unknown("activity", "The date is not written in the quoted text");
  }
  if (when > today || when < oldestDay(today)) return unknown("activity", `The proof is dated ${date}, outside the last ${ACTIVE_MONTHS} months`);
  return { checkName: "activity", result: "pass", detail: `"${quote.slice(0, 500)}" (${date})`, sourceUrl: site.url };
}

async function checkActivity(lead: Lead, site: Site, runId: string, progress: Progress): Promise<Checked> {
  const today = new Date();
  const contract = activityFromContracts(lead, today);
  if (contract) return { check: contract };
  if (!("url" in site)) return { check: unknown("activity", site.problem) };
  const text = site.text.slice(0, EVIDENCE_LENGTH);
  if (!mayHaveDateSince(text, oldestDay(today), today)) return { check: unknown("activity", NO_PROOF) };
  try {
    // The answer is paid for, so it is kept in case the result cannot be saved.
    const answer = await progress.remember(keyOf("evidence", lead.id, text), () => callStructured({
      tier: "fast", schema: evidenceSchema, runId, node: "analyst", area: "evidence",
      prompt: evidencePrompt(lead.name, text, today.toISOString().slice(0, 10)),
    }));
    return { check: judgeActivity(answer, site, today) };
  } catch (error) {
    if (error instanceof CostLimitError) throw error;
    return { check: unknown("activity", "The AI could not read the website"), problem: messageOf(error) };
  }
}

/** Returns why a check did not work, or null. The score then counts the other checks. */
async function analyseLead(lead: Lead, runId: string, fetcher: Fetcher, log: Log, progress: Progress): Promise<string | null> {
  const site = await openSite(lead, fetcher);
  const [address, activity] = await Promise.all([checkAddress(lead), checkActivity(lead, site, runId, progress)]);
  const checks = [
    officialList(lead), unknown("registration", "needs a manual GST or Udyam lookup"),
    address.check, checkReachable(lead, site), activity.check,
  ];
  await backend.saveChecks(lead.id, checks, address.placeId);
  const { score, verdict } = await backend.score(lead.id);
  const passed = checks.filter((check) => check.result === "pass").length;
  await log("ok", `${lead.name}: ${passed} of 5 checks passed, ${verdict.replaceAll("_", " ")}${score === null ? "" : `, score ${score}`}`,
    { detail: { businessId: lead.id, checks } });
  return address.problem ?? activity.problem ?? null;
}

/** A lead with all its data that has no score yet. */
const isUnscored = (lead: Lead) => !lead.latest_verdict && missingFields(lead).length === 0;

/** A business that got new details after its check is checked again. */
const checkedKey = (lead: Lead) => keyOf("checked", lead.id, lead.phone, lead.email, lead.website, lead.address, lead.pincode, lead.gstin,
  lead.district, lead.state, lead.business_sources.length, lead.contracts.length);

interface CheckOptions { onlyComplete?: boolean; progress?: Progress; wanted?: (lead: Lead) => boolean; place?: Place }

/**
 * Checks the businesses of a run, all or only the complete new ones. The backend then calculates the score.
 * One that fails does not stop the others. Returns how many could not be checked, or null. At the cost limit it throws.
 * With a `place`, each business is checked as soon as the step before is finished with it.
 */
export async function checkLeads(
  runId: string, fetcher: Fetcher, { onlyComplete = false, progress = memoryProgress(), wanted = () => true, place }: CheckOptions = {},
): Promise<string | null> {
  const log = logger(runId, "analyst");
  const isOpen = (lead: Lead) => (!onlyComplete || isUnscored(lead)) && wanted(lead) && !progress.recall(checkedKey(lead));
  const leads = place ? [] : (await backend.leads(runId)).filter(isOpen).sort((a, b) => b.business_sources.length - a.business_sources.length);
  if (!place && (onlyComplete || progress.resumed) && leads.length === 0) return null;
  const limit = atOnce().COMPANIES_AT_ONCE;
  // Sets, because a business that gets new details after its check is checked again, and is still one business.
  const ids = new Set(leads.map((lead) => lead.id));
  const finished = new Set<string>();
  const failed = new Set<string>();
  let stopped = "";
  const check = async (lead: Lead) => {
    if (stopped) return;
    try {
      const problem = await analyseLead(lead, runId, fetcher, log, progress);
      if (problem) {
        failed.add(lead.id);
        await log("failed", `Could not check everything about ${lead.name}`, { detail: { error: problem } });
        return;
      }
      await progress.keep(checkedKey(lead), true);
      finished.add(lead.id);
      failed.delete(lead.id);
    } catch (error) {
      if (error instanceof CostLimitError) { stopped = error.message; return; }
      failed.add(lead.id);
      await log("failed", `Could not check ${lead.name}`, { detail: { error: messageOf(error) } });
    }
  };
  if (!place) await forEachLimited(leads, limit, check);
  else {
    const inTurn = turns();
    await forEachLimited(place.ids, limit, (id) => inTurn([id], async () => {
      const lead = place.signal.aborted ? null : await freshLead(runId, id);
      if (!lead || !isOpen(lead)) return;
      const isFirst = ids.size === 0;
      ids.add(id);
      if (isFirst) await log("started", "Checking and scoring each business", { detail: { together: true } });
      await check(lead);
    }));
    if (place.signal.aborted) return null;
  }
  if (stopped) throw new CostLimitError(`${stopped}. ${companies(ids.size - finished.size)} left to check`);
  if (place && ids.size === 0) return null;
  await log("ok", `Checked ${finished.size} of ${ids.size} businesses`, { detail: { finished: true } });
  return failed.size > 0 ? `${companies(failed.size)} could not be checked` : null;
}

export async function analystNode({ runId, settled }: State): Promise<Update> {
  const wanted = (lead: Lead) => !settled?.includes(lead.id) && !lead.closed_as;
  await checkLeads(runId, createFetcher({ maxPages: loadEnv().MAX_PAGES_PER_RUN }), { wanted });
  return {};
}
