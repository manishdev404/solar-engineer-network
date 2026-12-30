import { expect, it, vi } from "vitest";
import { findCandidates } from "../../../src/modules/leads/matching/matching";

const found = [
  { business_id: "a", reason: "same_phone", score: 0.2 }, { business_id: "b", reason: "similar_name", score: 1 },
];
vi.mock("../../../src/core/db/db", () => ({
  db: () => ({ rpc: async () => found, from: () => ({ select: () => ({ in: async (_: string, ids: string[]) => ids.map((id) => ({ id, gstin: "G" })) }) }) }),
  must: async (query: unknown) => query, maybe: async (query: unknown) => query,
}));
const known = { gstin: null, phone: "9000000001", email: null, district: "Pune", pincode: null };

it("counts only the GSTIN, phone and email, not even the same full name", async () => {
  expect(await findCandidates("surya solar", known)).toEqual([{ business_id: "a", reason: "same_phone", score: 0.2, gstin: "G" }]);
  found.shift();
  expect(await findCandidates("surya solar", known)).toEqual([]);
});
