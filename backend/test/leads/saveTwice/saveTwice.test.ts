import type { ExtractedBusiness } from "@testabc/shared";
import { beforeEach, expect, it, vi } from "vitest";
import { saveLead } from "../../../src/modules/leads/service/leads.service";
import type { Tables } from "../../helpers/fakeDb/fakeDb";

const { tables } = vi.hoisted(() => ({ tables: {} as Tables }));
vi.mock("../../../src/core/db/db", async () => {
  const { fakeDb, plainAnswers } = await import("../../helpers/fakeDb/fakeDb");
  return { ...plainAnswers, db: () => fakeDb(tables), audit: vi.fn(), DbError: class extends Error {} };
});
vi.mock("../../../src/modules/leads/contracts/contracts", () => ({ addContract: vi.fn(async () => true) }));

const entry = (over: Partial<ExtractedBusiness> = {}): ExtractedBusiness => ({
  name: "Asha Solar", kind: null, gstin: null, phone: null, email: null, website: null, address: null, district: null, state: null, registeredState: null,
  pincode: null, services: null, metadata: null, contract: null, evidenceText: "1 Asha Solar Baner", sourceUrl: "https://list.example/", ...over,
});
const save = (business: ExtractedBusiness) => saveLead({ runId: "r1", dataSourceId: "d1", googlePlaceId: null, business });
/** The real table fills these itself. */
const seed = (id: string) => ({ id, name: "Asha Solar", name_normalized: "asha solar", is_test: false, merged_into: null, services: [], review_reasons: [], needs_review: false, metadata: "", kind: "unknown", business_sources: [] as unknown[] });

beforeEach(() => {
  for (const name of ["businesses", "business_sources", "run_leads", "duplicate_candidates", "contracts"]) tables[name] = [];
});

it("goes on with the row of a company whose saving stopped in the middle", async () => {
  tables.businesses = [seed("half")];
  expect(await save(entry())).toEqual({ businessId: "half", outcome: "created" });
  expect(tables.businesses).toHaveLength(1);
  expect(tables.business_sources).toHaveLength(1);
});

it("never uses a company that has a source: the same name alone is another company", async () => {
  tables.businesses = [{ ...seed("other"), business_sources: [{ id: "s" }] }];
  expect((await save(entry())).businessId).not.toBe("other");
  expect(tables.businesses).toHaveLength(2);
});

it("finds the same entry when it was cut the first time, and fills what was missing", async () => {
  tables.businesses = [{ ...seed("a"), business_sources: [{ id: "s" }] }];
  tables.contracts = [{ source_url: "https://list.example/", listed_name: "Asha Solar", business_id: "a", evidence_text: "1 Asha Solar" }];
  expect(await save(entry({ phone: "9000000001", evidenceText: "1  Asha Solar\nBaner 9000000001" }))).toEqual({ businessId: "a", outcome: "merged" });
  expect(tables.businesses).toHaveLength(1);
  expect(tables.businesses[0]).toMatchObject({ phone: "9000000001" });
});

it("does not take entry 11 for entry 1", async () => {
  tables.businesses = [{ ...seed("a"), business_sources: [{ id: "s" }] }];
  tables.contracts = [{ source_url: "https://list.example/", listed_name: "Asha Solar", business_id: "a", evidence_text: "1 Asha Solar" }];
  expect((await save(entry({ evidenceText: "11 Asha Solar" }))).businessId).not.toBe("a");
});
