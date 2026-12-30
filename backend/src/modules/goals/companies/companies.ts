import type { GoalSources } from "@testabc/shared";
import { db, must } from "../../../core/db/db";
import { districtSpellings, stateClause } from "../../leads/placeFilter/placeFilter";
import type { Company } from "../classify/classify";

const PAGE = 1000;
const COLUMNS = `id, name, phone, email, address, district, state, pincode, website, gstin, closed_as, opted_out_at, needs_review,
  latest_verdict, trust_score, created_at`;

/** Supabase returns at most 1,000 rows at a time. */
async function everyPage<T>(load: (from: number, to: number) => Promise<T[]>): Promise<T[]> {
  const all: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const rows = await load(from, from + PAGE - 1);
    all.push(...rows);
    if (rows.length < PAGE) return all;
  }
}

/** Our real companies. Testers and records that were merged into another one never count. */
const real = (columns: string) => db().from("businesses").select(columns).eq("is_test", false).is("merged_into", null);

/** The companies of a place. Without districts it is the whole state. */
export const companiesIn = (state: string, districts: string[]): Promise<Company[]> => everyPage(async (from, to) => {
  const query = real(COLUMNS).or(stateClause(state));
  return await must((districts.length > 0 ? query.in("district", districtSpellings(districts)) : query).order("id").range(from, to)) as unknown as Company[];
});

/** The companies of the lists and map extractions that a person chose, each one once. */
export async function companiesOf({ datasetIds, runIds }: GoalSources): Promise<Company[]> {
  const [listed, mapped] = await Promise.all([
    datasetIds.length === 0 ? [] : everyPage(async (from, to) =>
      await must(real(`${COLUMNS}, contracts!inner(data_source_id)`).in("contracts.data_source_id", datasetIds).order("id").range(from, to)) as unknown as Company[]),
    runIds.length === 0 ? [] : everyPage(async (from, to) =>
      await must(real(`${COLUMNS}, run_leads!inner(run_id)`).in("run_leads.run_id", runIds).order("id").range(from, to)) as unknown as Company[]),
  ]);
  return [...new Map([...listed, ...mapped].map((company) => [company.id, company])).values()];
}

/** The companies of campaigns that run now. Nobody gets two offers at the same time. */
export async function busyCompanies(exceptCampaign?: string): Promise<Set<string>> {
  const rows = await everyPage(async (from, to) => await must(db().from("campaign_members")
    .select("id, business_id, campaign_id, campaigns!inner(status, ended_at)").in("campaigns.status", ["approved", "sent"]).is("campaigns.ended_at", null)
    .order("id").range(from, to)) as unknown as { business_id: string; campaign_id: string }[]);
  return new Set(rows.filter((row) => row.campaign_id !== exceptCampaign).map((row) => row.business_id));
}
