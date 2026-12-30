import { readFileSync } from "node:fs";
import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, it } from "vitest";
import { createTestDb } from "../testDb/testDb";

let db: PGlite;
beforeAll(async () => { db = await createTestDb(); }, 60_000);
afterAll(async () => { await db.close(); });

async function invite(isTest: boolean, approved: boolean): Promise<string> {
  const { rows: [row] } = await db.query<{ id: string; campaign: string }>(`
    with b as (insert into businesses (name, name_normalized, is_test) values ('a', 'a', ${isTest}) returning id),
      c as (insert into campaigns (segment_name, segment_reason, angle, rewards, offer_reason, engineer_count) values ('s', 'r', 'a', '[{"kind":"training","amount":0}]', 'o', 1) returning id)
    insert into campaign_members (campaign_id, business_id) select c.id, b.id from b, c returning id, campaign_id as campaign`);
  if (approved) await db.query("update campaigns set status = 'approved', approved_by = gen_random_uuid() where id = $1", [row!.campaign]);
  return row!.id;
}
const share = (id: string) => db.query("insert into messages (campaign_member_id, channel, kind, language, body, sent_at) values ($1, 'shared', 'first', 'en', 'x', now())", [id]);

it("guards a shared message like a sent one", async () => {
  await share(await invite(true, true));
  await expect(share(await invite(true, false))).rejects.toThrow("NOT_APPROVED");
  await expect(share(await invite(false, true))).rejects.toThrow("REAL_BUSINESS_CANNOT_BE_MESSAGED");
});

it("keeps a lesson once and only for a known prompt", async () => {
  const add = (area: string, text: string) => db.query("insert into lessons (area, instruction, because, signal) values ($1, $2, '1', 's')", [area, text]);
  await add("campaign", "Be short.");
  await expect(add("campaign", "be short.")).rejects.toThrow(/lessons_once/);
  await expect(add("score", "Be kind.")).rejects.toThrow(/check constraint/);
});

it("can be run twice", async () => {
  await db.exec(readFileSync(new URL("../../../../supabase/migrations/010_learning.sql", import.meta.url), "utf8"));
});
