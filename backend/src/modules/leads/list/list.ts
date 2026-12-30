import {
  FAILURE_STAGES, LEAD_STAGES, type LeadStage, lastPage, missingFields, type Page, type PageChoice, type PlaceFilter, type ResponseFilter, type Stage, stageOf,
} from "@testabc/shared";
import { db, DbError, must } from "../../../core/db/db";
import { contractSummary } from "../contracts/contracts";
import { districtSpellings, stateClause } from "../placeFilter/placeFilter";
import { digitsOf, plainText, searchClause } from "../search/search";
import { stageClause } from "../stage/stage";
import { allTalks, clauseWithTalks, type Talk, withTalk } from "../talk/talk";

const COLUMNS = `id, name, kind, phone, email, website, address, district, state, registered_state, pincode, gstin, services, metadata, is_test,
  trust_score, latest_score, latest_verdict, needs_review, review_reasons, opted_out_at, email_step, emailed_at, closed_as, closed_at, response, response_level, responded_at, created_at, updated_at,
  business_sources(source_url, data_sources(name, is_official)), contracts(given_on, created_at)`;
/** Supabase says this when a page begins after the end of the list. */
const NO_SUCH_PAGE = "PGRST103";

type Row = Parameters<typeof stageOf>[0] & Record<string, unknown> & {
  id: string; closed_at: string | null; business_sources: unknown[]; contracts: Parameters<typeof contractSummary>[0];
};
export interface LeadFilter {
  place: PlaceFilter; search?: string; phone?: string; address?: string; datasetId?: string; verdict?: string; response?: ResponseFilter; runId?: string;
}

/** The rules for a company that has no test copy with a conversation. */
function ownClause(stages: readonly Stage[], response?: ResponseFilter): string {
  if (!response) return stageClause(stages);
  return response === "waiting" ? `and(or(${stageClause(stages)}),or(${stageClause(["email_sent"])}))` : `and(response.eq.${response},or(${stageClause(stages)}))`;
}

function filtered(columns: string, stages: readonly Stage[], filter: LeadFilter, talks: Talk[], count: "none" | "with rows" | "only" = "none") {
  const { place, search, phone, address, datasetId, verdict, response, runId } = filter;
  // "!inner" keeps only companies that have such a row.
  const joined = [columns, runId && "run_leads!inner(run_id)", datasetId && "listed:contracts!inner(data_source_id)"].filter(Boolean).join(", ");
  let query = db().from("businesses")
    .select(joined, count === "none" ? undefined : { count: "exact", head: count === "only" })
    .is("merged_into", null)
    // A tester is a lead from its first email on, so that the whole flow can be followed in one list.
    .or("is_test.eq.false,emailed_at.not.is.null")
    // A test copy is no lead of its own. Its conversation belongs to the company it stands in for.
    .is("copy_of", null)
    .or(clauseWithTalks(ownClause(stages, response), talks, stages, response));
  if (place.state) query = query.or(stateClause(place.state));
  if (place.district) query = query.in("district", districtSpellings([place.district]));
  if (place.pincode) query = query.eq("pincode", place.pincode);
  const found = search ? searchClause(search) : null;
  if (found) query = query.or(found);
  if (phone && digitsOf(phone)) query = query.ilike("phone", `%${digitsOf(phone)}%`);
  if (address && plainText(address)) query = query.ilike("address", `%${plainText(address)}%`);
  if (datasetId) query = query.eq("listed.data_source_id", datasetId);
  if (verdict) query = query.eq("latest_verdict", verdict);
  return runId ? query.eq("run_leads.run_id", runId) : query;
}

interface Choice extends LeadFilter { stages: readonly Stage[]; oldestFirst?: boolean }

async function countLeads(stages: readonly Stage[], filter: LeadFilter, talks: Talk[]): Promise<number> {
  const { count, error } = await filtered("id", stages, filter, talks, "only");
  if (error) throw new DbError(error.message, error.code);
  return count ?? 0;
}

/** One page of the companies. After the end of the list it gives the last page, because companies can move to another list. */
export async function pageOfLeads({ page, size, ...choice }: Choice & PageChoice): Promise<Page<ReturnType<typeof toLeads>[number]>> {
  const talks = await allTalks();
  const { data, count, error } = await sorted(choice, talks, "with rows").range((page - 1) * size, page * size - 1);
  if (page > 1 && (error?.code === NO_SUCH_PAGE || (!error && data.length === 0))) {
    const { stages, oldestFirst: _order, ...filter } = choice;
    const last = lastPage(await countLeads(stages, filter, talks), size);
    return pageOfLeads({ ...choice, size, page: Math.min(last, page - 1) });
  }
  if (error) throw new DbError(error.message, error.code);
  return { rows: toLeads(data as unknown as Row[], talks), total: count ?? 0, page };
}

/** The first companies, up to the limit. */
export async function listLeads({ limit, ...choice }: Choice & { limit: number }) {
  const talks = await allTalks();
  return toLeads((await must(sorted(choice, talks).limit(limit))) as unknown as Row[], talks);
}

function sorted({ stages, oldestFirst, ...filter }: Choice, talks: Talk[], count: "none" | "with rows" = "none") {
  const query = filtered(COLUMNS, stages, filter, talks, count);
  // The id decides between equal ones, or a company could stand on two pages and another one on none.
  return (oldestFirst ? query.order("updated_at") : query.order("trust_score", { ascending: false, nullsFirst: false })).order("name").order("id");
}

function toLeads(rows: Row[], talks: Talk[]) {
  const byCompany = new Map(talks.map((talk) => [talk.copy_of, talk]));
  return rows.map(({ business_sources, contracts, run_leads: _run, listed: _listed, ...own }) => {
    const row = withTalk(own as Row, byCompany.get(own.id));
    return { ...row, sources: business_sources, stage: stageOf(row), missing: missingFields(row), ...contractSummary(contracts, row) };
  });
}

/** How many companies of a run are on the failure list. */
export const countFailures = async (runId: string) => countLeads(FAILURE_STAGES, { place: {}, runId }, await allTalks());

/** How many companies stand at each status, with the same filters. */
export async function countStages(filter: LeadFilter): Promise<Record<LeadStage, number>> {
  const talks = await allTalks();
  const counts = await Promise.all(LEAD_STAGES.map(async (stage) => [stage, await countLeads([stage], filter, talks)] as const));
  return Object.fromEntries(counts) as Record<LeadStage, number>;
}
