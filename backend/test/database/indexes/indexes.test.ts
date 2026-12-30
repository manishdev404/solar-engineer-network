import { afterAll, beforeAll, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { createTestDb } from "../testDb/testDb";

let db: PGlite;
beforeAll(async () => {
  db = await createTestDb();
  await db.exec(`
    insert into data_sources (id, name, url, kind, state) select gen_random_uuid(), 'List ' || n, 'https://l.example/' || n, 'html', 'Telangana' from generate_series(1, 40) n;
    insert into runs (goal, plan, created_at) select 'g' || n, jsonb_build_object('datasetId', 'd' || (n % 200)), now() - n * interval '1 minute' from generate_series(1, 4000) n;
    insert into businesses (name, name_normalized, district, pincode, trust_score, updated_at)
      select 'Firm ' || n, 'firm ' || n, 'District ' || (n % 80), (400000 + n % 900)::text, 1 + n % 100, now() - n * interval '1 minute' from generate_series(1, 6000) n;
    insert into business_sources (business_id, source_url, evidence_text, extracted) select id, 'https://s.example/' || name_normalized, 'x', '{}' from businesses;
    analyze;`);
}, 60_000);
afterAll(async () => { await db.close(); });

const planOf = async (sql: string) => (await db.query<{ "QUERY PLAN": string }>(`explain ${sql}`)).rows.map((row) => row["QUERY PLAN"]).join("\n");

it("answers the most common questions from an index", async () => {
  const live = "select * from businesses where merged_into is null";
  const questions: Record<string, string> = {
    businesses_leads_page: `${live} order by trust_score desc nulls last, name, id limit 10`,
    businesses_failures_page: `${live} order by updated_at, name, id limit 10`,
    businesses_district: `${live} and district in ('District 7')`,
    businesses_pincode: `${live} and pincode = '400007'`,
    business_sources_url: "select * from business_sources where source_url in ('https://s.example/firm 5')",
    runs_newest: "select * from runs order by created_at desc limit 20",
    runs_list: "select * from runs where plan->>'datasetId' = 'd7' and created_at > now() - interval '1 year'",
  };
  for (const [index, sql] of Object.entries(questions)) expect(await planOf(sql), index).toContain(index);
});

it("can be run twice", async () => {
  await db.exec(readFileSync(new URL("../../../../supabase/migrations/009_indexes.sql", import.meta.url), "utf8"));
});
