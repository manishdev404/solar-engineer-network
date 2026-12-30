import { isMapUrl, type Language, memberGroup, type MemberGroup } from "@testabc/shared";
import { db, must } from "../../../core/db/db";
import { loadEnv } from "../../../core/env/env";
import { latestAnswer } from "../latestAnswer/latestAnswer";

const MAX_LISTS = 2;
interface Source { source_url: string; data_sources: { name: string } | null }
interface Business {
  id: string; name: string; district: string | null; kind: string; latest_verdict: string | null; is_test: boolean; copy_of: string | null; email: string | null;
  language: Language | null; opted_out_at: string | null; closed_as: string | null;
  response: string | null; responded_at: string | null;
}
interface Row {
  id: string; token: string; status: string; hold_reason: string | null; response: string | null; response_text: string | null; responded_at: string | null;
  businesses: Business & { business_sources: Source[] };
}
export interface CampaignMember extends Omit<Row, "businesses" | "token"> {
  group: MemberGroup; business: Business; found: string | null;
  /** The private link. Only a test entry of an approved campaign has one. */
  link: string | null;
}

/** Where we found a company, in words that can stand in a message. */
export function foundOn(sources: Source[]): string | null {
  const lists = [...new Set(sources.flatMap(({ data_sources }) => (data_sources ? [data_sources.name] : [])))];
  if (lists.length > 0) return lists.slice(0, MAX_LISTS).join(", ");
  return sources.some(({ source_url }) => isMapUrl(source_url)) ? "Overture Maps" : null;
}

export const linkOf = (token: string) => new URL(`/register/${token}`, loadEnv().UI_URL).href;

export async function campaignMembers(campaign: { id: string; status: string; approved_at?: string | null }): Promise<CampaignMember[]> {
  const rows = await must(db().from("campaign_members")
    .select(`id, token, status, hold_reason, response, response_text, responded_at, businesses(id, name, district, kind, latest_verdict, is_test, copy_of, email, language,
      opted_out_at, closed_as, response, responded_at, business_sources(source_url, data_sources(name)))`)
    .eq("campaign_id", campaign.id).order("id")) as unknown as Row[];
  const open = ["approved", "sent"].includes(campaign.status);
  return rows.map(({ token, businesses: { business_sources, ...business }, ...note }) => ({ row: { ...note, response: latestAnswer(note, business, campaign.approved_at ?? null) }, token, business, business_sources })).map(({ row, token, business, business_sources }) => ({
    ...row, business, found: business.is_test ? null : foundOn(business_sources), link: open && business.is_test ? linkOf(token) : null,
    group: memberGroup({ status: row.status, response: row.response, optedOut: business.opted_out_at !== null, closedAs: business.closed_as }),
  })).sort((a, b) => Number(b.business.is_test) - Number(a.business.is_test) || a.business.name.localeCompare(b.business.name));
}
