import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { type Candidate, decide, EMAIL_REASON, fillEmpty, GSTIN_REASON, PHONE_REASON, sharesPhone } from "../../../src/modules/leads/duplicateRules/duplicateRules";
import { createTestDb } from "../../database/testDb/testDb";

const candidate = (over: Partial<Candidate>): Candidate =>
  ({ business_id: "old", reason: "same_phone", score: 0.6, gstin: null, ...over });
const incoming = { gstin: null };

describe("decide", () => {
  it("merges the same GSTIN", () =>
    expect(decide(incoming, [candidate({ reason: "same_gstin", score: 0 })])).toEqual({ action: "merge", into: "old" }));
  it("merges the same phone or email with a similar name", () => {
    for (const reason of ["same_phone", "same_email"] as const) expect(decide(incoming, [candidate({ reason })]).action).toBe("merge");
  });
  it("flags the same phone or email with a different name", () => {
    for (const [reason, why] of [["same_phone", PHONE_REASON], ["same_email", EMAIL_REASON]] as const) {
      expect(decide(incoming, [candidate({ reason, score: 0.1 })])).toMatchObject({ action: "create", candidates: [{ reason: why }] });
    }
  });
  it("never merges two different GSTINs, but shows them to a person", () =>
    expect(decide({ ...incoming, gstin: "B" }, [candidate({ gstin: "A" })])).toMatchObject({ action: "create", candidates: [{ reason: GSTIN_REASON }] }));
  it("makes a new company when the GSTIN, phone and email are all unknown", () =>
    expect(decide(incoming, [])).toEqual({ action: "create", candidates: [] }));
});

it("sees that two sources agree when any of their numbers is the same", () => {
  expect(sharesPhone("+919000000002", ["9000000001", "040-23405670, 9000000001, 9000000002"])).toBe(true);
  expect(sharesPhone("9000000003, 9000000001", ["9000000001"])).toBe(true);
  expect(sharesPhone("9000000004", ["9000000001", null])).toBe(false);
  expect(sharesPhone(null, ["9000000001"])).toBe(false);
});

it("fills empty fields and flags a different pincode without overwriting it", () => {
  expect(fillEmpty({ pincode: "506001", email: null }, { pincode: "506002", email: "a@b.in" }))
    .toEqual({ changes: { email: "a@b.in" }, conflicts: ["pincode conflict"] });
});

describe("SQL helpers", () => {
  let db: PGlite;
  beforeAll(async () => { db = await createTestDb(); }, 30_000);
  const add = async (name: string, phone: string | null, gstin: string | null, pincode: string) =>
    (await db.query<{ id: string }>(`insert into businesses (name, name_normalized, phone, gstin, pincode, district)
      values ($1, $1, $2, $3, $4, 'Warangal') returning id`, [name, phone, gstin, pincode])).rows[0]!.id;

  it("finds by GSTIN and phone, and merging keeps both sources and flags conflicts", async () => {
    const keep = await add("sun power", "9876543210", "36ABCDE1234F1Z5", "506001");
    const drop = await add("sun power solutions", "9876543211", null, "506002");
    for (const [id, url] of [[keep, "https://a.example"], [drop, "https://b.example"]]) {
      await db.query("insert into business_sources (business_id, source_url, evidence_text, extracted) values ($1, $2, 'x', '{}')", [id, url]);
    }
    const found = await db.query<{ business_id: string; reason: string }>(
      "select * from find_duplicates('other', null, null, '36ABCDE1234F1Z5', '9876543211')");
    expect(found.rows.map((r) => [r.business_id, r.reason])).toEqual([[keep, "same_gstin"], [drop, "same_phone"]]);

    await db.query("select merge_businesses($1, $2, 'test')", [keep, drop]);
    const kept = await db.query<{ needs_review: boolean; review_reasons: string[]; pincode: string }>(
      "select * from businesses where id = $1", [keep]);
    expect(kept.rows[0]).toMatchObject({ needs_review: true, pincode: "506001" });
    expect([...kept.rows[0]!.review_reasons].sort()).toEqual(["phone conflict", "pincode conflict"]);
    const sources = await db.query("select 1 from business_sources where business_id = $1", [keep]);
    expect(sources.rows).toHaveLength(2);
  });

  it("finds a company by its email, and by its full name in another district", async () => {
    const id = await add("tejas rooftop", null, null, "506003");
    await db.query("update businesses set email = 'a@tejas.in' where id = $1", [id]);
    const find = async (name: string, email: string | null) => (await db.query<{ business_id: string; reason: string }>(
      "select * from find_duplicates($1, 'Pune', null, null, null, $2)", [name, email])).rows.map((r) => [r.business_id, r.reason]);
    expect(await find("other", "a@tejas.in")).toEqual([[id, "same_email"]]);
    expect(await find("tejas rooftop", null)).toEqual([[id, "similar_name"]]);
    expect(await find("tejas rooftop systems", null)).toEqual([]);
  });
});
