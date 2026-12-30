import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { createTestDb } from "../testDb/testDb";

let db: PGlite;
type Row = Record<string, unknown>;
const one = async (sql: string, values: unknown[] = []) => (await db.query<Row>(sql, values)).rows[0]!;
let number = 0;
beforeAll(async () => { db = await createTestDb(); }, 60_000);
beforeEach(async () => { await db.exec("truncate campaigns, members, kits_given, businesses cascade"); });
afterAll(async () => { await db.close(); });

const KIT = { kind: "joining_kit", amount: 954 };
async function campaign(rewards: object[], count: number, approved = true): Promise<string> {
  const { id } = await one("insert into campaigns (segment_name, segment_reason, angle, rewards, offer_reason, engineer_count) values ('s', 'r', 'a', $1, 'o', $2) returning id", [JSON.stringify(rewards), count]);
  if (approved) await db.query("update campaigns set status = 'approved', approved_by = gen_random_uuid() where id = $1", [id]);
  return id as string;
}
async function invite(campaignId: string, isTest = true) {
  const name = `c${++number}`;
  const { id: business } = await one("insert into businesses (name, name_normalized, is_test) values ($1, $1, $2) returning id", [name, isTest]);
  const { id } = await one("insert into campaign_members (campaign_id, business_id) values ($1, $2) returning id", [campaignId, business]);
  const { token } = await one("insert into registrations (business_id) values ($1) returning token", [business]);
  return { id: id as string, business: business as string, token: token as string };
}
const register = async ({ id, token }: { id: string; token: string }) => (await one("select register_invited($1, $2, $3, $4, $5) as id", [id, token,
  { name: "Surya", name_normalized: "surya", kind: "contractor", phone: String(9_100_000_000 + ++number), email: "a@example.com", website: null, gstin: null, address: "1 Main Road", district: "Warangal", state: "Telangana", pincode: "506002", services: ["Rooftop"], metadata: "" },
  { full_name: "Asha Rao", display_name: "Asha", consent_text: "yes" }, JSON.stringify([{ reason: "joined", points: 50 }])])).id as string;
const give = (member: string) => one("insert into kits_given (member_id) values ($1) returning cost, campaign_id", [member]);
const used = async () => (await one("select committed_budget() as n")).n;

it("registers from a campaign link in one step, and counts the join", async () => {
  const id = await campaign([KIT], 5);
  const guest = await invite(id);
  await db.query("insert into messages (campaign_member_id, channel, kind, language, body, sent_at) values ($1, 'shared', 'first', 'en', 'b', now())", [guest.id]);
  const member = await register(guest);
  expect(await one("select campaign_id, campaign_member_id, business_id from members where id = $1", [member])).toEqual({ campaign_id: id, campaign_member_id: guest.id, business_id: guest.business });
  expect((await one("select status from campaign_members where id = $1", [guest.id])).status).toBe("joined");
  expect((await one("select closed_as from businesses where id = $1", [guest.business])).closed_as).toBe("success");
  expect((await one("select event from message_events where event = 'joined'")).event).toBe("joined");
  await expect(register(guest)).rejects.toThrow("ALREADY_REGISTERED");
});

it("saves nothing when the campaign is a draft or the company is real", async () => {
  await expect(register(await invite(await campaign([KIT], 5, false)))).rejects.toThrow("NOT_APPROVED");
  const real = await invite(await campaign([KIT], 5), false);
  await expect(register(real)).rejects.toThrow("ONLY_TESTERS");
  expect((await one("select status from campaign_members where id = $1", [real.id])).status).toBe("pending");
  expect((await one("select count(*)::int as n from members")).n).toBe(0);
});

it("does not count a kit twice when the campaign has paid for it", async () => {
  const id = await campaign([KIT], 2);
  expect(await used()).toBe(1908);
  for (let i = 0; i < 2; i++) expect(await give(await register(await invite(id)))).toEqual({ cost: 954, campaign_id: id });
  expect(await used()).toBe(1908);
  // The offer was for two. The third one is paid for from the total budget.
  expect(await give(await register(await invite(id)))).toEqual({ cost: 954, campaign_id: null });
  expect(await used()).toBe(2862);
  expect((await one("select committed_budget($1) as n", [id])).n).toBe(954);
});

it("keeps room for the kits when a campaign gives paid extras", async () => {
  const id = await campaign([KIT, { kind: "training", amount: 40 }], 1);
  const member = await register(await invite(id));
  await give(member);
  const reward = (amount: number) => db.query("insert into rewards_issued (member_id, campaign_id, kind, amount) values ($1, $2, 'training', $3)", [member, id, amount]);
  await expect(reward(41)).rejects.toThrow(/OVER_CAMPAIGN_BUDGET/);
  await reward(40);
  await expect(reward(1)).rejects.toThrow(/OVER_/);
});

it("still refuses more than Rs 1,000 for one engineer and Rs 1,00,000 in total", async () => {
  await expect(campaign([KIT, { kind: "training", amount: 47 }], 1)).rejects.toThrow("OVER_PER_ENGINEER_LIMIT");
  await campaign([KIT], 104);
  await expect(campaign([KIT], 1)).rejects.toThrow("OVER_TOTAL_BUDGET");
});

it("keeps the versions of a segment apart, and forgets the choice when a version goes", async () => {
  const id = await campaign([KIT], 1, false);
  const add = (n: number) => one("insert into campaign_versions (campaign_id, number, angle, subject, body) values ($1, $2, 'a', 's', 'b') returning id", [id, n]);
  const { id: version } = await add(1);
  await expect(add(1)).rejects.toThrow(/duplicate/);
  await expect(add(11)).rejects.toThrow(/check/);
  await db.query("update campaigns set version_id = $2 where id = $1", [id, version]);
  await db.query("delete from campaign_versions where id = $1", [version]);
  expect((await one("select version_id from campaigns where id = $1", [id])).version_id).toBeNull();
});
