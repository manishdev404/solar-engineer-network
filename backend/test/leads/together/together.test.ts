import type { ExtractedBusiness } from "@testabc/shared";
import { beforeEach, expect, it, vi } from "vitest";
import { addDetails, saveLead } from "../../../src/modules/leads/service/leads.service";
import type { Tables } from "../../helpers/fakeDb/fakeDb";

const { tables } = vi.hoisted(() => ({ tables: {} as Tables }));
/** Like the real database: it takes a moment, and finds the companies with the same phone. */
vi.mock("../../../src/core/db/db", async () => {
  const { fakeDb } = await import("../../helpers/fakeDb/fakeDb");
  const slowly = async (query: unknown) => { await new Promise((done) => setTimeout(done, 2)); return query; };
  return {
    must: slowly, maybe: slowly, audit: vi.fn(), DbError: class extends Error {},
    db: () => ({ ...fakeDb(tables), rpc: async (_name: string, { p_phone, p_name }: { p_phone: string | null; p_name: string }) =>
      (tables.businesses ?? []).filter((row) => p_phone && row.phone === p_phone)
        .map((row) => ({ business_id: row.id, score: row.name_normalized === p_name ? 1 : 0, reason: "same_phone" })) }),
  };
});
vi.mock("../../../src/modules/leads/contracts/contracts", () => ({ addContract: vi.fn(async () => true) }));

const entry = (n: number, over: Partial<ExtractedBusiness> = {}): ExtractedBusiness => ({
  name: "Asha Solar", kind: null, gstin: null, phone: "9000000001", email: null, website: null, address: null, district: null, state: null, registeredState: null,
  pincode: null, services: null, metadata: `Entry: ${n}`, contract: null, evidenceText: `${n} Asha Solar`, sourceUrl: `https://list.example/${n}`, ...over,
});
/** The real table fills these itself. */
const EMPTY = { is_test: false, merged_into: null, review_reasons: [], needs_review: false };
beforeEach(() => {
  for (const name of ["businesses", "business_sources", "run_leads", "duplicate_candidates", "contracts"]) tables[name] = [];
});

it("makes one company of entries that are saved in the same moment, and loses nothing that they say", async () => {
  tables.businesses = [{ id: "a", name: "Asha Solar", name_normalized: "asha solar", phone: "9000000001", email: null, gstin: null, services: [], metadata: "", kind: "unknown", ...EMPTY }];
  const saved = await Promise.all([1, 2, 3, 4, 5].map((n) => saveLead({ runId: "r1", dataSourceId: "d1", googlePlaceId: null, business: entry(n) })));
  expect(new Set(saved.map((one) => one.businessId))).toEqual(new Set(["a"]));
  expect(tables.businesses).toHaveLength(1);
  for (const n of [1, 2, 3, 4, 5]) expect(tables.businesses[0]?.metadata).toContain(`Entry: ${n}`);
});

it("keeps what the map and a website add to one company in the same moment", async () => {
  tables.businesses = [{ id: "a", name: "Asha Solar", name_normalized: "asha solar", phone: null, email: null, gstin: null, services: [], metadata: "", kind: "unknown", latest_verdict: null, ...EMPTY }];
  await Promise.all([entry(1), entry(2, { phone: null, email: "a@asha.in" })].map((business) => addDetails("a", { runId: "r1", googlePlaceId: null, business })));
  expect(tables.businesses[0]).toMatchObject({ phone: "9000000001", email: "a@asha.in" });
  expect(tables.businesses[0]?.metadata).toContain("Entry: 1");
  expect(tables.businesses[0]?.metadata).toContain("Entry: 2");
});
