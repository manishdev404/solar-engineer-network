import { expect, it } from "vitest";
import type { Company } from "../../../src/modules/goals/classify/classify";
import { suggestGoals } from "../../../src/modules/goals/suggestions/suggestions";

let next = 0;
const company = (district: string | null, more: Partial<Company> = {}): Company => ({
  id: `c${++next}`, name: "A", phone: "9000000001", email: "a@x.in", address: "1 Main Road", district, state: "Telangana", pincode: "506002",
  website: null, gstin: null, closed_as: null, opted_out_at: null, needs_review: false, latest_verdict: "not_enough_evidence", trust_score: 10, created_at: "", ...more,
} as Company);
const many = (count: number, district: string) => Array.from({ length: count }, () => company(district));

it("suggests small numbers, the places with the most ready companies first", () => {
  expect(suggestGoals([...many(1, "Warangal"), ...many(5, "Hanamkonda"), ...many(2, "Khammam")], new Set())).toEqual([
    "Find 3 solar companies in Hanamkonda, Telangana", "Find 2 solar companies in Khammam, Telangana", "Find 1 solar company in Warangal, Telangana",
  ]);
});

it("never counts a company that a goal could not choose", () => {
  const taken = company("Khammam");
  const all = [taken, company("Khammam", { email: null }), company("Khammam", { needs_review: true }), company("Khammam", { closed_as: "declined" }), company("Nowhere"), company(null)];
  expect(suggestGoals(all, new Set([taken.id]))).toEqual([]);
});

it("suggests at most four places", () => {
  expect(suggestGoals(["Adilabad", "Hanamkonda", "Karimnagar", "Khammam", "Warangal"].flatMap((one) => many(2, one)), new Set())).toHaveLength(4);
});
