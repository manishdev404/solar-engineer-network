import type { ExtractedBusiness } from "@testabc/shared";
import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, expect, it } from "vitest";
import { otherValues, unusedValues } from "../../../src/modules/leads/leftovers/leftovers";
import { createTestDb } from "../../database/testDb/testDb";

const read = (over: Partial<ExtractedBusiness>): ExtractedBusiness => ({
  name: "A", kind: null, gstin: null, phone: null, email: null, website: null, address: null, district: null, state: null,
  registeredState: null, pincode: null, services: null, metadata: null, contract: null, evidenceText: "A", sourceUrl: "https://a.example", ...over,
});

it("keeps a second phone number and values that are not valid", () => {
  expect(unusedValues(read({ phone: "9876543210 / 9876543211", pincode: "5060" }), { phone: "9876543210", pincode: null }))
    .toBe("Listed phone: 9876543210 / 9876543211\nListed PIN code: 5060");
  expect(unusedValues(read({ phone: "+91 98765-43210" }), { phone: "9876543210" })).toBe("");
});

it("keeps the value that another source gives", () =>
  expect(otherValues({ name: "Sun Power", phone: "1", email: null, address: "Main Road" },
    { name: "SUN POWER", phone: "2", email: "a@b.in", address: "Ring Road" })).toBe("Other phone: 2\nOther address: Ring Road"));

let db: PGlite;
beforeAll(async () => { db = await createTestDb(); }, 30_000);

it("joins the metadata of merged businesses without repeated lines", async () => {
  const add = async (phone: string, metadata: string) => (await db.query<{ id: string }>(
    "insert into businesses (name, name_normalized, phone, metadata) values ('Sun', 'sun', $1, $2) returning id", [phone, metadata])).rows[0]!.id;
  const keep = await add("9876543210", "Class: A\nCapacity: 50 kW");
  const drop = await add("9876543211", "Class: A\nSince: 2015");
  await db.query("select merge_businesses($1, $2, 'test')", [keep, drop]);
  const { rows } = await db.query<{ metadata: string }>("select metadata from businesses where id = $1", [keep]);
  expect(rows[0]?.metadata).toBe("Class: A\nCapacity: 50 kW\nSince: 2015\nOther phone: 9876543211");
});

it("starts empty for businesses and members", async () => {
  const { rows } = await db.query("select column_default from information_schema.columns where column_name = 'metadata' and table_name in ('businesses', 'members')");
  expect(rows).toEqual([{ column_default: "''::text" }, { column_default: "''::text" }]);
});
