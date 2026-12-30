import { expect, it } from "vitest";
import { trustScore } from "../../../src/modules/leads/scoring/trust/trust";

const full = {
  phone: "9", email: "a@b.in", address: "x", district: "Pune", state: "Maharashtra", pincode: "411045", website: "https://a.in", gstin: "27",
};
const empty = { phone: null, email: null, address: null, district: null, state: null, pincode: null, website: null, gstin: null };

it("goes from 1 to 100, with 40 points for data and 60 for checks", () => {
  expect(trustScore(full, 100, 0).trust).toBe(100);
  expect(trustScore(full, 0, 0).trust).toBe(40);
  expect(trustScore(empty, 100, 0).trust).toBe(60);
  expect(trustScore(empty, 0, 5).trust).toBe(1);
});
it("grows when a missing field is filled, and drops when sources disagree", () => {
  expect(trustScore({ ...full, email: null }, 30, 0).trust).toBe(53);
  expect(trustScore(full, 30, 0).trust).toBe(58);
  expect(trustScore(full, 30, 1)).toEqual({ trust: 48, reason: expect.stringContaining("10 lost because sources disagree") });
});
