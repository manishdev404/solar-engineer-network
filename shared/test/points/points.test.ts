import { expect, it } from "vitest";
import { benefitFor, nextBenefit } from "../../src/index";

it("names the level and the way to the next one", () => {
  expect([0, 119, 120, 250].map(benefitFor)).toEqual(["Member", "Member", "Silver member", "Gold member"]);
  expect(nextBenefit(70)).toEqual({ label: "Silver member", missing: 50 });
  expect(nextBenefit(120)).toEqual({ label: "Gold member", missing: 130 });
  expect(nextBenefit(250)).toBeNull();
});
