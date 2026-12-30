import { readFileSync } from "node:fs";
import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, beforeEach, expect, it } from "vitest";
import { createTestDb } from "../testDb/testDb";

let db: PGlite;
type Row = Record<string, unknown>;
const one = async (sql: string, values: unknown[] = []) => (await db.query<Row>(sql, values)).rows[0]!;
let phone = 9_000_000_000;
const member = async () => (await one("insert into members (full_name, display_name, phone, district, consent_text, consent_at) values ('A', 'A', $1, 'Pune', 'c', now()) returning id", [String(++phone)])).id as string;
const give = (id: string) => one("insert into kits_given (member_id) values ($1) returning items, cost", [id]);
const setKit = (price: number, delivery = 0) => db.query("update joining_kit set items = $1, delivery = $2", [JSON.stringify([{ name: "Bag", price }]), delivery]);
async function campaign(amount: number, count: number): Promise<string> {
  const { id } = await one("insert into campaigns (segment_name, segment_reason, angle, rewards, offer_reason, engineer_count) values ('s', 'r', 'a', $1, 'o', $2) returning id",
    [JSON.stringify([{ kind: "referral_bonus", amount }]), count]);
  return id as string;
}
const approve = (id: string) => db.query("update campaigns set status = 'approved', approved_by = gen_random_uuid() where id = $1", [id]);
const reward = (memberId: string, campaignId: string, amount: number, kind = "referral_bonus") =>
  db.query("insert into rewards_issued (member_id, campaign_id, kind, amount) values ($1, $2, $3, $4)", [memberId, campaignId, kind, amount]);

beforeAll(async () => { db = await createTestDb(); }, 60_000);
beforeEach(async () => { await db.exec("truncate campaigns, members, kits_given cascade"); });

it("starts with a kit under Rs 1,000, and gives one kit to one member at the price of the day", async () => {
  expect((await one("select cost from joining_kit")).cost).toBe(954);
  const id = await member();
  expect(await give(id)).toEqual({ items: ["T-shirt", "Water bottle", "Bag", "Cap", "Notebook and pen"], cost: 954 });
  await expect(give(id)).rejects.toThrow(/member_id/);
  await db.query("update kits_given set cost = 1, posted_at = now()");
  expect(await one("select cost, posted_at from kits_given")).toEqual({ cost: 954, posted_at: expect.any(Date) });
});

it("allows exactly Rs 1,000 with delivery, and no rupee more", async () => {
  await setKit(900, 100);
  await expect(setKit(900, 101)).rejects.toThrow("OVER_PER_ENGINEER_LIMIT");
  await expect(setKit(-1)).rejects.toThrow("INVALID_REWARD_AMOUNT");
});

it("counts the kit and the rewards of a campaign together, in both orders", async () => {
  await setKit(900);
  const id = await campaign(200, 5);
  await approve(id);
  const [first, second] = [await member(), await member()];
  await give(first);
  await reward(first, id, 100);
  await expect(reward(first, id, 1)).rejects.toThrow("OVER_PER_ENGINEER_LIMIT");
  await reward(second, id, 101);
  await expect(give(second)).rejects.toThrow("OVER_PER_ENGINEER_LIMIT");
  const third = await member();
  await reward(third, id, 0, "joining_kit");
  await expect(give(third)).rejects.toThrow("HAS_A_KIT");
});

it("keeps campaigns and kits together inside Rs 1,00,000", async () => {
  await setKit(1000);
  await approve(await campaign(1000, 98));
  await give(await member());
  const last = await campaign(500, 3);
  await expect(approve(last)).rejects.toThrow("OVER_TOTAL_BUDGET");
  await give(await member());
  await expect(give(await member())).rejects.toThrow("OVER_TOTAL_BUDGET");
});

it("can be run twice without changing the kit that was saved", async () => {
  await setKit(500);
  await db.exec(readFileSync(new URL("../../../../supabase/migrations/013_joining_kit.sql", import.meta.url), "utf8"));
  expect((await one("select cost from joining_kit")).cost).toBe(500);
});
