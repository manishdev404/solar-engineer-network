import { readFileSync } from "node:fs";
import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, it } from "vitest";
import { createTestDb } from "../testDb/testDb";

let db: PGlite;
beforeAll(async () => { db = await createTestDb(); }, 60_000);
afterAll(async () => { await db.close(); });

type Row = Record<string, unknown>;
const one = async (sql: string, values: unknown[] = []) => (await db.query<Row>(sql, values)).rows[0]!;
let count = 0;
async function company(extra: Row = {}): Promise<{ id: string; token: string }> {
  const name = `c${++count}`;
  const row: Row = { name, name_normalized: name, is_test: true, phone: "9000000000", metadata: "Class: A", ...extra };
  const columns = Object.keys(row);
  const { id } = await one(`insert into businesses (${columns}) values (${columns.map((_, i) => `$${i + 1}`)}) returning id`, Object.values(row));
  const { token } = await one("insert into registrations (business_id) values ($1) returning token", [id]);
  return { id: id as string, token: token as string };
}
const details = (phone: string, extra: Row = {}) => ({
  name: "Surya Solar", name_normalized: "surya solar", kind: "contractor", phone, email: "a@x.in", website: null, gstin: null, address: "1 Main Road",
  district: "Warangal", state: "Telangana", pincode: "506002", services: ["Rooftop", "Pumps"], metadata: "Confirmed", ...extra,
});
const points = [{ reason: "joined", points: 50 }, { reason: "completed skills", points: 20 }];
const register = async (token: string, values: Row) => (await one("select register_partner($1, $2, $3, $4) as id",
  [token, values, { full_name: "Asha Rao", display_name: "Asha", consent_text: "yes" }, JSON.stringify(points)])).id as string;

it("updates the company that is there, makes no second one, and puts it on the leaderboard", async () => {
  const { id, token } = await company({ needs_review: true, review_reasons: ["phone conflict"], website: "https://old.in/" });
  const before = await one("select count(*)::int as n from businesses");
  const member = await register(token, details("9000000001"));
  expect(await one("select count(*)::int as n from businesses")).toEqual(before);
  expect(await one("select * from businesses where id = $1", [id])).toMatchObject({
    name: "Surya Solar", phone: "9000000001", website: null, services: ["Rooftop", "Pumps"], district: "Warangal",
    closed_as: "success", needs_review: false, review_reasons: [], email_step: null,
  });
  expect(await one("select * from members where id = $1", [member])).toMatchObject({ business_id: id, display_name: "Asha", phone: "9000000001", chat_token: expect.any(String) });
  expect(await one("select display_name, points from leaderboard where district = 'Warangal' and display_name = 'Asha'")).toEqual({ display_name: "Asha", points: 70 });
  expect((await one("select detail from audit_log where action = 'register' and entity_id = $1", [id])).detail).toMatchObject({ before: { phone: "9000000000" }, after: { phone: "9000000001" } });
  await expect(register(token, details("9000000001"))).rejects.toThrow("ALREADY_REGISTERED");
});

it("refuses a real business, an unknown link and somebody who opted out, and changes nothing", async () => {
  const real = await company({ is_test: false });
  await expect(register(real.token, details("9000000002"))).rejects.toThrow("ONLY_TESTERS");
  await expect(register((await company({ opted_out_at: "2026-12-29" })).token, details("9000000002"))).rejects.toThrow("OPTED_OUT");
  await expect(register("6f1c1f0e-8a43-4a52-9d6b-0b6f3f1d2c3a", details("9000000002"))).rejects.toThrow("BAD_LINK");
  expect(await one("select phone, closed_as from businesses where id = $1", [real.id])).toEqual({ phone: "9000000000", closed_as: null });
});

it("saves nothing at all when the GSTIN or the phone number belongs to somebody else", async () => {
  await company({ gstin: "36ABCDE1234F1Z5" });
  const { id, token } = await company();
  await expect(register(token, details("9000000003", { gstin: "36ABCDE1234F1Z5" }))).rejects.toThrow(/businesses_gstin_live/);
  await expect(register(token, details("9000000001"))).rejects.toThrow(/members_phone_key/);
  expect(await one("select name from businesses where id = $1", [id])).not.toEqual({ name: "Surya Solar" });
  expect(await one("select registered_at from registrations where token = $1", [token])).toEqual({ registered_at: null });
  await register(token, details("9000000003"));
});

it("keeps one member with the same points when somebody joined with a campaign first", async () => {
  const { id, token } = await company();
  const campaign = await one(`insert into campaigns (segment_name, segment_reason, angle, rewards, offer_reason, engineer_count) values ('s', 'r', 'a', '[{"kind":"training","amount":0}]', 'o', 1) returning id`);
  const invite = await one("insert into campaign_members (campaign_id, business_id) values ($1, $2) returning id", [campaign.id, id]);
  const member = await one("insert into members (campaign_member_id, full_name, display_name, phone, district, consent_text, consent_at) values ($1, 'A', 'A', '9000000004', 'Pune', 'c', now()) returning id", [invite.id]);
  await db.query("insert into point_events (member_id, reason, points) values ($1, 'joined', 50)", [member.id]);
  expect(await register(token, details("9000000004"))).toBe(member.id);
  expect(await one("select sum(points)::int as points from point_events where member_id = $1", [member.id])).toEqual({ points: 70 });
});

it("follows a merge to the company that stays", async () => {
  const [keep, drop] = [(await one("insert into businesses (name, name_normalized, is_test) values ('k', 'k', true) returning id")).id, await company()];
  await db.query("select merge_businesses($1, $2, 'me')", [keep, drop.id]);
  await register(drop.token, details("9000000005"));
  expect(await one("select name, closed_as from businesses where id = $1", [keep])).toEqual({ name: "Surya Solar", closed_as: "success" });
});

it("takes a chat message from one writer only, and lets only the backend register a partner", async () => {
  await db.query("insert into chat_messages (staff_id, body) values (gen_random_uuid(), 'hello')");
  await expect(db.query("insert into chat_messages (body) values ('nobody')")).rejects.toThrow(/one_writer/);
  await expect(db.query("insert into chat_messages (staff_id, body) values (gen_random_uuid(), '')")).rejects.toThrow(/check constraint/);
  await db.exec("set role service_role");
  await db.query("insert into chat_messages (staff_id, body) values (gen_random_uuid(), 'as the backend')");
  await db.exec("reset role; set role anon");
  await expect(register("6f1c1f0e-8a43-4a52-9d6b-0b6f3f1d2c3a", details("9000000006"))).rejects.toThrow(/permission denied/);
  await db.exec("reset role");
});

it("can be run twice", async () => {
  await db.exec(readFileSync(new URL("../../../../supabase/migrations/012_partners.sql", import.meta.url), "utf8"));
});
