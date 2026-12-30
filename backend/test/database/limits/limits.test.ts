import type { PGlite } from "@electric-sql/pglite";
import pg from "pg";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createTestDb, migrationFiles, migrationSql } from "../testDb/testDb";

const USER = "00000000-0000-4000-8000-000000000001";
const INSERT = `insert into campaigns (segment_name, segment_reason, angle, rewards, offer_reason, engineer_count)
  values ('s', 'r', 'a', $1, 'o', $2) returning id, per_engineer, total_cost`;
const APPROVE = "update campaigns set status = 'approved', approved_by = $2 where id = $1";
const offer = (...amounts: number[]) => JSON.stringify(amounts.map((amount) => ({ kind: "training", amount })));

let db: PGlite;
beforeAll(async () => { db = await createTestDb(); }, 30_000);
beforeEach(async () => { await db.exec("truncate campaigns, businesses, members cascade"); });

async function addCampaign(rewards: string, count: number) {
  const { rows } = await db.query<{ id: string; per_engineer: number; total_cost: number }>(INSERT, [rewards, count]);
  return rows[0]!;
}
const approve = (id: string) => db.query(APPROVE, [id, USER]);

async function addMember(campaignId: string, isTest: boolean) {
  const business = await db.query<{ id: string }>(
    "insert into businesses (name, name_normalized, is_test) values ('b', 'b', $1) returning id", [isTest]);
  const member = await db.query<{ id: string }>(
    "insert into campaign_members (campaign_id, business_id) values ($1, $2) returning id", [campaignId, business.rows[0]!.id]);
  return { businessId: business.rows[0]!.id, memberId: member.rows[0]!.id };
}
const send = (memberId: string) => db.query(
  "insert into messages (campaign_member_id, channel, kind, language, body, sent_at) values ($1, 'email', 'first', 'en', 'x', now())", [memberId]);

describe("offer limits", () => {
  it("allows exactly Rs 1,000 per engineer and calculates the cost", async () => {
    expect(await addCampaign(offer(600, 400), 10)).toMatchObject({ per_engineer: 1000, total_cost: 10_000 });
  });
  it("refuses Rs 1,001 per engineer", () =>
    expect(addCampaign(offer(600, 401), 1)).rejects.toThrow("OVER_PER_ENGINEER_LIMIT"));
  it("allows exactly Rs 1,00,000 in total", async () => {
    await approve((await addCampaign(offer(1000), 60)).id);
    await approve((await addCampaign(offer(1000), 40)).id);
  });
  it("refuses Rs 1,00,001 in total", async () => {
    await approve((await addCampaign(offer(1000), 60)).id);
    await approve((await addCampaign(offer(1000), 39)).id);
    const last = await addCampaign(offer(7), 143); // 99,000 + 1,001
    await expect(approve(last.id)).rejects.toThrow("OVER_TOTAL_BUDGET");
  });
  it.each([-1, 10.5])("refuses an amount of %s", (amount) =>
    expect(addCampaign(offer(amount), 1)).rejects.toThrow("INVALID_REWARD_AMOUNT"));
});

describe("approval", () => {
  it("locks the offer and the messages", async () => {
    const { id } = await addCampaign(offer(100), 1);
    await db.query("insert into campaign_templates (campaign_id, language, kind, body) values ($1, 'en', 'first', 'x')", [id]);
    await approve(id);
    await expect(db.query("update campaigns set engineer_count = 2 where id = $1", [id])).rejects.toThrow("APPROVED_CAMPAIGN_IS_LOCKED");
    await expect(db.query("update campaign_templates set body = 'y'")).rejects.toThrow("APPROVED_CAMPAIGN_IS_LOCKED");
  });
  it("is needed before anything is sent", async () => {
    const { id } = await addCampaign(offer(100), 1);
    const { memberId } = await addMember(id, true);
    await expect(send(memberId)).rejects.toThrow("NOT_APPROVED");
  });
});

describe("sending", () => {
  it("allows a tester once, and refuses a real business and an opted-out tester", async () => {
    const { id } = await addCampaign(offer(100), 1);
    await approve(id);
    const tester = await addMember(id, true);
    const real = await addMember(id, false);
    const gone = await addMember(id, true);
    await db.query("update businesses set opted_out_at = now() where id = $1", [gone.businessId]);
    await send(tester.memberId);
    await expect(send(tester.memberId)).rejects.toThrow(/duplicate key/);
    await expect(send(real.memberId)).rejects.toThrow("REAL_BUSINESS_CANNOT_BE_MESSAGED");
    await expect(send(gone.memberId)).rejects.toThrow("OPTED_OUT");
  });
});

// In-memory Postgres has one connection, so a real race needs a real, empty database.
const url = process.env.TEST_DATABASE_URL;
it.skipIf(!url)("two approvals at the same time cannot pass Rs 1,00,000 together", async () => {
  const schema = `test_abc_${Date.now()}`;
  const connect = async () => {
    const client = new pg.Client({ connectionString: url });
    await client.connect();
    await client.query(`set search_path to ${schema}, public, extensions`);
    return client;
  };
  const admin = await connect();
  const [a, b] = await Promise.all([connect(), connect()]);
  try {
    await admin.query(`create schema ${schema}`);
    // Everything after this heading changes the public schema, which is not ours here.
    await admin.query(migrationSql.split("ACCESS\n")[0] ?? "");
    // The total of today. Its part about kits needs tables that are not in this schema.
    await admin.query(migrationFiles().find((sql) => sql.includes("018_total_budget.sql"))!.split("KITS\n")[0]!);
    const ids: string[] = [];
    for (let i = 0; i < 2; i++) ids.push((await admin.query(INSERT, [offer(1000), 60])).rows[0].id);
    const results = await Promise.allSettled([a.query(APPROVE, [ids[0], USER]), b.query(APPROVE, [ids[1], USER])]);
    expect(results.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
  } finally {
    await Promise.all([a.end(), b.end()]);
    await admin.query(`drop schema if exists ${schema} cascade`);
    await admin.end();
  }
}, 30_000);
