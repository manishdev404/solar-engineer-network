import { expect, it } from "vitest";
import { choose, type Company, reasonAgainst } from "../../../src/modules/goals/classify/classify";

const company = (id: string, more: Partial<Company> = {}): Company => ({
  id, name: id, phone: "9000000001", email: "a@x.in", address: "1 Main Road", district: "Warangal", state: "Telangana", pincode: "506002",
  website: null, gstin: null, closed_as: null, opted_out_at: null, needs_review: false, latest_verdict: "moderate", trust_score: 50, created_at: "", ...more,
} as Company);
const wish = { reliable: true, needs: [] };
const none = new Set<string>();

it("names the first reason that fits", () => {
  const cases: [Partial<Company>, string | null][] = [
    [{}, null], [{ closed_as: "success", needs_review: true }, "partner"], [{ closed_as: "declined" }, "said_no"],
    [{ closed_as: "success", opted_out_at: "2026-12-29" }, "said_no"], [{ latest_verdict: "needs_review" }, "needs_review"],
    [{ phone: null }, "incomplete"], [{ latest_verdict: null }, "incomplete"], [{ latest_verdict: "not_enough_evidence" }, "not_enough_proof"],
  ];
  for (const [more, reason] of cases) expect([more, reasonAgainst(company("a", more), wish, none)]).toEqual([more, reason]);
  expect(reasonAgainst(company("a"), wish, new Set(["a"]))).toBe("in_campaign");
  expect(reasonAgainst(company("a"), { reliable: false, needs: ["website"] }, none)).toBe("does_not_fit");
  expect(reasonAgainst(company("a", { latest_verdict: "not_enough_evidence" }), { reliable: false, needs: [] }, none)).toBeNull();
});

it("takes the best ones, the named district first, and every company is counted once", () => {
  const all = [company("low", { trust_score: 10 }), company("far", { trust_score: 99, district: "Khammam" }), company("high", { trust_score: 80 }), company("gone", { closed_as: "declined" })];
  const { chosen, classes } = choose(all, wish, none, 2, ({ district }) => district === "Warangal");
  expect(chosen.map(({ id }) => id)).toEqual(["high", "low"]);
  expect(classes).toMatchObject({ chosen: 2, not_needed: 1, said_no: 1 });
  expect(Object.values(classes).reduce((sum, one) => sum + one, 0)).toBe(all.length);
});

it("gives nothing for an empty group", () => expect(choose([], wish, none, 5)).toMatchObject({ chosen: [], incomplete: [] }));
