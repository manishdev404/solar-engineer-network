import { createClient } from "@supabase/supabase-js";
import { beforeEach, expect, it, vi } from "vitest";
import { pageOfLeads } from "../../../src/modules/leads/list/list";

const asked: URL[] = [];
let total = 0;
/** The real Supabase client. Its answers follow the rules of PostgREST for ranges and counts. */
const client = createClient("http://db.example", "key", { auth: { persistSession: false }, global: { fetch: async (input, init) => {
  const url = new URL(String(input));
  // No company has a conversation on a test copy here.
  if (url.searchParams.get("copy_of") === "not.is.null") return new Response("[]");
  asked.push(url);
  const from = Number(url.searchParams.get("offset") ?? 0);
  const rows = Array.from({ length: total }, (_, i) => ({ id: String(i + 1), business_sources: [], contracts: [] })).slice(from, from + Number(url.searchParams.get("limit") ?? total));
  if (init?.method === "HEAD") return new Response(null, { headers: { "content-range": `*/${total}` } });
  if (from > 0 && from >= total) return new Response(JSON.stringify({ code: "PGRST103", message: "Requested range not satisfiable" }), { status: 416 });
  return new Response(JSON.stringify(rows), { headers: { "content-range": `${from}-${from + rows.length - 1}/${total}` } });
} } });
vi.mock("../../../src/core/db/db", async (original) => ({ ...await original<typeof import("../../../src/core/db/db")>(), db: () => client }));
const get = async (page: number, size: number) => {
  const answer = await pageOfLeads({ place: {}, stages: ["needs_review"], page, size });
  return [answer.page, answer.total, answer.rows[0]?.id, answer.rows.length];
};
beforeEach(() => { asked.length = 0; });

it("gives any page of a long list with the real total, also after company 500", async () => {
  total = 1234;
  expect(await get(1, 20)).toEqual([1, 1234, "1", 20]);
  expect(await get(62, 20)).toEqual([62, 1234, "1221", 14]);
  // Equal companies always stand in the same order, or one could be on two pages.
  expect(asked[0]?.searchParams.get("order")).toMatch(/,id\.asc$/);
});

it("gives the last page when the list has become shorter", async () => {
  total = 21;
  expect(await get(5, 10)).toEqual([3, 21, "21", 1]);
  total = 0;
  expect(await get(3, 10)).toEqual([1, 0, undefined, 0]);
});
