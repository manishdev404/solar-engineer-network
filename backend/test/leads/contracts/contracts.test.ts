import { PGlite } from "@electric-sql/pglite";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { beforeAll, expect, it } from "vitest";
import { contractSummary } from "../../../src/modules/leads/contracts/contracts";
import { createTestDb, migrationFiles, rolesSql } from "../../database/testDb/testDb";

let pg: PGlite;
beforeAll(async () => { pg = await createTestDb(); }, 60_000);

const company = async (name: string) => (await pg.query<{ id: string }>(
  "insert into businesses (name, name_normalized) values ($1, $1) returning id", [name])).rows[0]!.id;
const contract = (id: string, evidence: string) => pg.query(
  "insert into contracts (business_id, listed_name, source_url, evidence_text) values ($1, 'x', 'https://list.example/', $2) on conflict do nothing", [id, evidence]);
const count = async (id: string) => (await pg.query("select 1 from contracts where business_id = $1", [id])).rows.length;

it("keeps any number of contracts of one company, and each entry once", async () => {
  const id = await company("many");
  for (let i = 0; i < 60; i++) await contract(id, `entry ${i}`);
  await contract(id, "entry 1");
  expect(await count(id)).toBe(60);
});

it("moves the contracts when two records are merged, and never doubles one", async () => {
  const [keep, drop] = [await company("keep"), await company("drop")];
  await contract(keep, "same");
  await contract(drop, "same");
  await contract(drop, "other");
  await pg.query("select merge_businesses($1, $2, 'me')", [keep, drop]);
  expect([await count(keep), await count(drop)]).toEqual([2, 0]);
});

it("turns the entries that were read before into contracts, and can run twice", async () => {
  const old = new PGlite({ extensions: { pg_trgm } });
  await old.exec(rolesSql);
  const files = migrationFiles();
  await old.exec(files.slice(0, 6).join("\n"));
  await old.exec(`
    insert into data_sources (id, name, url, kind) values ('11111111-1111-4111-8111-111111111111', 'List', 'https://list.example/', 'pdf');
    insert into businesses (id, name, name_normalized) values ('22222222-2222-4222-8222-222222222222', 'Surya', 'surya');
    insert into business_sources (business_id, data_source_id, source_url, evidence_text, extracted) values
      ('22222222-2222-4222-8222-222222222222', '11111111-1111-4111-8111-111111111111', 'https://list.example/', '1 Surya', '{"name": "M/s Surya", "metadata": "Class: A"}'),
      ('22222222-2222-4222-8222-222222222222', null, 'https://surya.example/', 'Surya', '{"name": "Surya"}');`);
  for (let i = 0; i < 2; i++) await old.exec(files[6]!);
  expect((await old.query("select listed_name, details, evidence_text from contracts")).rows).toEqual([{ listed_name: "M/s Surya", details: "Class: A", evidence_text: "1 Surya" }]);
}, 60_000);

it("calls a contract new only when it arrived after the company joined us", () => {
  const contracts = [{ given_on: "2024-05-01", created_at: "2026-01-01T00:00:00Z" }, { given_on: null, created_at: "2026-03-01T00:00:00Z" }];
  expect(contractSummary(contracts, { closed_as: null, closed_at: null })).toEqual({ contract_count: 2, latest_contract_on: "2024-05-01", new_contracts: 0 });
  expect(contractSummary(contracts, { closed_as: "success", closed_at: "2026-02-01T00:00:00Z" }).new_contracts).toBe(1);
  expect(contractSummary(contracts, { closed_as: "declined", closed_at: "2026-02-01T00:00:00Z" }).new_contracts).toBe(0);
});

it("counts entries, companies and failures of each list and state", async () => {
  const list = "33333333-3333-4333-8333-333333333333";
  await pg.query("insert into data_sources (id, name, url, kind, department) values ($1, 'List 2', 'https://two.example/', 'pdf', 'TGREDCO')", [list]);
  const [full, half] = [await company("full"), await company("half")];
  await pg.query("update businesses set phone='9', email='a@b.in', address='x', district='Pune', state='Maharashtra', pincode='411045', latest_verdict='strong' where id = $1", [full]);
  await pg.query("update businesses set state='Maharashtra' where id = $1", [half]);
  for (const [id, evidence] of [[full, "1"], [full, "2"], [half, "3"]]) {
    await pg.query("insert into contracts (business_id, data_source_id, listed_name, source_url, evidence_text) values ($1, $2, 'x', 'https://two.example/', $3)", [id, list, evidence]);
  }
  expect((await pg.query("select * from dataset_numbers where data_source_id = $1", [list])).rows)
    .toEqual([{ data_source_id: list, state: "Maharashtra", entries: 3, companies: 2, failures: 1 }]);
});
