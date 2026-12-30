import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, expect, it } from "vitest";
import { createTestDb } from "../../database/testDb/testDb";

let pg: PGlite;
beforeAll(async () => { pg = await createTestDb(); }, 60_000);

const add = async (name: string, isTest = false, extra = "null") => (await pg.query<{ id: string }>(
  `insert into businesses (name, name_normalized, is_test, email, opted_out_at) values ('${name}', '${name}', ${isTest}, '${name}@x.in', ${extra}) returning id`)).rows[0]!.id;
const send = (id: string, by: string) => pg.query(
  "insert into lead_emails (business_id, direction, sent_by, address, subject, body, sent_at, approved_at) values ($1, 'out', $2, 'x', 's', 'b', now(), now())", [id, by]);
const draft = (id: string) => pg.query("insert into lead_emails (business_id, direction, address, subject, body) values ($1, 'out', 'x', 's', 'b')", [id]);

it("lets nobody email a real business, or a tester that opted out", async () => {
  const [real, tester, gone] = [await add("real"), await add("tester", true), await add("gone", true, "now()")];
  for (const by of ["app", "person"]) await expect(send(real, by)).rejects.toThrow("REAL_BUSINESS_CANNOT_BE_MESSAGED");
  await send(tester, "app");
  await expect(send(gone, "app")).rejects.toThrow("OPTED_OUT");
});

it("checks a draft at the moment it is sent, and allows one draft per lead", async () => {
  const real = await add("draft");
  await draft(real);
  await expect(draft(real)).rejects.toThrow(/lead_emails_one_draft/);
  await expect(pg.query("update lead_emails set sent_at = now(), sent_by = 'app' where business_id = $1", [real])).rejects.toThrow("EMAIL_NOT_APPROVED");
  await expect(pg.query("update lead_emails set sent_at = now(), sent_by = 'app', approved_at = now() where business_id = $1", [real])).rejects.toThrow("REAL_BUSINESS");
  await expect(pg.query("update lead_emails set sent_at = now() where business_id = $1", [real])).rejects.toThrow("SENDER_REQUIRED");
});

it("moves the emails and the answer when two records are merged", async () => {
  const [keep, drop] = [await add("keep", true), await add("drop", true)];
  await send(drop, "app");
  await draft(drop);
  await draft(keep);
  await pg.query("update businesses set responded_at = now(), response = 'interested', response_level = 'high' where id = $1", [drop]);
  await pg.query("select merge_businesses($1, $2, 'me')", [keep, drop]);
  const { rows } = await pg.query("select response, response_level from businesses where id = $1", [keep]);
  expect(rows[0]).toEqual({ response: "interested", response_level: "high" });
  expect((await pg.query("select 1 from lead_emails where business_id = $1", [keep])).rows).toHaveLength(2);
});

it("keeps one test copy for each real company, and never marks a real one as a copy", async () => {
  const real = await add("original");
  const copy = (name: string, isTest = true) => pg.query("insert into businesses (name, name_normalized, is_test, copy_of) values ($1, $1, $2, $3)", [name, isTest, real]);
  await expect(copy("wrong", false)).rejects.toThrow(/check constraint/);
  await copy("first copy");
  await expect(copy("second copy")).rejects.toThrow(/copy_of/);
  // The company itself is still refused, also when it has a copy.
  await expect(send(real, "app")).rejects.toThrow("REAL_BUSINESS_CANNOT_BE_MESSAGED");
  await pg.query("delete from businesses where id = $1", [real]);
  expect((await pg.query("select 1 from businesses where name = 'first copy'")).rows).toEqual([]);
});
