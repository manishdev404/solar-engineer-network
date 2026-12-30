import { type ExtractedBusiness, joinMetadata, parseDay } from "@testabc/shared";
import { db, must } from "../../../core/db/db";

/** Attaches one entry of a government list to its company. Returns false when we already had this entry. */
export async function addContract(businessId: string, runId: string, dataSourceId: string, b: ExtractedBusiness): Promise<boolean> {
  const { number = null, work = null, authority = null, value = null, date = null } = b.contract ?? {};
  const added = await must(db().from("contracts").upsert({
    business_id: businessId, run_id: runId, data_source_id: dataSourceId, listed_name: b.name,
    number, work, authority, value, given_text: date, given_on: parseDay(date),
    details: joinMetadata(b.metadata), source_url: b.sourceUrl, evidence_text: b.evidenceText,
  }, { onConflict: "business_id,source_url,evidence_hash", ignoreDuplicates: true }).select("id"));
  return added.length > 0;
}

interface Dates { given_on: string | null; created_at: string }

/** What the list of companies shows. A contract that arrived after the company joined us is news for the staff. */
export function contractSummary(contracts: Dates[], company: { closed_as: unknown; closed_at: string | null }) {
  const joined = company.closed_as === "success" && company.closed_at ? Date.parse(company.closed_at) : Infinity;
  return {
    contract_count: contracts.length,
    latest_contract_on: contracts.map((one) => one.given_on).filter((day) => day !== null).sort().at(-1) ?? null,
    new_contracts: contracts.filter((one) => Date.parse(one.created_at) > joined).length,
  };
}
