import { expect, it } from "vitest";
import { type Answer, checkGoal } from "../../../src/nodes/plan/checkGoal/checkGoal";

const answer: Answer = {
  isSolarGoal: true, count: 20, businessTypes: [], districts: ["Warangal"], nearby: [], state: "Telangana", reliable: false, needs: [], wantsCampaign: false, notUsed: null,
  sourceIds: [], sourceNotes: [], searchQueries: [], reasoning: "",
};
const check = (over: Partial<Answer> = {}, goal = "goal", chosen = false) => checkGoal(goal, { ...answer, ...over }, chosen);
const problem = (over: Partial<Answer>, goal?: string, chosen?: boolean) => { const result = check(over, goal, chosen); return "problem" in result ? result.problem : null; };
const plan = (over: Partial<Answer>, goal?: string, chosen?: boolean) => { const result = check(over, goal, chosen); return "plan" in result ? result.plan : null; };

it("refuses goals we cannot do, in words", () => {
  expect(problem({})).toBeNull();
  expect(problem({ isSolarGoal: false })).toContain("solar");
  expect(problem({ state: "Bihar" })).toBe("This goal is for Bihar. The supported states are Maharashtra, Telangana, Andhra Pradesh, Madhya Pradesh.");
  expect(problem({ state: null, districts: [] })).toContain("name a district or a state");
  for (const count of [0, 51, 500, 2.5]) expect(problem({ count })).toContain("between 1 and 50");
});

it("takes 20 without a number, the whole state without a district, and our own names", () => {
  expect(plan({ count: null, districts: [] })).toMatchObject({ count: 20, allReady: false, districts: [], state: "Telangana" });
  expect(plan({ districts: ["Warangal Urban", "warangal district"] })).toMatchObject({ districts: ["Hanamkonda", "Warangal"] });
});

it("names a district that is in another state or nowhere", () => {
  expect(problem({ districts: ["Pune"] })).toBe("Pune is a district of Maharashtra, not of Telangana. Please correct the goal.");
  expect(problem({ districts: ["Atlantis"] })).toContain("not a district of Telangana that we know");
});

it("asks for the state when two states have the district", () => {
  const over = { districts: ["Aurangabad"], state: "Maharashtra" };
  expect(problem(over, "10 installers in Aurangabad")).toContain("in Maharashtra and in Bihar");
  expect(problem(over, "10 installers in Aurangabad, Maharashtra")).toBeNull();
  expect(problem(over, "10 installers in Aurangabad MH")).toBeNull();
});

it("keeps only real neighbours, and only next to a named district", () => {
  expect(plan({ nearby: ["Hanamkonda", "Warangal", "Pune", "Nowhere"] }, "installers near Warangal")).toMatchObject({ nearby: ["Hanamkonda"] });
  expect(plan({ districts: [], nearby: ["Hanamkonda"] }, "installers nearby")).toMatchObject({ nearby: [] });
  expect(plan({ nearby: ["Hanamkonda"] }, "installers in Warangal")).toMatchObject({ nearby: [] });
});

it("needs no place and no solar word for chosen lists, takes all that are ready, and writes the campaign", () => {
  expect(plan({ isSolarGoal: false, state: null, districts: [], count: null }, "Invite them", true)).toMatchObject({ count: 50, allReady: true, state: null, fromChosen: true, wantsCampaign: true });
  expect(plan({ count: 5 }, "Invite the best 5", true)).toMatchObject({ count: 5, allReady: false });
  expect(problem({ state: "Kerala" }, "goal", true)).toContain("Kerala");
});
