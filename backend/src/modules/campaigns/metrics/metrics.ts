import type { CampaignMetrics, Language, MetricsRow, Reward } from "@testabc/shared";
import { db, must } from "../../../core/db/db";
import { getCampaign } from "../service/campaigns.service";

const IGNORED_AFTER_MS = 24 * 60 * 60_000;

export interface MemberResult {
  status: string;
  language: Language;
  sentAt: string | null;
  events: string[];
}

export function countResults(members: MemberResult[], now: number) {
  const empty = (): MetricsRow => ({ sent: 0, opened: 0, joined: 0, ignored: 0, optedOut: 0 });
  const total = empty();
  const byLanguage: Partial<Record<Language, MetricsRow>> = {};
  for (const member of members) {
    if (!member.sentAt) continue;
    const has = (event: string) => member.events.includes(event) || member.status === event;
    const opened = has("opened") || has("joined") || has("opted_out");
    for (const row of [total, (byLanguage[member.language] ??= empty())]) {
      row.sent++;
      if (opened) row.opened++;
      if (has("joined")) row.joined++;
      if (has("opted_out")) row.optedOut++;
      if (!opened && (has("ignored") || now - Date.parse(member.sentAt) > IGNORED_AFTER_MS)) row.ignored++;
    }
  }
  return { total, byLanguage };
}

/** The columns that `resultsOf` needs. */
export const MEMBER_COLUMNS = "status, businesses!inner(is_test), messages(kind, channel, language, sent_at, message_events(event))";
export interface MemberRow {
  status: string;
  businesses: { is_test: boolean };
  messages: { kind: string; channel: string; language: Language; sent_at: string | null; message_events: { event: string }[] }[];
}
/** The channels that reach a person. A preview does not. */
const REACHES = ["email", "shared"];

export function resultsOf(rows: MemberRow[], now = Date.now()) {
  return countResults(rows.filter((row) => row.businesses.is_test).map((row): MemberResult => {
    const first = row.messages.find((m) => m.kind === "first" && m.sent_at && REACHES.includes(m.channel));
    return {
      status: row.status, language: first?.language ?? "en", sentAt: first?.sent_at ?? null,
      events: row.messages.flatMap((m) => m.message_events.map((e) => e.event)),
    };
  }), now);
}

/** Without the price of the kit: the AI reads this, and no message may ever name it. */
export const offerText = (rewards: Reward[]) =>
  rewards.map(({ kind, amount }) => `${kind.replaceAll("_", " ")}${kind !== "joining_kit" && amount > 0 ? ` Rs ${amount}` : ""}`).join(", ");

export async function campaignMetrics(campaignId: string): Promise<CampaignMetrics> {
  const campaign = await getCampaign(campaignId);
  const rows = (await must(db().from("campaign_members").select(MEMBER_COLUMNS).eq("campaign_id", campaignId))) as unknown as MemberRow[];
  return { segment: campaign.segment_name, angle: campaign.angle, offer: offerText(campaign.rewards), ...resultsOf(rows) };
}
