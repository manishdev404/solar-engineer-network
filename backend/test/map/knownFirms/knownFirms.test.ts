import type { ExtractedBusiness } from "@testabc/shared";
import { expect, it, vi } from "vitest";
import { markKnown } from "../../../src/modules/map/knownFirms/knownFirms";
import type { Tables } from "../../helpers/fakeDb/fakeDb";

const tables = vi.hoisted((): Tables => ({
  businesses: [
    { id: "1", name: "Saved Solar", phone: "9000000001", email: null, is_test: false, merged_into: null },
    { id: "2", name: "Phone Solar", phone: "9000000002", email: null, is_test: false, merged_into: null },
    { id: "3", name: "Mail Solar", phone: null, email: "a@mail.in", is_test: false, merged_into: null },
    { id: "4", name: "A tester", phone: "9000000004", email: null, is_test: true, merged_into: null },
    { id: "5", name: "Merged Solar", phone: "9000000005", email: null, is_test: false, merged_into: "1" },
  ],
  business_sources: [{ source_url: "https://map.example/1", businesses: { id: "1", name: "Saved Solar" } }],
}));
vi.mock("../../../src/core/db/db", async () => {
  const { fakeDb, plainAnswers } = await import("../../helpers/fakeDb/fakeDb");
  return { db: () => fakeDb(tables), ...plainAnswers, DbError: class extends Error {} };
});

const firm = (id: string, over: Partial<ExtractedBusiness> = {}) => ({ placeId: id, business: {
  name: `Map ${id}`, kind: null, gstin: null, phone: null, email: null, website: null, address: null, district: "Pune", state: "Maharashtra", registeredState: null,
  pincode: null, services: null, metadata: null, contract: null, evidenceText: "x", sourceUrl: `https://map.example/${id}`, ...over,
} });
const known = async (...firms: ReturnType<typeof firm>[]) => (await markKnown(firms)).map((one) => one.known && `${one.known.by} ${one.known.name}`);

it("knows a company by the place on the map, then by phone, then by email", async () => {
  expect(await known(firm("1", { phone: "+919000000002" }), firm("7", { phone: "+91 80 1234 5678, +919000000002" }), firm("8", { email: "x@y.in, A@mail.in" }), firm("9")))
    .toEqual(["map Saved Solar", "phone Phone Solar", "email Mail Solar", null]);
});

it("does not count a tester or a company that was merged into another one", async () => {
  expect(await known(firm("7", { phone: "9000000004" }), firm("8", { phone: "9000000005" }))).toEqual([null, null]);
});

it("asks for a big district in parts, and forgets nobody", async () => {
  const many = Array.from({ length: 230 }, (_, i) => firm(`many${i}`, { phone: `91000${String(i).padStart(5, "0")}` }));
  expect(await known(...many, firm("last", { phone: "9000000002" }))).toEqual([...many.map(() => null), "phone Phone Solar"]);
});
